import type { Database } from '@/integrations/supabase/types';
import { getRitaRuntime, type RitaAdmin } from './ritaVoiceSecurity.server';
import { processVerifiedRitaPostCall } from './ritaVoiceWebhook.server';
import { sendBrokerPostCall, continueBrokerLoginSequence, sendBrokerVoice, updateBrokerLoginRecovery, sendBrokerLoginReminder, sendBrokerDay2Value } from './brokerOutreach.server';
import { readBrokerLinkPermission } from './brokerLinkPermission.server';
import { scopeBrokerRun } from './brokerJourneyRun';
import { orderedRitaSend } from '../../supabase/functions/_shared/ritaOpeningFlow';
import { normalizeRitaGender } from './ritaVoice';
import { brokerReminderV2Name, verifiedBrokerReminderTemplate, verifiedBrokerReminderV2, type BrokerReminderMetaTemplate } from './brokerReminderTemplates';
import { createTrackedLink } from '../../supabase/functions/_shared/trackedLink';

type Job = Database['public']['Tables']['broker_outreach_recovery_jobs']['Row'];
class TemplateApprovalRequired extends Error {}

async function saveJob(admin: RitaAdmin, job: Job, values: Database['public']['Tables']['broker_outreach_recovery_jobs']['Update']) {
  const { error } = await admin.from('broker_outreach_recovery_jobs').update({ ...values, updated_at: new Date().toISOString() }).eq('job_key', job.job_key);
  if (error) throw error;
}

async function recoverPostCall(admin: RitaAdmin, job: Job) {
  if (!job.context_id) throw new Error('Missing stored call context');
  const { data: context, error } = await admin.from('rita_call_contexts').select('*').eq('id', job.context_id).eq('workspace_owner_id', job.workspace_owner_id).single();
  if (error) throw error;
  if (!context.conversation_id || !/^[a-zA-Z0-9_-]{1,160}$/.test(context.conversation_id)) throw new Error('Invalid stored conversation ID');
  if (context.status === 'failed') { await saveJob(admin, job, { status: 'cancelled', last_error: 'Call did not connect' }); return; }
  const source = context.source_context && typeof context.source_context === 'object' && !Array.isArray(context.source_context) ? context.source_context : {};
  if (source['post_call_synced'] === context.conversation_id) {
    if(await sendBrokerPostCall(admin, context)===false)await saveJob(admin,job,{status:'needs_review',last_error:'No authorized broker or rehearsal call proof'});
    return;
  }
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('Voice provider is unavailable');
  const runtime = await getRitaRuntime(admin);
  const response = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${encodeURIComponent(context.conversation_id)}`, {
    headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Provider call-status check failed (${response.status})`);
  const data = await response.json() as Record<string, unknown>;
  if (data['conversation_id'] !== context.conversation_id || data['agent_id'] !== runtime.agent_id) throw new Error('Provider call identity mismatch');
  if (data['status'] === 'failed') { await saveJob(admin, job, { status: 'cancelled', last_error: 'Provider reports call failure' }); return; }
  if (!['done', 'completed'].includes(String(data['status']))) {
    await saveJob(admin, job, { status: job.attempts >= 10 ? 'needs_review' : 'pending', due_at: new Date(Date.now() + 120_000).toISOString(), last_error: 'Awaiting provider call completion' });
    return;
  }
  await processVerifiedRitaPostCall(admin, { type: 'post_call_transcription', data }, runtime.agent_id);
}

async function sendNonresponseReminder(admin: RitaAdmin, job: Job) {
  const { data: allowed, error: eligibleError } = await admin.rpc('broker_nonresponse_job_eligible', { _key: job.job_key });
  if (eligibleError) throw eligibleError;
  if (!allowed) { await saveJob(admin, job, { status: 'cancelled' }); return; }
  const { data: settings, error: settingsError } = await admin.from('platform_system_settings').select('broker_nonresponse_template_name').eq('id', true).single();
  if (settingsError) throw settingsError;
  const configured = settings.broker_nonresponse_template_name;
  if (!job.sender_owner_id || !job.phone) throw new Error('Missing authorized invitation sender or personal WhatsApp number');
  const { data: role, error: roleError } = await admin.from('user_roles').select('user_id').eq('user_id', job.sender_owner_id).eq('role', 'super_admin').maybeSingle();
  if (roleError) throw roleError;
  if (!role) throw new Error('Invitation sender is no longer authorized');
  const { data: rows, error: senderError } = await admin.from('wa_providers').select('config').eq('user_id', job.sender_owner_id).is('tenant_id', null).eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false }).limit(20);
  if (senderError) throw senderError;
  const configs = (rows ?? []).map(row => row.config as Record<string, unknown>);
  const config = configs.find(value => String(value['display_phone_number'] ?? value['phone_number'] ?? '').replace(/\D/g, '') === '972537983832') ?? {};
  const waba = String(config['waba_id'] ?? process.env['META_WABA_ID'] ?? '');
  const number = String(config['phone_number_id'] ?? process.env['META_WA_PHONE_NUMBER_ID'] ?? '');
  const token = String(process.env['META_WA_ACCESS_TOKEN'] ?? config['access_token'] ?? '');
  const version = String(config['api_version'] ?? 'v25.0');
  if (!/^\d+$/.test(waba) || !/^\d+$/.test(number) || !/^v\d+\.0$/.test(version) || !token) throw new Error('Official WhatsApp account is unavailable');
  // Both the configured v1 and this gender's v2, read by exact name.
  const { data: who } = await admin.from('profiles').select('gender').eq('id', job.workspace_owner_id).single();
  const names = [...new Set([configured, brokerReminderV2Name(normalizeRitaGender(who?.gender))].filter(Boolean) as string[])];
  const found: BrokerReminderMetaTemplate[] = [];
  for (const n of names) {
    const check = await fetch(`https://graph.facebook.com/${version}/${waba}/message_templates?name=${encodeURIComponent(n)}&fields=name,status,language,components&limit=100`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
    if (!check.ok) throw new TemplateApprovalRequired(`Meta approval check failed (${check.status})`);
    found.push(...((await check.json() as { data?: BrokerReminderMetaTemplate[] }).data ?? []));
  }
  const result = { data: found };
  const { data: profile, error: profileError } = await admin.from('profiles').select('full_name,gender').eq('id', job.workspace_owner_id).single();
  const { data: onboarding, error: onboardingError } = await admin.from('admin_broker_onboarding').select('invitation_link_token').eq('user_id', job.workspace_owner_id).single();
  if (profileError || onboardingError) throw profileError ?? onboardingError;
  if (!profile || !onboarding?.invitation_link_token) throw new TemplateApprovalRequired('An authorized recipient and invitation link are required');
  const gender = normalizeRitaGender(profile.gender);
  // v2 (sign in next, with a login button) once Meta approves it; until then the configured v1.
  const v2 = verifiedBrokerReminderV2(result.data ?? [], gender);
  const name = v2 ? brokerReminderV2Name(gender) : configured;
  if (!name) throw new TemplateApprovalRequired('No approved 24-hour reminder template is configured');
  if (!v2 && !verifiedBrokerReminderTemplate(result.data ?? [], name, gender)) throw new TemplateApprovalRequired('Reminder template is not approved with the matching recipient-gender wording');
  const loginCode = v2 ? (await createTrackedLink(admin as never, { path: '/auth', source: 'reminder_v2', userId: job.workspace_owner_id })).split('/l/')[1] ?? '' : '';
  if (v2 && !loginCode) throw new Error('Tracked login link could not be created');
  const { data: stillAllowed, error: recheckError } = await admin.rpc('broker_nonresponse_job_eligible', { _key: job.job_key });
  if (recheckError) throw recheckError;
  if (!stillAllowed) { await saveJob(admin, job, { status: 'cancelled' }); return; }
  const messageId = await orderedRitaSend(admin, { flow: job.job_key, step: 'text', phone: job.phone, owner: job.sender_owner_id, payload: {} }, async () => {
    const response = await fetch(`https://graph.facebook.com/${version}/${number}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: job.phone, type: 'template', template: { name, language: { code: 'he' }, components: [{ type: 'body', parameters: [{ type: 'text', text: profile.full_name?.trim().split(/\s+/)[0] || (gender === 'female' ? 'חברה' : 'חבר') }] }, ...(v2 ? [{ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: decodeURIComponent(loginCode) }] }] : [])] } }), signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Reminder send requires review (${response.status})`);
    const body = await response.json() as { messages?: { id?: string }[] };
    const id = body.messages?.[0]?.id;
    if (!id) throw new Error('outreach_send_uncertain: reminder message ID missing');
    return id;
  });
  await saveJob(admin, job, { status: 'accepted', provider_message_id: messageId, last_error: null });
  const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: job.phone, _role: 'assistant', _content: `[תזכורת ${name}]`, _external_id: messageId, _kind: 'reminder' });
  if (logError) console.error('[rita-transcript] reminder', logError.message);
}

async function recoverLoginSequence(admin: RitaAdmin, job: Job) {
  const { data: journey, error } = await admin.from('broker_outreach_journeys').select('*').eq('broker_id', job.workspace_owner_id).single();
  if (error) throw error;
  if (!journey.enabled || journey.opted_out_at || journey.created_by !== job.sender_owner_id || journey.outreach_message_id !== job.source_message_id) {
    await saveJob(admin, job, { status: 'cancelled', last_error: 'Invitation checkpoint changed' });
    return;
  }
  const permission = await readBrokerLinkPermission(admin, journey.broker_id, journey.run_started_at);
  if (!permission.allowed) {
    await saveJob(admin, job, { status: 'cancelled', last_error: 'Valid separate link permission is required' });
    return;
  }
  const messageId = String((permission.decision?.detail as Record<string, unknown>)['inbound_message_id'] ?? '');
  if (!messageId) throw new Error('Missing stored permission message');
  const { data: existingLink, error: linkError } = await scopeBrokerRun(admin.from('broker_outreach_events').select('id').eq('broker_id', journey.broker_id).eq('kind', 'login_link_accepted'), journey.run_started_at).limit(1).maybeSingle();
  if (linkError) throw linkError;
  const voiceComplete = ['accepted', 'sent', 'delivered', 'read'].includes(journey.voice_status);
  if (voiceComplete && existingLink) {
    await saveJob(admin, job, { status: 'accepted', last_error: null });
    return;
  }
  let result: { status?: string; error?: string };
  if (journey.outreach_channel === 'email') {
    result = await sendBrokerVoice(admin, journey.broker_id);
    await updateBrokerLoginRecovery(admin, journey, result);
  } else {
    if (journey.outreach_channel !== 'whatsapp') throw new Error('Unsupported invitation channel');
    const { data: contact, error: contactError } = await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', journey.broker_id).eq('workspace_owner_id', journey.broker_id).single();
    if (contactError) throw contactError;
    if (!contact.whatsapp_phone || contact.whatsapp_phone !== job.phone) {
      await saveJob(admin, job, { status: 'cancelled', last_error: 'Saved recipient phone changed' });
      return;
    }
    result = await continueBrokerLoginSequence(admin, journey, { phone: contact.whatsapp_phone, messageId, resumed: true, voiceOnly: !!existingLink && !voiceComplete });
  }
  if (result.status === 'accepted' || result.status === 'link_resumed' || result.status === 'needs_review') return;
  throw new Error(result.error ?? `Invitation recovery incomplete (${result.status ?? 'unknown'})`);
}

export async function runBrokerOutreachRecovery(admin: RitaAdmin) {
  const { data: jobs, error } = await admin.rpc('claim_broker_outreach_recovery_jobs', { _limit: 2 });
  if (error) throw error;
  for (const job of jobs ?? []) {
    try {
      if (job.kind === 'post_call') await recoverPostCall(admin, job);
      else if (job.kind === 'login_sequence') await recoverLoginSequence(admin, job);
      else if (job.kind === 'login_reminder') {
        if (!job.sender_owner_id) throw new Error('Missing authorized invitation sender');
        const r = await sendBrokerLoginReminder(admin as never, job.workspace_owner_id, job.sender_owner_id);
        await saveJob(admin, job, { status: r.sent ? 'accepted' : 'cancelled', last_error: r.sent ? null : r.status });
      }
      else if (job.kind === 'day2_value') {
        if (!job.sender_owner_id) throw new Error('Missing authorized invitation sender');
        const r = await sendBrokerDay2Value(admin as never, job.workspace_owner_id, job.sender_owner_id);
        await saveJob(admin, job, { status: r.sent ? 'accepted' : 'cancelled', last_error: r.sent ? null : r.status });
      }
      else await sendNonresponseReminder(admin, job);
    } catch (error) {
      const reason = error instanceof Error ? error.message : JSON.stringify(error);
      console.error('[broker-outreach-recovery]', job.kind, job.job_key, reason);
      const retryable = job.kind === 'post_call'
        ? job.attempts < 10 && !/outreach_send_uncertain|requires review/.test(reason)
        : job.kind === 'login_sequence' && job.attempts < 6 && !/outreach_send_uncertain|מזהה הודעה|עדיין בבדיקה|חלון התגובה/.test(reason);
      const delay = job.kind === 'login_sequence' ? Math.min(30 * 60_000, 60_000 * 2 ** Math.max(0, job.attempts - 1)) : 120_000;
      await saveJob(admin, job, { status: error instanceof TemplateApprovalRequired ? 'blocked_template' : retryable ? 'pending' : 'needs_review', due_at: new Date(Date.now() + delay).toISOString(), last_error: reason.slice(0, 1000) });
    }
  }
  return { processed: jobs?.length ?? 0 };
}