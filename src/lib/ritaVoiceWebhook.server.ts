import { z } from 'zod';
import type { Json } from '@/integrations/supabase/types';
import { buildRitaDynamicVariables, isPlaceholderLeadName, normalizeRitaPhone, propertyContextFromListing, ritaPhoneE164, ritaCallRoleSchema, ritaOpeningGreeting, ritaProviderVariables, type RitaCallRole } from './ritaVoice';
import { resolveLeadCallContext } from './ritaVoiceOutbound.server';
import { conciseRitaText, ritaSummaryBullets, ritaCallSummarySchema } from './ritaCallSummary';
import { getRitaRuntime, verifyElevenLabsPostCallSignature, type RitaAdmin } from './ritaVoiceSecurity.server';
import { formatRitaTranscript, normalizeRitaTranscriptText, vocalizeRitaHebrew, ritaPronunciationLocators } from './ritaHebrewSpeech';

const initiationSchema = z.object({
  caller_id: z.string().max(40),
  agent_id: z.string().max(120),
  called_number: z.string().max(40).optional(),
  call_sid: z.string().max(120).optional(),
  conversation_id: z.string().min(1).max(160),
}).passthrough();

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown, max = 5000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function json(value: unknown): NonNullable<Json> { return (JSON.parse(JSON.stringify(value ?? {})) ?? {}) as NonNullable<Json>; }
function collectionValue(value: unknown): unknown {
  const item = record(value);
  return 'value' in item ? item['value'] : value;
}
function propertyIds(value: unknown): string[] {
  let candidate = value;
  if (typeof candidate === 'string') {
    const raw = candidate;
    try { candidate = JSON.parse(raw); } catch { candidate = raw.split(','); }
  }
  if (!Array.isArray(candidate)) return [];
  return Array.from(new Set(candidate.map(String).filter(id => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)))).slice(0, 20);
}

export async function handleRitaConversationInitiation(admin: RitaAdmin, rawInput: unknown) {
  const input = initiationSchema.parse(rawInput);
  const runtime = await getRitaRuntime(admin);
  if (input.agent_id !== runtime.agent_id) throw new Error('Agent mismatch');
  const phone = ritaPhoneE164(input.caller_id);
  const { data: existing } = await admin.from('rita_call_contexts').select('*').eq('conversation_id', input.conversation_id).maybeSingle();
  if (existing) {
    const stored = record(existing.dynamic_variables);
    const openingContext = buildRitaDynamicVariables({
      source: existing.source,
      callRole: ritaCallRoleSchema.safeParse(stored['call_role']).data ?? (existing.lead_id ? 'property_lead' : 'general_inbound'),
      agencyName: existing.agency_name,
      fullName: existing.full_name,
      property: (existing.property_context ?? {}) as ReturnType<typeof propertyContextFromListing>,
      gender: stored['gender'],
      brokerStage: text(stored['broker_stage']),
      isTestCall: stored['is_test_call'] === true,
      instructions: text(stored['custom_instructions'], 1500),
    });
    return {
      type: 'conversation_initiation_client_data',
      dynamic_variables: ritaProviderVariables(stored),
      conversation_config_override: {
        agent: { first_message: vocalizeRitaHebrew(ritaOpeningGreeting(openingContext), openingContext.gender) },
        tts: { pronunciation_dictionary_locators: ritaPronunciationLocators(runtime.pronunciation_dictionaries, stored['gender']) },
      },
    };
  }

  let contextValues: {
    workspaceId: string | null; leadId: string | null; propertyId: string | null;
    fullName: string; agencyName: string; agentName: string;
    property: ReturnType<typeof propertyContextFromListing>;
  } = { workspaceId: null, leadId: null, propertyId: null, fullName: '', agencyName: 'TORAFF', agentName: 'TORAFF', property: {} };
  let contextRole: RitaCallRole = 'general_inbound';
  let inboundGender: unknown;

  const { data: prior } = phone ? await admin.from('rita_call_contexts').select('*').eq('lead_phone', phone).order('created_at', { ascending: false }).limit(1).maybeSingle() : { data: null };
  if (prior) {
    contextRole = ritaCallRoleSchema.safeParse(record(prior.dynamic_variables)['call_role']).data ?? (prior.lead_id ? 'property_lead' : 'general_inbound');
    contextValues = {
      workspaceId: prior.workspace_owner_id,
      leadId: prior.lead_id,
      propertyId: prior.property_id,
      fullName: prior.full_name ?? '',
      agencyName: prior.agency_name,
      agentName: prior.agent_name,
      property: (prior.property_context ?? {}) as ReturnType<typeof propertyContextFromListing>,
    };
  } else if (phone) {
    const normalized = normalizeRitaPhone(phone) ?? '';
    const phoneVariants = [normalized, phone, `0${normalized.slice(3)}`];
    const { data: profiles } = await admin.from('profiles').select('id,full_name,broker_byline,gender').in('phone', phoneVariants).limit(2);
    const candidate = profiles?.length === 1 ? profiles[0] : null;
    const { data: broker } = candidate ? await admin.from('user_roles').select('user_id').eq('user_id', candidate.id).in('role', ['agent', 'managing_broker', 'lead_agent']).limit(1).maybeSingle() : { data: null };
    if (candidate && broker) {
      const { data: brand } = await admin.from('white_label_settings').select('agency_name').eq('user_id', candidate.id).maybeSingle();
      const name = candidate.broker_byline?.trim() || candidate.full_name?.trim() || 'TORAFF';
      contextValues = { workspaceId: candidate.id, leadId: null, propertyId: null, fullName: candidate.full_name || '', agencyName: brand?.agency_name?.trim() || name, agentName: name, property: {} };
      contextRole = 'broker_support';
      inboundGender = candidate.gender;
    } else {
    const { data: lead } = await admin.from('leads').select('id').eq('phone_number', normalized).order('last_interaction_at', { ascending: false }).limit(1).maybeSingle();
    if (lead) {
      const resolved = await resolveLeadCallContext(admin, lead.id);
      contextValues = { workspaceId: resolved.workspaceId, leadId: resolved.leadId, propertyId: resolved.propertyId, fullName: resolved.fullName, agencyName: resolved.agencyName, agentName: resolved.agentName, property: resolved.property };
      contextRole = 'property_lead';
    }
    }
  }

  const variables = buildRitaDynamicVariables({
    agencyName: contextValues.agencyName,
    agentName: contextValues.agentName,
    brokerId: contextValues.workspaceId,
    fullName: contextValues.fullName,
    phone,
    property: contextValues.property,
    source: 'inbound_twilio',
    callRole: contextRole,
    inviteContext: text(record(prior?.dynamic_variables)['invite_context'], 1500),
    gender: record(prior?.dynamic_variables)['gender'] ?? inboundGender,
    isTestCall: false,
  });
  const { data: saved, error } = await admin.from('rita_call_contexts').insert({
    workspace_owner_id: contextValues.workspaceId,
    lead_id: contextValues.leadId,
    property_id: contextValues.propertyId,
    direction: 'inbound',
    source: 'inbound_twilio',
    full_name: contextValues.fullName || null,
    lead_phone: phone || null,
    agency_name: contextValues.agencyName,
    agent_name: contextValues.agentName,
    property_context: json(contextValues.property),
    dynamic_variables: json(variables),
    conversation_id: input.conversation_id,
    provider_call_id: input.call_sid ?? null,
    status: 'active',
    source_context: json({ called_number: input.called_number ?? null }),
  }).select('id').single();
  if (error) throw error;
  const dynamicVariables = { ...variables, rita_call_context_id: saved.id };
  await admin.from('rita_call_contexts').update({ dynamic_variables: json(dynamicVariables) }).eq('id', saved.id);
  return {
    type: 'conversation_initiation_client_data',
    dynamic_variables: ritaProviderVariables(dynamicVariables),
    ...(contextValues.leadId ? { user_id: contextValues.leadId } : {}),
    conversation_config_override: {
      tts: { pronunciation_dictionary_locators: ritaPronunciationLocators(runtime.pronunciation_dictionaries, dynamicVariables.gender) },
      agent: {
        first_message: vocalizeRitaHebrew(ritaOpeningGreeting(dynamicVariables), dynamicVariables.gender),
      },
    },
  };
}

export async function handleRitaPostCall(admin: RitaAdmin, rawBody: string, signature: string | null) {
  const runtime = await getRitaRuntime(admin);
  if (!runtime.webhook_secret || !verifyElevenLabsPostCallSignature(rawBody, signature, runtime.webhook_secret)) throw new Error('Unauthorized');
  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  return processVerifiedRitaPostCall(admin,payload,runtime.agent_id);
}

/** Only signed webhooks or a server-authenticated provider status read may enter here. */
export async function processVerifiedRitaPostCall(admin: RitaAdmin, payload: Record<string, unknown>, verifiedAgentId: string) {
  const eventType = text(payload['type'], 80);
  const data = record(payload['data'] ?? payload);
  const agentId = text(data['agent_id'], 120);
  if (agentId !== verifiedAgentId) throw new Error('Agent mismatch');
  const conversationId = text(data['conversation_id'] || data['id'], 160);
  if (!conversationId) throw new Error('Missing conversation');
  if (eventType !== 'post_call_transcription' && eventType !== 'call_initiation_failure') return { received: true, ignored: eventType || 'unknown' };

  const initiation = record(data['conversation_initiation_client_data']);
  let dynamic = record(initiation['dynamic_variables'] ?? record(data['metadata'])['dynamic_variables']);
  const contextId = text(dynamic['rita_call_context_id'], 80);
  let { data: context, error: contextError } = await admin.from('rita_call_contexts').select('*').eq('conversation_id', conversationId).maybeSingle();
  if(contextError)throw contextError;
  if (!context && contextId) {
    const result = await admin.from('rita_call_contexts').select('*').eq('id', contextId).maybeSingle();
    if(result.error)throw result.error;
    context = result.data;
  }
  if (!context) throw new Error('Missing call context');
  const storedDynamic = record(context.dynamic_variables);
  const callRole = ritaCallRoleSchema.safeParse(storedDynamic['call_role']).data ?? (context.lead_id ? 'property_lead' : 'general_inbound');
  dynamic = { ...storedDynamic, ...dynamic, call_role: callRole, hat: callRole, gender: storedDynamic['gender'] ?? 'male' };

  if (eventType === 'call_initiation_failure') {
    const reason = text(data['failure_reason'], 500) || 'השיחה לא התחברה';
    await admin.from('rita_call_contexts').update({ status: 'failed', transcript_summary: reason, updated_at: new Date().toISOString() }).eq('id', context.id);
    await admin.from('call_records').update({ status: 'failed', needs_callback: true, callback_reason: reason, ended_at: new Date().toISOString() }).eq('elevenlabs_conversation_id', conversationId);
    if (callRole === 'broker_invite' && context.workspace_owner_id) {
      await admin.from('broker_outreach_journeys').update({ call_status: 'blocked', last_error: reason }).eq('broker_id', context.workspace_owner_id).eq('call_provider_id', conversationId);
      // A busy line or no answer: a message and one more try in 10 minutes, never silence after "I'm calling you now".
      try {
        const { handleBrokerCallMissed } = await import('./brokerOutreach.server');
        await handleBrokerCallMissed(admin as never, context.workspace_owner_id, reason, conversationId, String(context.lead_phone ?? '').replace(/\D/g, '') || null);
      } catch (error) { console.error('[rita-call] missed call follow-up failed', error instanceof Error ? error.message : error); }
    }
    return { received: true, status: 'failed', conversation_id: conversationId };
  }
  if (eventType !== 'post_call_transcription') return { received: true, ignored: eventType || 'unknown' };

  const analysis = record(data['analysis']);
  const collected = record(analysis['data_collection_results']);
  const transcript = data['transcript'] ?? data['transcript_with_metadata'] ?? [];
  const metadata = record(data['metadata']);
  const phoneCall = record(metadata['phone_call']);
  // Provider-returned identity variables never replace the server-owned workspace,
  // role, lead identity or verified call destination.
  const callerPhone = ritaPhoneE164(context.lead_phone) || ritaPhoneE164(text(phoneCall['external_number'] || phoneCall['from_number'] || metadata['caller_id'], 40));
  const collectedFullName = text(collectionValue(collected['full_name']), 80);
  const fullName = context.full_name && !isPlaceholderLeadName(context.full_name) ? context.full_name : collectedFullName || context.full_name || '';
  const asText = formatRitaTranscript(transcript, fullName);
  const needsCallback = collectionValue(collected['requested_callback']) === true || (Array.isArray(transcript) && transcript.some(turn => {
    const calls = record(turn)['tool_calls'];
    return Array.isArray(calls) && calls.some(call => text(record(call)['tool_name'] || record(call)['name'], 80) === 'request_callback');
  }));
  const linkSends = await admin.from('rita_whatsapp_link_sends').select('status,property_ids,provider_message_id').eq('context_id', context.id).order('created_at', { ascending: false }).limit(10);
  if (linkSends.error) throw linkSends.error;
  const linkActions = linkSends.data ?? [];
  const qualification = {
    timeline_urgency: conciseRitaText(collectionValue(collected['timeline_urgency'])),
    budget_financing: conciseRitaText(collectionValue(collected['budget_financing'])),
    area_flexibility: conciseRitaText(collectionValue(collected['area_flexibility'])),
    viewing_availability: conciseRitaText(collectionValue(collected['viewing_availability'])),
    next_step: conciseRitaText(collectionValue(collected['next_step'])) || (needsCallback ? 'חזרה אנושית מהצוות' : null),
    requested_callback: needsCallback,
    whatsapp_link_actions: linkActions,
  };
  const matchedPropertyIds = propertyIds(collectionValue(collected['matched_property_ids']) ?? dynamic['matched_property_ids']);
  if (context.property_id && !matchedPropertyIds.includes(context.property_id)) matchedPropertyIds.unshift(context.property_id);
  matchedPropertyIds.splice(20);
  const rawSummary = normalizeRitaTranscriptText(text(analysis['transcript_summary'] || data['summary'], 20000));
  const bullets = ritaSummaryBullets(collectionValue(collected['summary_bullets']), rawSummary);
  for (let i = 0; i < bullets.length; i++) bullets[i] = normalizeRitaTranscriptText(bullets[i]);
  if (linkActions.length) {
    const delivered = linkActions.some(action => ['delivered', 'read'].includes(action.status));
    const accepted = linkActions.some(action => ['accepted', 'sent'].includes(action.status));
    bullets.splice(2, 1, delivered ? 'קישורי הנכסים נמסרו בוואטסאפ.' : accepted ? 'קישורי הנכסים הועברו לשליחה בוואטסאפ, ללא אישור מסירה עדיין.' : 'שליחת קישורי הנכסים בוואטסאפ לא אושרה; נדרש בירור.');
  }
  const durationValue = Number(metadata['call_duration_secs'] ?? metadata['duration_secs'] ?? 0);
  const duration = Number.isFinite(durationValue) ? Math.min(86400, Math.max(0, Math.round(durationValue))) : 0;
  const startSeconds = Number(metadata['start_time_unix_secs']);
  const startedAt = Number.isFinite(startSeconds) && startSeconds > 946684800 && startSeconds < Date.now() / 1000 + 3600
    ? new Date(startSeconds * 1000).toISOString() : context.created_at || new Date().toISOString();
  const compact = ritaCallSummarySchema.parse({
    conversation_id: conversationId, started_at: startedAt, direction: context.direction,
    duration_seconds: duration, call_role: callRole, bullets, qualification, matched_property_ids: matchedPropertyIds,
  });
  // One service-only transaction owns matching, locks, upserts, latest-card
  // attachment and private cache notifications. Retries cannot race a new card.
  const { data: result, error } = await admin.rpc('sync_rita_post_call', {
    _context_id: context.id,
    _conversation_id: conversationId,
    _result: json({
      full_name: fullName, caller_phone: callerPhone, started_at: startedAt, duration_seconds: duration,
      needs_callback: needsCallback, summary: bullets.join('\n'), transcript, transcript_text: asText,
      qualification, matched_property_ids: matchedPropertyIds, compact,
    }),
  });
  if (error) throw error;
  // The person said the stored name is not theirs (a partner, or an office name was saved): their card takes the name they gave.
  const correctedName = text(collectionValue(collected['corrected_name']), 80).replace(/\s+/g, ' ').trim();
  if (correctedName.length >= 2 && correctedName !== String(context.full_name ?? '').trim() && !isPlaceholderLeadName(correctedName)) {
    try {
      if (context.lead_id) await admin.from('leads').update({ full_name: correctedName } as never).eq('id', context.lead_id);
      else if (['broker_invite', 'broker_support'].includes(callRole) && context.workspace_owner_id && context.source !== 'app_voice') await admin.from('profiles').update({ full_name: correctedName } as never).eq('id', context.workspace_owner_id);
      await admin.from('rita_call_contexts').update({ full_name: correctedName } as never).eq('id', context.id);
    } catch (nameError) { console.error('[rita-post-call] name correction failed', nameError instanceof Error ? nameError.message : nameError); }
  }
  // Calls the user asked for (phone or in-app voice) are billed once, per started minute, after the provider reports the length.
  const sourceContext = record(context.source_context);
  if (sourceContext['bill'] === true && context.workspace_owner_id && duration > 0) {
    const { error: chargeError } = await admin.rpc('charge_rita_voice_call' as never, { _context_id: context.id, _seconds: duration } as never);
    if (chargeError) console.error('[rita-post-call] billing failed', { context_id: context.id, reason: chargeError.message });
  }
  if (needsCallback && conversationId) {
    // Rita confirmed a transfer to a human: alert Super Admins, create their task and log the client timeline now.
    try {
      const { requestHumanHandoff } = await import('./humanHandoff.server');
      await requestHumanHandoff(admin, {
        key: `phone:${conversationId}`, channel: 'phone', workspaceOwnerId: context.workspace_owner_id ?? null, leadId: context.lead_id ?? null,
        name: fullName || null, phone: callerPhone || context.lead_phone || null, summary: bullets.join(' | '),
        action: [
          'לחזור ללקוח בשיחה אנושית.',
          text(collectionValue(collected['callback_preferred_time']), 200) ? `זמן נוח ללקוח: ${text(collectionValue(collected['callback_preferred_time']), 200)}.` : '',
          qualification.next_step ? String(qualification.next_step) : '',
        ].filter(Boolean).join(' '),
      });
    } catch (handoffError) {
      console.error('[rita-post-call] human handoff failed', { conversation_id: conversationId, reason: String((handoffError as { message?: unknown })?.message ?? handoffError) });
    }
  }
  if (callRole === 'broker_invite' && (duration > 0 || (Array.isArray(transcript)&&transcript.length>0))) {
    const { sendBrokerPostCall } = await import('./brokerOutreach.server');
    try {
      const sent=await sendBrokerPostCall(admin, {...context,transcript_summary:bullets.join('\n')});
      if(sent===false){
        const {error:jobError}=await admin.from('broker_outreach_recovery_jobs').update({status:'needs_review',last_error:'No authorized broker journey or own-account rehearsal call proof',updated_at:new Date().toISOString()}).eq('job_key',`post-call:${context.id}`);
        if(jobError)throw jobError;
      }
    } catch (error) {
      const detail=error&&typeof error==='object'?error as {code?:unknown;message?:unknown}:{};
      const reason=String(detail.message??error);
      console.error('[broker-post-call] summary pending',{conversation_id:conversationId,code:detail.code,reason});
      const {error:saveError}=await admin.from('broker_outreach_recovery_jobs').update({status:/outreach_send_uncertain|requires review/.test(reason)?'needs_review':'pending',last_error:reason.slice(0,1000),due_at:new Date(Date.now()+120_000).toISOString(),updated_at:new Date().toISOString()}).eq('job_key',`post-call:${context.id}`);
      if(saveError)console.error('[broker-post-call] recovery save failed',saveError.message);
      return {...record(result),received:true,followup_pending:true};
    }
  }
  if (callRole !== 'broker_invite' && context.source !== 'app_voice' && context.workspace_owner_id && context.lead_phone && conversationId && (duration > 0 || (Array.isArray(transcript) && transcript.length > 0))) {
    try {
      const { orderedRitaSend } = await import('../../supabase/functions/_shared/ritaOpeningFlow');
      const { officialOutreachSend } = await import('./brokerOutreach.server');
      const { ritaPostCallMessage } = await import('./brokerOutreachPolicy');
      const phone = context.lead_phone.replace(/\D/g, '');
      const variants = [phone, `0${phone.slice(3)}`];
      const { data: person } = await admin.from('profiles').select('gender').in('phone', variants).limit(1).maybeSingle();
      const lead = !person?.gender && context.lead_id ? (await admin.from('leads').select('gender').eq('id', context.lead_id).maybeSingle()).data : null;
      const owner = context.workspace_owner_id;
      const message = ritaPostCallMessage(person?.gender ?? lead?.gender, bullets.join('\n'));
      await orderedRitaSend(admin, { flow: `rita-post-call:${conversationId}`, step: 'text', phone, owner, payload: { phone_number: phone, message } }, payload => officialOutreachSend(admin, owner, payload));
    } catch (error) {
      console.error('[rita-post-call] summary WhatsApp failed', { conversation_id: conversationId, reason: String((error as { message?: unknown })?.message ?? error) });
    }
  }
  return result;
}
