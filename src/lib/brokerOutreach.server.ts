import { generateCompleteBrokerAudio } from './brokerOutreachAudio.server';
import { brokerVoiceChoice } from './brokerVoiceChoice';
import { brokerAddressName } from './brokerContactName.server';
import { uploadBrokerWhatsAppAudio } from './brokerOutreachMedia.server';
import { selectOutreachSender } from './outreachSender';
import { sendRitaOpening, orderedRitaSend } from '../../supabase/functions/_shared/ritaOpeningFlow';
import { readRitaPlatformMode } from '../../supabase/functions/_shared/ritaBrokerMessaging';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';
import { shortBrokerDemoCall, invitedBrokerDemoCall, brokerVoiceIntro, brokerPostInviteText, brokerQuickAccessText, brokerLoginReminderText, brokerDay2ValueText, brokerQuickAccessExplainText, isConfusedBrokerReply, brokerMaybeLaterText, linkNudgeBrokerCall, brokerCallMissedText, BROKER_QUICK_ACCESS_LABEL, BROKER_CONTINUE_LABEL, BROKER_MAYBE_LATER_BUTTON, brokerFollowupText, stripHebrewNiqqud, BROKER_LOGIN_CTA_LABEL, brokerDialingText, brokerPostCallMessages, brokerPostCallSummary, brokerSimulationAck, brokerSignedInAck, brokerLoginLinkPendingAck, brokerLoginLinkDeclined, brokerLoginLinkQuestion, brokerDeclineFarewell, brokerRemovalConfirmation, brokerAlternativeCallOffer, brokerAutoReplyNudge, BROKER_LINK_BUTTON_TITLE, brokerVoiceCallFollowup, BROKER_CALL_BUTTON_TITLE } from './brokerOutreachPolicy';
import { invitedBrokerCallStage } from './invitedBrokerPolicy';
import { isSimulationOpeningText } from '../../supabase/functions/_shared/simulationOpening';
import type { Json } from '@/integrations/supabase/types';
import { IVR_DEFAULT_VOICES } from '../../supabase/functions/_shared/ivrVoices';
import { invitationLink, shortInvitationLink, publicSiteOrigin } from '../../supabase/functions/_shared/importInvitationPolicy';
import { brokerLoginWelcome } from '../../supabase/functions/_shared/brokerLoginMessages';
import { loadBrokerRitaContext, generateBrokerRitaScript, generateBrokerFollowupText,generateBrokerFollowup, generateBrokerAnswer, RITA_DEMO_URL_RE } from './brokerRitaContext.server';
import { scopeBrokerRun, isCurrentBrokerRun } from './brokerJourneyRun';
import { readBrokerLinkPermission } from './brokerLinkPermission.server';

type Admin = (typeof import('@/integrations/supabase/client.server'))['supabaseAdmin'];
export async function outreachEvent(admin: Admin, brokerId: string, kind: string, detail: Record<string, unknown> = {}) {
  const { error } = await admin.from('broker_outreach_events').insert({ broker_id: brokerId, workspace_owner_id: brokerId, event_key: `${kind}:${crypto.randomUUID()}`, kind, detail: JSON.parse(JSON.stringify(detail)) as NonNullable<Json> });
  // Audit rows need a parent journey (FK); a missing journey (Super Admin rehearsal, reset or recreated account) must never fail the reply.
  if (error && (error as {code?:string}).code === '23503') { console.error('[broker-outreach-event] skipped without journey', kind, brokerId); return; }
  if (error) throw error;
}

export function brokerLoginRecoveryKey(journey: { broker_id: string; outreach_message_id: string | null }) {
  return `login-sequence:${journey.broker_id}:${journey.outreach_message_id ?? ''}`;
}

/** Durable work is queued before any external send; ordered-send claims still prevent duplicates. */
export async function queueBrokerLoginRecovery(admin: Admin, journey: { broker_id: string; created_by: string; outreach_message_id: string | null }, phone: string | null) {
  if (!journey.outreach_message_id) throw new Error('Missing invitation checkpoint');
  const { error } = await admin.from('broker_outreach_recovery_jobs').upsert({
    job_key: brokerLoginRecoveryKey(journey), kind: 'login_sequence', workspace_owner_id: journey.broker_id,
    source_message_id: journey.outreach_message_id, phone: phone || null, sender_owner_id: journey.created_by,
    status: 'pending', due_at: new Date().toISOString(), last_error: null,
  }, { onConflict: 'job_key', ignoreDuplicates: true });
  if (error) throw error;
}

export async function updateBrokerLoginRecovery(admin: Admin, journey: { broker_id: string; outreach_message_id: string | null }, result: { status?: string; error?: string }) {
  const status = result.status === 'needs_review' ? 'needs_review'
    : result.status === 'accepted' || result.status === 'link_resumed' ? 'accepted'
      : result.status === 'declined' || result.status === 'consent_required' ? 'cancelled' : 'pending';
  const { error } = await admin.from('broker_outreach_recovery_jobs').update({
    status, due_at: new Date(Date.now() + (status === 'pending' ? 60_000 : 0)).toISOString(), last_error: result.error ?? null,
    updated_at: new Date().toISOString(),
  }).eq('job_key', brokerLoginRecoveryKey(journey));
  if (error) throw error;
}

export async function cancelBrokerDemo(admin: Admin, brokerId: string) {
  const { data: cancelled, error } = await admin.rpc('cancel_rita_broker_demo', { _broker: brokerId });
  if (error) throw error;
  await outreachEvent(admin, brokerId, cancelled ? 'call_cancelled' : 'cancel_requested');
  return { cancelled: !!cancelled, pending: !cancelled };
}

export async function scheduleBrokerDemo(admin: Admin, brokerId: string) {
  const { data: queued, error } = await admin.rpc('arm_rita_broker_demo', { _broker: brokerId });
  if (error) throw error;
  if (queued) await outreachEvent(admin, brokerId, 'call_scheduled', { provider: 'elevenlabs' });
}

/** One WhatsApp reminder an hour after the login button; it checks again before sending and is dropped once he signs in. */
async function queueBrokerLoginReminder(admin: Admin, brokerId: string, phone: string, senderId: string|null){
  if(!senderId)return;
  const {error}=await admin.from('broker_outreach_recovery_jobs').upsert({job_key:`login_reminder:${brokerId}`,kind:'login_reminder',workspace_owner_id:brokerId,phone,sender_owner_id:senderId,status:'pending',due_at:new Date(Date.now()+60*60_000).toISOString()},{onConflict:'job_key',ignoreDuplicates:true});
  if(error)console.error('[broker-login-reminder] queue',error.message);
}

/** Sends the hour-later login reminder once, only while he has not signed in, did not opt out and is inside the 24 hour reply window. */
export async function sendBrokerLoginReminder(admin: Admin, brokerId: string, senderId: string): Promise<{sent:boolean;status:string}> {
  const {data:j,error}=await admin.from('broker_outreach_journeys').select('enabled,opted_out_at,first_otp_login_at,run_started_at,outreach_message_id').eq('broker_id',brokerId).maybeSingle();
  if(error)throw error;
  if(!j||!j.enabled||j.opted_out_at||j.first_otp_login_at)return {sent:false,status:'not_needed'};
  const {data:onb}=await admin.from('admin_broker_onboarding').select('first_login_at,invitation_link_token').eq('user_id',brokerId).maybeSingle();
  if(onb?.first_login_at)return {sent:false,status:'signed_in'};
  if(!onb?.invitation_link_token)return {sent:false,status:'no_link'};
  const {data:stops}=await scopeBrokerRun(admin.from('broker_outreach_events').select('kind').eq('broker_id',brokerId).in('kind',['opt_out','decline_farewell_sent','login_link_declined','login_link_reminder_sent','first_otp_login']),j.run_started_at).limit(1);
  if(stops?.length)return {sent:false,status:'stopped'};
  const {data:contact}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',brokerId).eq('workspace_owner_id',brokerId).maybeSingle();
  const phone=contact?.whatsapp_phone;
  if(!phone)return {sent:false,status:'no_phone'};
  // A free message is allowed only within 24 hours of his last message; a margin keeps it safely inside.
  const {data:last}=await admin.from('visitor_whatsapp_messages').select('created_at').eq('phone',phone).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(!last||Date.parse(last.created_at)<Date.now()-23*3600_000)return {sent:false,status:'window_closed'};
  const context=await loadBrokerRitaContext(admin,brokerId);
  const link=shortInvitationLink(publicSiteOrigin(process.env['PUBLIC_SITE_URL']??''),onb.invitation_link_token);
  const message=brokerLoginReminderText(context.firstName,context.gender,context.draftCount);
  const label=context.draftCount>0?BROKER_QUICK_ACCESS_LABEL:BROKER_CONTINUE_LABEL;
  const id=await orderedRitaSend(admin,{flow:`broker-login-reminder:${brokerId}`,step:'text',phone,owner:senderId,payload:invitationPayload(brokerId,j.outreach_message_id,{phone_number:phone,message,cta_url:link,cta_label:label})},payload=>officialOutreachSend(admin,senderId,payload));
  await outreachEvent(admin,brokerId,'login_link_reminder_sent',{message_id:id,body:message});
  return {sent:true,status:'sent'};
}

/** Queues the day-two message for 21 hours after his last WhatsApp message, so it stays inside the reply window. */
export async function queueBrokerDay2Value(admin: Admin, brokerId: string){
  const {data:j}=await admin.from('broker_outreach_journeys').select('created_by').eq('broker_id',brokerId).maybeSingle();
  const {data:contact}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',brokerId).eq('workspace_owner_id',brokerId).maybeSingle();
  if(!j?.created_by||!contact?.whatsapp_phone)return;
  const {data:last}=await admin.from('visitor_whatsapp_messages').select('created_at').eq('phone',contact.whatsapp_phone).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(!last)return;
  const due=Math.max(Date.parse(last.created_at)+21*3600_000,Date.now()+2*3600_000);
  if(due>Date.parse(last.created_at)+23*3600_000)return;
  const {error}=await admin.from('broker_outreach_recovery_jobs').upsert({job_key:`day2_value:${brokerId}`,kind:'day2_value',workspace_owner_id:brokerId,phone:contact.whatsapp_phone,sender_owner_id:j.created_by,status:'pending',due_at:new Date(due).toISOString()},{onConflict:'job_key',ignoreDuplicates:true});
  if(error)console.error('[broker-day2] queue',error.message);
}

/** Sends the day-two message once: skipped if he already shared or sent, opted out, or the reply window closed. */
export async function sendBrokerDay2Value(admin: Admin, brokerId: string, senderId: string): Promise<{sent:boolean;status:string}> {
  const {data:j,error}=await admin.from('broker_outreach_journeys').select('enabled,opted_out_at,first_otp_login_at,outreach_message_id').eq('broker_id',brokerId).maybeSingle();
  if(error)throw error;
  if(!j||!j.enabled||j.opted_out_at||!j.first_otp_login_at)return {sent:false,status:'not_needed'};
  const {data:stops}=await admin.from('broker_outreach_events').select('kind').eq('broker_id',brokerId).in('kind',['opt_out','decline_farewell_sent','day2_value_sent']).limit(1);
  if(stops?.length)return {sent:false,status:'stopped'};
  const {count:sends}=await admin.from('lead_property_sends' as never).select('id',{count:'exact',head:true}).eq('workspace_owner_id',brokerId);
  if((sends??0)>0)return {sent:false,status:'already_active'};
  const {data:listing}=await admin.from('listings').select('id,address,neighborhood,city').eq('workspace_owner_id',brokerId).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(!listing)return {sent:false,status:'no_listing'};
  const {data:contact}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',brokerId).eq('workspace_owner_id',brokerId).maybeSingle();
  const phone=contact?.whatsapp_phone;
  if(!phone)return {sent:false,status:'no_phone'};
  const {data:last}=await admin.from('visitor_whatsapp_messages').select('created_at').eq('phone',phone).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(!last||Date.parse(last.created_at)<Date.now()-23*3600_000)return {sent:false,status:'window_closed'};
  const {count:views}=await admin.from('listing_stat_events').select('id',{count:'exact',head:true}).eq('listing_id',listing.id).eq('event_type','view').gte('created_at',j.first_otp_login_at);
  const street=String(listing.address??'').replace(/\d+[א-ת]?/g,'').replace(/\s+/g,' ').trim();
  const place=[street?`ברחוב ${street.replace(/^רחוב\s+/,'')}`:'',listing.neighborhood?`ב${listing.neighborhood}`:'',listing.city?`ב${listing.city}`:''].filter(Boolean).slice(0,2).join(' ')||'שלך';
  const context=await loadBrokerRitaContext(admin,brokerId);
  const message=brokerDay2ValueText(context.firstName,context.gender,place,views??0);
  const link=`${publicSiteOrigin(process.env['PUBLIC_SITE_URL']??'')}/properties/${listing.id}?share=1`;
  const id=await orderedRitaSend(admin,{flow:`broker-day2:${brokerId}`,step:'text',phone,owner:senderId,payload:invitationPayload(brokerId,j.outreach_message_id,{phone_number:phone,message,cta_url:link,cta_label:'לשיתוף הנכס'})},payload=>officialOutreachSend(admin,senderId,payload));
  await outreachEvent(admin,brokerId,'day2_value_sent',{message_id:id,body:message,views:views??0,listing_id:listing.id});
  return {sent:true,status:'sent'};
}

function invitationPayload(brokerId: string, outreachId: string | null | undefined, payload: Record<string, unknown>) {
  return outreachId ? { ...payload, broker_id: brokerId, broker_outreach_id: outreachId } : payload;
}

/** Claimed once at the server-owned due time by the existing minute dispatcher. */
export async function dispatchBrokerDemo(admin: Admin, brokerId: string) {
  const { data: claimed, error } = await admin.rpc('claim_rita_broker_demo', { _broker: brokerId });
  if (error) throw error;
  if (!claimed || typeof claimed !== 'object' || Array.isArray(claimed)) return { dispatched: false };
  const verifiedPhone = typeof claimed['call_phone'] === 'string' ? claimed['call_phone'] : typeof claimed['otp_verified_phone'] === 'string' ? claimed['otp_verified_phone'] : '';
  try {
    const context = await loadBrokerRitaContext(admin, brokerId);
    const dueAt = typeof claimed['call_due_at'] === 'string' ? Date.parse(claimed['call_due_at']) : NaN;
    if (!Number.isFinite(dueAt) || Date.now() > dueAt + 90_000) throw new Error('חלון השיחה חלף בטעינת ההקשר; נדרש אישור חדש');
    const nudge = claimed['stage'] === 'link_nudge';
    const stage = context.hasLoggedIn ? 'onboarded_welcome' : invitedBrokerCallStage(claimed['first_otp_login_at']);
    const script = nudge ? linkNudgeBrokerCall(context.firstName, context.gender, context.draftCount) : stage === 'invited' ? invitedBrokerDemoCall(context.firstName, context.gender, context.draftCount) : shortBrokerDemoCall(context.firstName, context.gender);
    const { data: sender, error: senderError } = await admin.from('broker_outreach_journeys').select('created_by,outreach_message_id').eq('broker_id', brokerId).single();
    if (senderError || !sender?.created_by) throw senderError ?? new Error('Missing authorized sender');
    // The short "Rita is calling" WhatsApp is a courtesy: when it fails (e.g. outside the 24 hour window) the approved call still goes out.
    if (!nudge) await orderedRitaSend(admin, { flow: `broker-call:${brokerId}:${String(claimed['call_due_at'])}`, step: 'dialing', phone: verifiedPhone, owner: sender.created_by,
      payload: invitationPayload(brokerId, sender.outreach_message_id, { phone_number: verifiedPhone, message: brokerDialingText(context.gender) }),
    }, payload => officialOutreachSend(admin, sender.created_by, payload)).catch(sendError => outreachEvent(admin, brokerId, 'call_notice_failed', { reason: sendError instanceof Error ? sendError.message : 'send failed' }));
    const { startRitaOutboundCall } = await import('./ritaVoiceOutbound.server');
    const result = await startRitaOutboundCall({ admin, userClient: admin, userId: null, service: true, ...(stage === 'onboarded_welcome' ? { brokerStage: stage } : nudge ? { brokerStage: 'link_nudge' as const } : {}), rawInput: {
      workspace_owner_id: brokerId, phone_number: verifiedPhone,
      source: 'broker_invitation', call_role: 'broker_invite',
      invite_context: stripHebrewNiqqud(context.facts).slice(0, 1500),
      instructions: stripHebrewNiqqud(script.prompt).slice(0, 1500),
    } });
    const { error: savedError } = await admin.from('broker_outreach_journeys').update({ call_provider_id: result.conversation_id, call_status: 'pending', last_error: null }).eq('broker_id', brokerId).eq('call_status', 'scheduling');
    if (savedError) throw savedError;
    await outreachEvent(admin, brokerId, 'call_dispatched', { provider: 'elevenlabs', conversation_id: result.conversation_id });
    return { dispatched: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'השיחה לא נשלחה';
    await admin.from('broker_outreach_journeys').update({ call_status: 'blocked', last_error: reason }).eq('broker_id', brokerId).eq('call_status', 'scheduling');
    await outreachEvent(admin, brokerId, 'call_dispatch_failed', { reason });
    return { dispatched: false, blocked: true };
  }
}

/** A busy line or no answer on the demo call: one message, and one more try in 10 minutes through the same scheduled dial. */
export async function handleBrokerCallMissed(admin: Admin, brokerId: string, reason: string, conversationId: string, phone: string | null) {
  if (!/busy|no[\s_-]?answer|unanswered|not[\s_-]?answered|תפוס|לא נענ/i.test(reason)) return { retried: false };
  const since = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const { data: earlier } = await admin.from('broker_outreach_events').select('id').eq('broker_id', brokerId).eq('kind', 'call_retry_scheduled').gte('created_at', since).limit(1).maybeSingle();
  const { data: j } = await admin.from('broker_outreach_journeys').select('created_by,outreach_message_id,call_provider_id').eq('broker_id', brokerId).maybeSingle();
  const { data: profile } = await admin.from('profiles').select('gender').eq('id', brokerId).maybeSingle();
  const owner = j?.created_by;
  if (!owner || !phone) return { retried: false };
  if (earlier) {
    // The second try did not connect either: no more dialing, Rita stays available in the chat.
    await outreachEvent(admin, brokerId, 'call_retry_exhausted', { reason, conversation_id: conversationId });
    return { retried: false };
  }
  const dueAt = new Date(Date.now() + 10 * 60_000).toISOString();
  const { error } = await admin.from('broker_outreach_journeys').update({ call_status: 'pending', call_provider: 'elevenlabs', call_provider_id: null, call_due_at: dueAt, last_error: null }).eq('broker_id', brokerId).eq('call_provider_id', conversationId);
  if (error) throw error;
  await orderedRitaSend(admin, { flow: `broker-call-missed:${brokerId}:${conversationId}`, step: 'text', phone, owner,
    payload: invitationPayload(brokerId, j?.outreach_message_id, { phone_number: phone, message: brokerCallMissedText(profile?.gender) }),
  }, payload => officialOutreachSend(admin, owner, payload));
  await outreachEvent(admin, brokerId, 'call_retry_scheduled', { reason, conversation_id: conversationId, due_at: dueAt });
  return { retried: true, due_at: dueAt };
}

async function ensureOutreachTranscript(admin: Admin, phone: string, content: string, externalId: string, kind: 'text' | 'voice' | 'image') {
  const { data: sessionId, error } = await admin.rpc('record_rita_whatsapp_message', {
    _phone: phone, _role: 'assistant', _content: content, _external_id: externalId, _kind: kind,
  });
  if (error || !sessionId) throw new Error(`transcript_logging_failed: ${error?.message ?? 'שיחת ההזמנה לא נמצאה'}`);
}

async function ensureEmailTranscript(admin: Admin, brokerId: string, content: string, externalId: string, role: 'user'|'assistant'='assistant') {
  const {data,error}=await admin.rpc('record_rita_outreach_message',{_user:brokerId,_channel:'email',_role:role,_content:content,_external_id:`email-followup:${externalId}`,_kind:'invitation'});
  if(error||!data)throw new Error(`transcript_logging_failed: ${error?.message??'שיחת המייל לא נמצאה'}`);
}

export async function officialOutreachSend(admin: Admin, ownerId: string, payload: Record<string, unknown>) {
  if (typeof payload['message'] === 'string') payload = { ...payload, message: stripHebrewNiqqud(payload['message']) };
  if(typeof payload['audio_url']==='string'){
    const configs: Record<string,unknown>[] = [];
    for (const column of ['tenant_id','user_id'] as const) {
      const {data:rows,error}=await admin.from('wa_providers').select('config').eq(column,ownerId).eq('provider_name','WBA').eq('is_active',true).order('updated_at',{ascending:false}).limit(20);
      if(error)throw error;
      configs.push(...(rows??[]).map(row=>row.config as Record<string,unknown>));
    }
    // The shared TORAFF line is system-owned, never an arbitrary other tenant's WBA.
    if (!selectOutreachSender(configs,{})) {
      const {data:owners,error:ownerError}=await admin.from('user_roles').select('user_id').eq('role','super_admin').limit(100);
      if(ownerError)throw ownerError;
      const ids=(owners??[]).map(row=>row.user_id);
      if(ids.length){
        const {data:rows,error}=await admin.from('wa_providers').select('config').in('user_id',ids).is('tenant_id',null).eq('provider_name','WBA').eq('is_active',true).eq('is_official',true).order('updated_at',{ascending:false}).limit(20);
        if(error)throw error;
        for(const row of rows??[]){
          const cfg=row.config as Record<string,unknown>;
          if(String(cfg['display_phone_number']??cfg['phone_number']??'').replace(/\D/g,'')==='972537983832')configs.push({...cfg,access_token:process.env['META_WA_ACCESS_TOKEN']??cfg['access_token']});
        }
      }
    }
    const sender=selectOutreachSender(configs,{
      phone_number_id:process.env['META_WA_PHONE_NUMBER_ID']??process.env['META_PHONE_NUMBER_ID'],
      access_token:process.env['META_WA_ACCESS_TOKEN']??process.env['META_ACCESS_TOKEN'],
    });
    if(!sender)throw new Error('לא מוגדר ערוץ WhatsApp פעיל במרחב המורשה או במערכת');
    const audio=new URL(payload['audio_url']);const appStorage=process.env['SUPABASE_URL'];
    if(!appStorage||audio.origin!==new URL(appStorage).origin||!audio.pathname.startsWith(`/storage/v1/object/sign/ivr-audio/${ownerId}/`))throw new Error('ההקלטה אינה שייכת לשולח המורשה');
    const path=decodeURIComponent(audio.pathname.slice('/storage/v1/object/sign/ivr-audio/'.length));
    let file: Blob | null = null; let fileError: unknown = null;
    // Storage download has no recipient-visible effect; retry transient fetch hiccups before upload.
    for(let attempt=0;attempt<3;attempt++){
      const downloaded=await admin.storage.from('ivr-audio').download(path);
      file=downloaded.data;fileError=downloaded.error;
      if(!fileError&&file)break;
      if(attempt<2)await new Promise(resolve=>setTimeout(resolve,200*(attempt+1)));
    }
    if(fileError||!file)throw fileError??new Error('קובץ ההקלטה אינו זמין לשליחה');
    const mediaId=await uploadBrokerWhatsAppAudio(sender,file);
    const response=await fetch(`https://graph.facebook.com/${sender.version}/${sender.phoneNumberId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${sender.token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:payload['phone_number'],type:'audio',audio:{id:mediaId}}),signal:AbortSignal.timeout(15_000)}).catch(()=>{throw new Error('outreach_send_uncertain: לא ניתן לאשר אם ההקלטה נשלחה; נדרשת בדיקה לפני ניסיון נוסף');});
    const raw=await response.text();if(!response.ok){console.error('[broker-outreach-audio]',response.status,raw.slice(0,2000));throw new Error(`Meta דחתה שליחת הקלטה (${response.status}): ${raw}`);}
    const body=JSON.parse(raw) as {messages?:{id?:string}[]};const id=body.messages?.[0]?.id;if(!id)throw new Error('outreach_send_uncertain: WhatsApp התקבלה ללא מזהה הודעה; נדרשת בדיקה לפני ניסיון נוסף');
    await ensureOutreachTranscript(admin,String(payload['phone_number']??''),'🎤 הודעה קולית',id,'voice');
    return id;
  }
  const key=process.env['SUPABASE_SERVICE_ROLE_KEY']; const url=process.env['SUPABASE_URL'];
  if(!key||!url)throw new Error('חיבור השליחה הרשמי אינו זמין');
  const response=await fetch(`${url}/functions/v1/send-whatsapp`,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({...payload,tenant_id:ownerId,force_official:true}),signal:AbortSignal.timeout(15_000)});
  const raw=await response.text();
  let data:{success?:boolean;message_id?:string;error?:string;skipped?:string};
  try{data=JSON.parse(raw) as {success?:boolean;message_id?:string;error?:string;skipped?:string};}catch{throw new Error(`שליחת WhatsApp החזירה תשובה לא תקינה (${response.status})`);}
  if(!response.ok||!data.success){console.error('[broker-outreach-whatsapp]',response.status,raw.slice(0,2000));throw new Error(data.error??(data.skipped?`send_skipped:${data.skipped}`:`שליחת WhatsApp לא התקבלה (${response.status})`));}
  if(!data.message_id)throw new Error('outreach_send_uncertain: WhatsApp התקבלה ללא מזהה הודעה; נדרשת בדיקה לפני ניסיון נוסף');
  const shown=typeof payload['message']==='string'?payload['message']:typeof payload['image_url']==='string'?'🖼️ תמונה':'';
  if(shown)await ensureOutreachTranscript(admin,String(payload['phone_number']??''),shown,data.message_id,typeof payload['image_url']==='string'?'image':'text');
  // The link button shows in the chat by its label only; the personal login link itself is never stored in the transcript.
  if(shown&&typeof payload['cta_label']==='string'){const {error:buttonError}=await admin.from('rita_live_messages').update({media:{kind:'button',label:payload['cta_label']}}).eq('external_id',data.message_id).is('media',null);if(buttonError)console.error('[broker-outreach] button label',buttonError.message);}
  return data.message_id;
}

/** Continues from durable consent/preparation checkpoints; ordered sends prevent duplicates. */
export async function continueBrokerLoginSequence(admin: Admin, j: Record<string, any> & { broker_id: string; created_by: string; outreach_message_id: string | null; run_started_at: string | null }, input: { phone: string; messageId: string; resumed?: boolean; voiceOnly?: boolean }) {
  const { decision, allowed } = await readBrokerLinkPermission(admin, j.broker_id, j.run_started_at);
  if (decision?.kind === 'login_link_declined') return { handled: true, status: 'declined' as const };
  if (!allowed) return { handled: true, status: 'consent_required' as const };
  await queueBrokerLoginRecovery(admin, j, input.phone);
  const { data: preparation, error: preparationError } = await scopeBrokerRun(admin.from('broker_outreach_events').select('id,kind,detail').eq('broker_id', j.broker_id).in('kind', ['login_link_preparation_sent', 'login_link_preparation_failed']), j.run_started_at).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (preparationError) throw preparationError;
  const previousFailureReason = String((preparation?.detail as Record<string, unknown> | null)?.['reason'] ?? '');
  if (preparation?.kind === 'login_link_preparation_failed' && /outreach_send_uncertain|מזהה הודעה/.test(previousFailureReason)) throw new Error('שליחת הודעת ההכנה הקודמת עדיין בבדיקה');
  if (preparation?.kind !== 'login_link_preparation_sent') {
    const retryKey = input.resumed && preparation?.kind === 'login_link_preparation_failed' ? `${input.messageId}:retry:${preparation.id}` : undefined;
    try {
      const preparationMessageId = await sendSignedInBrokerAck(admin, { brokerId: j.broker_id, owner: j.created_by, phone: input.phone, messageId: input.messageId, kind: 'link_pending', outreachId: j.outreach_message_id ?? undefined, ...(retryKey ? { retryKey } : {}) });
      await outreachEvent(admin, j.broker_id, 'login_link_preparation_sent', { inbound_message_id: input.messageId, message_id: preparationMessageId, resumed: input.resumed === true, ...(retryKey ? { retry_of: preparation?.id } : {}) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'שליחת הודעת ההכנה נכשלה';
      await outreachEvent(admin, j.broker_id, 'login_link_preparation_failed', { inbound_message_id: input.messageId, reason, resumed: input.resumed === true });
      throw error;
    }
  }
  const result = await sendBrokerVoice(admin, j.broker_id, undefined, input.voiceOnly === true);
  await updateBrokerLoginRecovery(admin, j, result);
  return result;
}

/** Sends the consented opening, then resumes only missing voice/link checkpoints. */
export async function sendBrokerVoice(admin: Admin, brokerId: string, inbound?: { phone: string; messageId: string; text: string; resume?: boolean }, voiceOnly = false): Promise<{ sent: boolean; status: string; message_id?: string | null; link_message_id?: string; error?: string; followup_status?: string }> {
  const key=process.env['ELEVENLABS_API_KEY'];const voiceId=IVR_DEFAULT_VOICES[0].voice_id;
  const {data:j,error:je}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',brokerId).single();
  if(je)throw je;
  if(!j.enabled||!j.interested_at||j.opted_out_at||!j.outreach_message_id)return {sent:false,status:'not_eligible'};
  const emailReply=j.outreach_channel==='email';
  const {data:contact,error:ce}=emailReply?{data:null,error:null}:await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',brokerId).eq('workspace_owner_id',brokerId).single();
  const {data:p,error:pe}=await admin.from('profiles').select('full_name,gender,email,phone').eq('id',brokerId).single();
  if(ce||pe)throw ce??pe;
  const {data:onboarding,error:onboardingError}=await admin.from('admin_broker_onboarding').select('invitation_link_token').eq('user_id',brokerId).maybeSingle();
  if(onboardingError)throw onboardingError;
  const loginLink=onboarding?.invitation_link_token?invitationLink(publicSiteOrigin(process.env['PUBLIC_SITE_URL']??''),brokerId,onboarding.invitation_link_token):null;
  const whatsAppLoginLink=onboarding?.invitation_link_token?shortInvitationLink(publicSiteOrigin(process.env['PUBLIC_SITE_URL']??''),onboarding.invitation_link_token):null;
  const context=await loadBrokerRitaContext(admin,brokerId);

  if(inbound&&!emailReply){
    if(!['not_requested','pending','generating'].includes(j.voice_status))return {sent:false,status:'duplicate'};
    const {data:previous}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id').eq('broker_id',brokerId).eq('kind','initial_reply_accepted'),j.run_started_at).limit(1).maybeSingle();
    if(previous)return {sent:false,status:'duplicate'};
    if(inbound.phone!==contact?.whatsapp_phone)throw new Error('מספר התשובה אינו תואם למתווך');
    if(!inbound.resume){
      const {data:replyClaim,error:replyError}=await admin.rpc('claim_visitor_whatsapp_message',{_phone:inbound.phone,_name:p.full_name??'',_text:inbound.text,_message_id:inbound.messageId,_introduction:true});
      if(replyError||replyClaim!=='claimed')throw new Error('לא ניתן לתבוע את הודעת ההזמנה');
    }
    // The first yes is the moment: the account button goes out at once (no second question), then the recording and the call offer.
    if(!whatsAppLoginLink)throw new Error('קישור הכניסה האישי אינו זמין; נדרש תיקון לפני שליחה');
    // "What?" or "who is this?" gets a short explanation before the same button, never "great!".
    const reply=(isConfusedBrokerReply(inbound.text)?brokerQuickAccessExplainText:brokerQuickAccessText)(context.firstName,context.gender,context.draftCount);
    const label=context.draftCount>0?BROKER_QUICK_ACCESS_LABEL:BROKER_CONTINUE_LABEL;
    let linkId:string;
    try{
      linkId=await orderedRitaSend(admin,{flow:`broker-login-link:${brokerId}:${j.outreach_message_id}`,step:'text',phone:inbound.phone,owner:j.created_by,payload:invitationPayload(brokerId,j.outreach_message_id,{phone_number:inbound.phone,message:reply,cta_url:whatsAppLoginLink,cta_label:label,visitor_reply_message_id:inbound.messageId})},payload=>officialOutreachSend(admin,j.created_by,payload));
    }catch(error){
      await admin.from('broker_outreach_journeys').update({voice_status:'pending',last_error:error instanceof Error?error.message:'reply_failed',updated_at:new Date().toISOString()}).eq('broker_id',brokerId).is('voice_message_id',null);
      await outreachEvent(admin,brokerId,'login_link_failed',{inbound_message_id:inbound.messageId,reason:error instanceof Error?error.message:'שליחת הכפתור לחשבון נכשלה',first_yes:true});
      throw error;
    }
    await outreachEvent(admin,brokerId,'initial_reply_accepted',{message_id:linkId,inbound_message_id:inbound.messageId,body:reply,permission_version:2,first_yes:true});
    await outreachEvent(admin,brokerId,'login_link_requested',{inbound_message_id:inbound.messageId,text:inbound.text,explicit_confirmation:true,first_yes:true,question_message_id:linkId});
    await outreachEvent(admin,brokerId,'login_link_accepted',{message_id:linkId,first_yes:true});
    await queueBrokerLoginReminder(admin,brokerId,inbound.phone,j.created_by);
    const {error:replySaveError}=await admin.from('visitor_whatsapp_messages').update({reply,state:'sent'}).eq('message_id',inbound.messageId).eq('phone',inbound.phone);
    if(replySaveError)console.error('[broker-first-yes] reply save',replySaveError.message);
    await admin.from('broker_outreach_journeys').update({voice_status:'pending',last_error:null,updated_at:new Date().toISOString()}).eq('broker_id',brokerId).eq('outreach_message_id',j.outreach_message_id);
    // A yes to the link is not a yes to a phone call: Rita calls only after an explicit yes to the call offer that follows.
    // The recording and the call offer follow; the link step is already sent, so it is not sent twice.
    const followup:{sent:boolean;status:string}=await sendBrokerVoice(admin,brokerId,undefined,true).then((r:{sent:boolean;status:string})=>r,(error:unknown)=>{console.error('[broker-first-yes] recording',error instanceof Error?error.message:error);return {sent:false,status:'voice_failed'};});
    return {sent:true,status:'login_link_sent',message_id:linkId,followup_status:followup.status};
  }

  {
    const {decision,allowed}=await readBrokerLinkPermission(admin,brokerId,j.run_started_at);
    if(decision?.kind==='login_link_declined')return {sent:false,status:'declined'};
    if(!allowed)return {sent:false,status:'consent_required'};
    if(emailReply?!loginLink:!whatsAppLoginLink)throw new Error('קישור הכניסה האישי אינו זמין; נדרש תיקון לפני שליחה');
  }
  if(!emailReply&&['accepted','sent','delivered','read'].includes(j.voice_status)){
    const {data:existingLink,error:existingLinkError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id').eq('broker_id',brokerId).eq('kind','login_link_accepted'),j.run_started_at).limit(1).maybeSingle();
    if(existingLinkError)throw existingLinkError;
    if(existingLink)return {sent:false,status:'duplicate'};
    if(!contact?.whatsapp_phone)throw new Error('לא נשמר מספר וואטסאפ אישי');
    try{
      const linkMessageId=await orderedRitaSend(admin,{flow:`broker-login-link:${brokerId}:${j.outreach_message_id}`,step:'text',phone:contact.whatsapp_phone,owner:j.created_by,payload:invitationPayload(brokerId,j.outreach_message_id,{phone_number:contact.whatsapp_phone,message:`${BROKER_LOGIN_CTA_LABEL}:\n${whatsAppLoginLink}`,cta_url:whatsAppLoginLink,cta_label:BROKER_LOGIN_CTA_LABEL})},payload=>officialOutreachSend(admin,j.created_by,payload));
      await outreachEvent(admin,brokerId,'login_link_accepted',{message_id:linkMessageId,voice_message_id:j.voice_message_id,resumed:true});
      await admin.from('broker_outreach_journeys').update({last_error:null,updated_at:new Date().toISOString()}).eq('broker_id',brokerId);
      return {sent:true,status:'link_resumed',message_id:j.voice_message_id,link_message_id:linkMessageId};
    }catch(linkError){
      const reason=linkError instanceof Error?linkError.message:'שליחת קישור הכניסה נכשלה';
      await admin.from('broker_outreach_journeys').update({last_error:reason,updated_at:new Date().toISOString()}).eq('broker_id',brokerId);
      await outreachEvent(admin,brokerId,'login_link_failed',{reason,voice_message_id:j.voice_message_id,resumed:true});
      return {sent:true,status:'link_failed',message_id:j.voice_message_id,error:reason};
    }
  }
  if(!key||!voiceId)throw new Error('נדרש חיבור ElevenLabs וקול ריטה שמור');
  if(!['pending','generating'].includes(j.voice_status))return {sent:false,status:'duplicate'};
  if(!emailReply&&Date.parse(j.interested_at)<Date.now()-86_400_000)throw new Error('חלון התגובה של WhatsApp הסתיים; נדרשת שיחה חדשה לפני שליחת הקלטה');
  const now=new Date().toISOString();
  let {data:claim,error:claimError}=await admin.from('broker_outreach_journeys').update({voice_status:'generating',updated_at:now}).eq('broker_id',brokerId).eq('outreach_message_id',j.outreach_message_id).eq('voice_status','pending').is('opted_out_at',null).select('broker_id').maybeSingle();
  if(!claim){
    const stale=new Date(Date.now()-120_000).toISOString();
    const recovered=await admin.from('broker_outreach_journeys').update({voice_status:'generating',updated_at:now}).eq('broker_id',brokerId).eq('outreach_message_id',j.outreach_message_id).eq('voice_status','generating').lt('updated_at',stale).is('voice_message_id',null).is('opted_out_at',null).select('broker_id').maybeSingle();
    claim=recovered.data;claimError=recovered.error;
  }
  if(claimError)throw claimError;if(!claim)return {sent:false,status:'duplicate'};
  let outboundStarted=false;
  try {
    let text:string;
    if(emailReply){
      const aiKey=process.env['LOVABLE_API_KEY'];if(!aiKey)throw new Error('מנוע הנוסח של ריטה אינו זמין');
      text=await generateBrokerRitaScript(context,aiKey);
    }else text=brokerVoiceIntro(context.firstName,context.gender,context.draftCount,context.propertyContext,true,context.hasLoggedIn,true);
    text=stripHebrewNiqqud(text);
    // Retry generation: a transient TTS failure must not drop the recording.
    let audio:Awaited<ReturnType<typeof generateCompleteBrokerAudio>>|undefined;let lastAudioError:unknown;
    for(let attempt=0;attempt<3;attempt++){try{audio=await generateCompleteBrokerAudio(text,key);lastAudioError=null;break;}catch(e){lastAudioError=e;await new Promise(r=>setTimeout(r,800*(attempt+1)));}}
    if(!audio)throw lastAudioError??new Error('יצירת ההקלטה נכשלה');
    const path=`${j.created_by}/broker-outreach/${brokerId}/${crypto.randomUUID()}.mp3`;
    const {error:uploadError}=await admin.storage.from('ivr-audio').upload(path,audio,{contentType:'audio/mpeg'});if(uploadError)throw uploadError;
    const {data:signed,error:signError}=await admin.storage.from('ivr-audio').createSignedUrl(path,3600);if(signError||!signed?.signedUrl)throw signError??new Error('ההקלטה אינה זמינה');
    const {data:latest,error:latestError}=await admin.from('broker_outreach_journeys').select('enabled,opted_out_at,outreach_message_id').eq('broker_id',brokerId).single();if(latestError)throw latestError;
    if(!latest.enabled||latest.opted_out_at||latest.outreach_message_id!==j.outreach_message_id)return {sent:false,status:'cancelled'};
    const {error:stateError}=await admin.from('broker_outreach_journeys').update({voice_status:'sending'}).eq('broker_id',brokerId);if(stateError)throw stateError;
    outboundStarted=true;
    let messageId:string;
    if(emailReply){
      if(!p.email||p.email.endsWith('.invalid'))throw new Error('אין כתובת מייל תקינה לשליחת ההקלטה');
      const gatewayKey=process.env['LOVABLE_API_KEY'];const resendKey=process.env['RESEND_API_KEY'];
      if(!gatewayKey||!resendKey)throw new Error('חיבור המייל אינו זמין');
      let binary='';for(const value of audio)binary+=String.fromCharCode(value);
      const response=await fetch('https://connector-gateway.lovable.dev/resend/emails',{method:'POST',headers:{Authorization:`Bearer ${gatewayKey}`,'X-Connection-Api-Key':resendKey,'Content-Type':'application/json','Idempotency-Key':`broker-audio-${brokerId}-${j.outreach_message_id}`},body:JSON.stringify({from:`TORAFF <${process.env['RESEND_FROM_EMAIL']??'join@toraff.co.il'}>`,to:[p.email],subject:'הסבר קצר של ריטה על TORAFF',text:stripHebrewNiqqud(`תודה על ההתעניינות. מצורפת הודעה קולית קצרה של ריטה.${loginLink?`\n\nכניסה לחשבון האישי שלך:\n${loginLink}`:''}\n\nאפשר להשיב בכל שאלה, או להשיב ״הסרה״ כדי שלא לקבל הודעות המשך.`),attachments:[{filename:'rita-toraff.mp3',content:btoa(binary)}]}),signal:AbortSignal.timeout(15_000)});
      const raw=await response.text();if(!response.ok){console.error('[broker-outreach-email-audio]',response.status,raw.slice(0,1000));throw new Error(`שליחת ההקלטה במייל נכשלה (${response.status})`);}
      const body=JSON.parse(raw) as {id?:string};if(!body.id)throw new Error('המייל לא החזיר מזהה הודעה');messageId=body.id;
      await ensureEmailTranscript(admin,brokerId,`הודעה קולית של ריטה\n${loginLink??''}`,messageId);
    }else{
      if(!contact?.whatsapp_phone)throw new Error('לא נשמר מספר וואטסאפ אישי');
      messageId=await officialOutreachSend(admin,j.created_by,{phone_number:contact.whatsapp_phone,audio_url:signed.signedUrl});
      const {error:offerError}=await admin.from('broker_outreach_journeys').update({voice_status:'accepted',voice_message_id:messageId,last_error:null}).eq('broker_id',brokerId);if(offerError)throw offerError;
      await outreachEvent(admin,brokerId,'voice_accepted',{message_id:messageId});
      const {error:statusError}=await admin.rpc('reconcile_broker_voice_statuses');if(statusError)console.error('[broker-outreach-status-reconcile]',statusError.message);
      // Many brokers stop before the call question at the end of the recording, so it follows in text once per run
      // (same flow key as the reactive offer, so a yes then dials directly). After login a yes is not routed to the dialer, so skip.
      if(!j.first_otp_login_at&&!context.hasLoggedIn){
        try{
          const offerId=await sendBrokerCallOffer(admin,{brokerId,owner:j.created_by,phone:contact.whatsapp_phone,outreachId:j.outreach_message_id,gender:context.gender,afterVoice:true});
          await outreachEvent(admin,brokerId,'voice_call_offer_sent',{message_id:offerId,voice_message_id:messageId});
        }catch(offerError){
          const reason=offerError instanceof Error?offerError.message:'שליחת שאלת השיחה נכשלה';
          console.error('[broker-outreach-call-offer]',reason);
          try{await outreachEvent(admin,brokerId,'voice_call_offer_failed',{reason,voice_message_id:messageId});}catch(eventError){console.error('[broker-outreach-call-offer-event]',eventError);}
        }
      }
      if(voiceOnly)return {sent:true,status:'accepted',message_id:messageId};
      let linkMessageId:string;
      try{
        linkMessageId=await orderedRitaSend(admin,{flow:`broker-login-link:${brokerId}:${j.outreach_message_id}`,step:'text',phone:contact.whatsapp_phone,owner:j.created_by,payload:invitationPayload(brokerId,j.outreach_message_id,{phone_number:contact.whatsapp_phone,message:`${BROKER_LOGIN_CTA_LABEL}:\n${whatsAppLoginLink}`,cta_url:whatsAppLoginLink,cta_label:BROKER_LOGIN_CTA_LABEL})},payload=>officialOutreachSend(admin,j.created_by,payload));
      }catch(linkError){
        const reason=linkError instanceof Error?linkError.message:'שליחת קישור הכניסה נכשלה';
        const {error:linkStateError}=await admin.from('broker_outreach_journeys').update({last_error:reason,updated_at:new Date().toISOString()}).eq('broker_id',brokerId);if(linkStateError)console.error('[broker-outreach-link-state]',linkStateError.message);
        await outreachEvent(admin,brokerId,'login_link_failed',{reason,voice_message_id:messageId});
        return {sent:true,status:'link_failed',message_id:messageId,error:reason};
      }
      await outreachEvent(admin,brokerId,'login_link_accepted',{message_id:linkMessageId,voice_message_id:messageId});
    }
    if(emailReply){
      const {error:saveError}=await admin.from('broker_outreach_journeys').update({voice_status:'accepted',voice_message_id:messageId,last_error:null}).eq('broker_id',brokerId);if(saveError)throw saveError;
      await outreachEvent(admin,brokerId,'voice_accepted',{message_id:messageId});
      await outreachEvent(admin,brokerId,'login_link_accepted',{message_id:messageId,voice_message_id:messageId,channel:'email'});
    }
    return {sent:true,status:'accepted',message_id:messageId};
  } catch(error){
    const reason=error instanceof Error?error.message:'יצירת ההודעה הקולית נכשלה';
    const {error:e}=await admin.from('broker_outreach_journeys').update({voice_status:outboundStarted?'needs_review':'pending',last_error:reason,updated_at:new Date().toISOString()}).eq('broker_id',brokerId).is('voice_message_id',null);if(e)console.error('[broker-outreach-state]',e.message);
    await outreachEvent(admin,brokerId,outboundStarted?'voice_needs_review':'voice_retryable',{reason});
    // Keep the consented pair intact: a failed recording remains retryable and never degrades to a link-only send.
    return {sent:false,status:outboundStarted?'needs_review':'pending',error:reason};
  }
}

/** Upgrade old openings without replaying their pitch; the question is a durable waiting state. */
export async function sendBrokerPermissionQuestion(admin: Admin, j: Record<string,any>, phone: string, inboundMessageId: string) {
  const {data:p,error}=await admin.from('profiles').select('gender,email,phone').eq('id',j.broker_id).single();
  if(error)throw error;
  const body=brokerPostInviteText('',p.gender,0);
  const email=j.outreach_channel==='email';
  try {
    const messageId=await orderedRitaSend(admin,{flow:`broker-permission:${j.broker_id}:${j.outreach_message_id}`,step:'text',phone:phone||p.phone||'',owner:j.created_by,payload:{phone_number:phone,message:body}},async payload=>{
      if(!email)return officialOutreachSend(admin,j.created_by,invitationPayload(j.broker_id,j.outreach_message_id,payload));
      const gatewayKey=process.env['LOVABLE_API_KEY'];const resendKey=process.env['RESEND_API_KEY'];
      if(!gatewayKey||!resendKey||!p.email||p.email.endsWith('.invalid'))throw new Error('חיבור המייל אינו זמין');
      const response=await fetch('https://connector-gateway.lovable.dev/resend/emails',{method:'POST',headers:{Authorization:`Bearer ${gatewayKey}`,'X-Connection-Api-Key':resendKey,'Content-Type':'application/json','Idempotency-Key':`broker-permission-${j.broker_id}-${j.outreach_message_id}`},body:JSON.stringify({from:`TORAFF <${process.env['RESEND_FROM_EMAIL']??'join@toraff.co.il'}>`,to:[p.email],subject:'ריטה מTORAFF',text:body}),signal:AbortSignal.timeout(15_000)});
      if(!response.ok)throw new Error(`שליחת שאלת ההרשאה במייל נכשלה (${response.status})`);
      const result=await response.json() as {id?:string};
      if(!result.id)throw new Error('outreach_send_uncertain: המייל לא החזיר מזהה הודעה');
      return result.id;
    });
    if(email)await ensureEmailTranscript(admin,j.broker_id,body,messageId);
    await outreachEvent(admin,j.broker_id,'permission_question_sent',{message_id:messageId,inbound_message_id:inboundMessageId,permission_version:2,body,channel:email?'email':'whatsapp'});
    const {error:saveError}=await admin.from('broker_outreach_journeys').update({voice_status:'pending',last_error:null,updated_at:new Date().toISOString()}).eq('broker_id',j.broker_id).eq('outreach_message_id',j.outreach_message_id);
    if(saveError)throw saveError;
    return messageId;
  } catch(error) {
    const reason=error instanceof Error?error.message:'שליחת שאלת ההרשאה נכשלה';
    await outreachEvent(admin,j.broker_id,'permission_question_failed',{reason,channel:email?'email':'whatsapp'});
    await admin.from('broker_outreach_journeys').update({last_error:reason}).eq('broker_id',j.broker_id);
    throw error;
  }
}

export async function sendBrokerCallOffer(admin: Admin, input: {brokerId:string;owner:string;phone:string;outreachId:string|null;gender:unknown;declined?:boolean;afterVoice?:boolean}) {
  const message=input.declined?brokerAlternativeCallOffer(input.gender):input.afterVoice?brokerVoiceCallFollowup(input.gender):brokerSimulationAck(input.gender,'voice_sent','');
  return orderedRitaSend(admin,{flow:`broker-call-offer:${input.brokerId}:${input.outreachId}`,step:'text',phone:input.phone,owner:input.owner,payload:invitationPayload(input.brokerId,input.outreachId,{phone_number:input.phone,message,...(input.afterVoice||input.declined?{reply_button:{id:`broker-call:${input.brokerId}`,title:BROKER_CALL_BUTTON_TITLE}}:{})})},payload=>officialOutreachSend(admin,input.owner,payload));
}

export async function sendBrokerFollowup(admin: Admin, brokerId: string) {
  const {data:journey,error:journeyError}=await admin.from('broker_outreach_journeys').select('run_started_at').eq('broker_id',brokerId).maybeSingle();
  if(journeyError)throw journeyError;
  const permission=await readBrokerLinkPermission(admin,brokerId,journey?.run_started_at??null);
  if(!permission.allowed)return {handled:true,sent:false,status:'consent_required'};
  const {data,error}=await admin.rpc('claim_import_invitation_followup',{_user:brokerId});
  if(error)throw error;
  const claim=data as unknown as {phone:string;full_name:string|null;gender:string|null;created_by:string;invitation_link_token:string}|null;
  if(!claim)return {handled:false,sent:false};
  const link=shortInvitationLink(publicSiteOrigin(process.env['PUBLIC_SITE_URL']??''),claim.invitation_link_token);
  const text=brokerFollowupText((await brokerAddressName(admin,brokerId,claim.full_name))??'',claim.gender,link,false);
  try{
    const messageId=await officialOutreachSend(admin,claim.created_by,{phone_number:claim.phone,message:text,cta_url:link,cta_label:BROKER_LOGIN_CTA_LABEL});
    await admin.rpc('finish_import_invitation_followup',{_user:brokerId,_message:text,_message_id:messageId,_error:''});
    return {handled:true,sent:true,message_id:messageId};
  }catch(error){
    await admin.rpc('finish_import_invitation_followup',{_user:brokerId,_message:text,_message_id:null as unknown as string,_error:error instanceof Error?error.message:'followup_failed'});
    return {handled:true,sent:false,status:'needs_review'};
  }
}

/**
 * Super Admin invite simulation: sends the same first-login Rita recording to the
 * Super Admin's own saved phone. Touches no broker journey, listing or other tenant.
 */
export async function sendInviteSimulationVoice(admin: Admin, userId: string, opts: {phone?:string;hasLoggedIn?:boolean} = {}) {
  const key=process.env['ELEVENLABS_API_KEY'];const voiceId=IVR_DEFAULT_VOICES[0].voice_id;
  if(!key||!voiceId)throw new Error('נדרש חיבור ElevenLabs וקול ריטה שמור');
  const {data:p,error:pe}=await admin.from('profiles').select('phone').eq('id',userId).single();
  if(pe)throw pe;
  const phone=opts.phone??p.phone;
  if(!phone)throw new Error('לא נשמר מספר טלפון בחשבון');
  const {data:inbound,error:inboundError}=await admin.from('visitor_whatsapp_messages').select('message_id').eq('phone',phone).eq('state','sent').gte('created_at',new Date(Date.now()-86_400_000).toISOString()).limit(1);
  if(inboundError)throw inboundError;
  if(!inbound?.length)throw new Error('יש לשלוח לריטה הודעה בוואטסאפ תחילה כדי לפתוח את חלון התגובה להקלטה');
  const context=await loadBrokerRitaContext(admin,userId);
  const text=stripHebrewNiqqud(brokerVoiceIntro(context.firstName,context.gender,context.draftCount,context.propertyContext,true,opts.hasLoggedIn??false,true));
  const audio=await generateCompleteBrokerAudio(text,key);
  const path=`${userId}/invite-simulation/${crypto.randomUUID()}.mp3`;
  const {error:uploadError}=await admin.storage.from('ivr-audio').upload(path,audio,{contentType:'audio/mpeg'});if(uploadError)throw uploadError;
  const {data:signed,error:signError}=await admin.storage.from('ivr-audio').createSignedUrl(path,3600);if(signError||!signed?.signedUrl)throw signError??new Error('ההקלטה אינה זמינה');
  return officialOutreachSend(admin,userId,{phone_number:phone,audio_url:signed.signedUrl});
}


/** Trusted inbound WhatsApp only; simulation identity remains the admin's own account. */
/** Super Admins have no outreach journey row (FK), so rehearsal audit logging must never abort replies. */
async function simulationEvent(admin: Admin, userId: string, kind: string, detail: Record<string, unknown> = {}) {
  try { await outreachEvent(admin, userId, kind, detail); } catch (error) { console.error('[invite-simulation-event]', kind, error instanceof Error ? error.message : JSON.stringify(error)); }
}

export async function handleInviteSimulationReply(admin: Admin, input: {phone:string;messageId:string;text:string}) {
  // A phone may belong to several accounts; the simulation owner is the Super Admin with the fresh armed run.
  const {data:profiles,error:profileError}=await admin.from('profiles').select('id,full_name,gender').eq('phone',input.phone).limit(10);
  if(profileError)throw profileError;
  const ids=(profiles??[]).map(p=>p.id);if(!ids.length)return {handled:false};
  const {data:roles,error:roleError}=await admin.from('user_roles').select('user_id').in('user_id',ids).eq('role','super_admin');
  if(roleError)throw roleError;const adminIds=(roles??[]).map(r=>r.user_id);if(!adminIds.length)return {handled:false};
  // The opening message always hard-resets the rehearsal: fresh run (new flow keys) and no stale visitor history.
  if(isSimulationOpeningText(input.text)){
    const {data:prev,error:prevError}=await admin.from('invite_simulation_runs').select('user_id').in('user_id',adminIds).order('armed_at',{ascending:false}).limit(1);
    if(prevError)throw prevError;
    const resetUser=prev?.[0]?.user_id??adminIds[0];const now=new Date().toISOString();
    const {error:armError}=await admin.from('invite_simulation_runs').upsert({user_id:resetUser,armed_at:now,logged_in_at:null,voice_status:'armed',voice_message_id:null,last_error:null,updated_at:now});
    if(armError)throw armError;
    const {error:msgError}=await admin.from('visitor_whatsapp_messages').delete().eq('phone',input.phone);if(msgError)throw msgError;
    const {error:sesError}=await admin.from('visitor_whatsapp_sessions').delete().eq('phone',input.phone);if(sesError)throw sesError;
    await simulationEvent(admin,resetUser,'simulation_hard_reset',{inbound_message_id:input.messageId});
  }
  const {data:runs,error:runError}=await admin.from('invite_simulation_runs').select('user_id,armed_at,voice_status,voice_message_id').in('user_id',adminIds).gt('armed_at',new Date(Date.now()-30*60_000).toISOString()).in('voice_status',['armed','sending','accepted']).order('armed_at',{ascending:false}).limit(1);
  if(runError)throw runError;const run=runs?.[0];if(!run)return {handled:false};
  const profile=profiles?.find(p=>p.id===run.user_id);if(!profile)return {handled:false};
  const ack=async(stage:'awaiting_login'|'voice_sent')=>{
    await orderedRitaSend(admin,{flow:`simulation-ack:${input.messageId}`,step:'text',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:brokerSimulationAck(profile.gender,stage,input.text)}},payload=>officialOutreachSend(admin,profile.id,payload));
    return {handled:true};
  };
  const choice=brokerVoiceChoice(input.text);
  if(choice==='stop')return {handled:false};
  if(run.voice_status==='sending'){
    await orderedRitaSend(admin,{flow:`simulation-ack:${input.messageId}`,step:'text',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:'קיבלתי. אני עדיין מכינה את הקישור לאזור האישי שלך, ואשלח אותו כאן כשהוא מוכן.'}},payload=>officialOutreachSend(admin,profile.id,payload));
    return {handled:true};
  }
  const {data:alternative,error:alternativeError}=await admin.from('rita_ordered_whatsapp_sends').select('provider_message_id').eq('flow_key',`simulation-alternative:${profile.id}:${run.armed_at}`).eq('step','text').eq('workspace_owner_id',profile.id).eq('phone',input.phone).eq('status','accepted').maybeSingle();
  if(alternativeError)throw alternativeError;
  const callOffered=run.voice_status==='accepted'||!!alternative?.provider_message_id;
  if(callOffered){
    if(!run.voice_message_id&&!alternative?.provider_message_id)return ack('awaiting_login');
    if(!acceptsInvitedBrokerCall(input.text,true))return ack('voice_sent');
    const context=await loadBrokerRitaContext(admin,profile.id);
    const flow=`simulation-call:${profile.id}:${run.armed_at}`;
    await orderedRitaSend(admin,{flow,step:'dialing',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:brokerDialingText(context.gender)}},payload=>officialOutreachSend(admin,profile.id,payload));
    await orderedRitaSend(admin,{flow,step:'text',phone:input.phone,owner:profile.id,payload:{}},async()=>{
      const {startRitaOutboundCall}=await import('./ritaVoiceOutbound.server');
      const script=shortBrokerDemoCall(context.firstName,context.gender);
      const result=await startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,brokerStage:'onboarded_welcome',simulationRun:run.armed_at,rawInput:{workspace_owner_id:profile.id,phone_number:input.phone,source:'broker_invitation',call_role:'broker_invite',record_call:false,instructions:stripHebrewNiqqud(script.prompt).slice(0,1500)}});
      if(!result.conversation_id)throw new Error('outreach_send_uncertain: missing call id');
      return result.conversation_id;
    });
    return {handled:true};
  }
  const {data:claim,error:claimError}=await admin.rpc('claim_visitor_whatsapp_message',{_phone:input.phone,_name:profile.full_name??'',_text:input.text,_message_id:input.messageId,_introduction:true});
  if(claimError)throw claimError;if(claim!=='claimed')return {handled:true};
  const {data:opened,error:openedError}=await admin.from('rita_ordered_whatsapp_sends').select('flow_key').eq('flow_key',`simulation-opening:${profile.id}:${run.armed_at}`).limit(1);
  if(openedError)throw openedError;
  // A reply that is not the opener means the opening already went out (possibly via fallback), so never repeat it.
  if((opened?.length||!isSimulationOpeningText(input.text))&&run.voice_status==='armed'){
    if(choice==='decline'){
      const reply=brokerLoginLinkDeclined(profile.gender);
      await orderedRitaSend(admin,{flow:`simulation-link-declined:${input.messageId}`,step:'text',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:reply}},payload=>officialOutreachSend(admin,profile.id,payload));
      await admin.from('visitor_whatsapp_messages').update({reply,state:'sent'}).eq('message_id',input.messageId).eq('phone',input.phone);
      return {handled:true};
    }
    if(choice!=='accept')return ack('awaiting_login');
    // Explicit link acceptance gets instant text, then audio with the call question, then the link.
    const now=new Date().toISOString();
    const {data:claimRun,error:claimRunError}=await admin.from('invite_simulation_runs').update({voice_status:'sending',updated_at:now}).eq('user_id',profile.id).eq('armed_at',run.armed_at).eq('voice_status','armed').select('user_id').maybeSingle();
    if(claimRunError)throw claimRunError;
    if(!claimRun)return ack('awaiting_login');
    await orderedRitaSend(admin,{flow:`simulation-ack:${input.messageId}`,step:'text',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:brokerLoginLinkPendingAck(profile.gender)}},payload=>officialOutreachSend(admin,profile.id,payload));
    const {error:ackSave}=await admin.from('visitor_whatsapp_messages').update({reply:brokerLoginLinkPendingAck(profile.gender),state:'sent'}).eq('message_id',input.messageId).eq('phone',input.phone);
    if(ackSave)throw ackSave;
    let acceptedVoiceId:string|null=null;
    try{
      const voiceId=await sendInviteSimulationVoice(admin,profile.id,{phone:input.phone,hasLoggedIn:false});
      const {error:saveVoice}=await admin.from('invite_simulation_runs').update({voice_status:'accepted',voice_message_id:voiceId,last_error:null,updated_at:new Date().toISOString()}).eq('user_id',profile.id).eq('armed_at',run.armed_at);
      if(saveVoice)throw saveVoice;
      acceptedVoiceId=voiceId;
      const loginLink='https://toraff.co.il/auth?simulate=invite';
      const linkMessageId=await orderedRitaSend(admin,{flow:`simulation-login-link:${profile.id}:${run.armed_at}`,step:'text',phone:input.phone,owner:profile.id,payload:{phone_number:input.phone,message:`${BROKER_LOGIN_CTA_LABEL}:\n${loginLink}`,cta_url:loginLink,cta_label:BROKER_LOGIN_CTA_LABEL}},payload=>officialOutreachSend(admin,profile.id,payload));
      await simulationEvent(admin,profile.id,'simulation_voice_sent',{message_id:voiceId,login_link_message_id:linkMessageId,inbound_message_id:input.messageId});
    }catch(error){
      const reason=error instanceof Error?error.message:String(error);
      console.error('[invite-simulation-voice] failed',reason);
      await admin.from('invite_simulation_runs').update({voice_status:acceptedVoiceId||reason.startsWith('outreach_send_uncertain:')?'needs_review':'armed',last_error:reason.slice(0,500),updated_at:new Date().toISOString()}).eq('user_id',profile.id).eq('armed_at',run.armed_at);
      await simulationEvent(admin,profile.id,'simulation_voice_failed',{reason,inbound_message_id:input.messageId});
    }
    return {handled:true};
  }
  if(opened?.length){
    await ack('awaiting_login');
    const {error:ackSave}=await admin.from('visitor_whatsapp_messages').update({reply:brokerSimulationAck(profile.gender,'awaiting_login',input.text),state:'sent'}).eq('message_id',input.messageId).eq('phone',input.phone);
    if(ackSave)throw ackSave;return {handled:true};
  }
  const context=await loadBrokerRitaContext(admin,profile.id);
  const reply=brokerPostInviteText(context.firstName,context.gender,context.draftCount,true,true);
  const mode=await readRitaPlatformMode({rpc:()=>admin.rpc('get_public_platform_settings')});
  const {textId:id}=await sendRitaOpening(admin,{flow:`simulation-opening:${profile.id}:${run.armed_at}`,phone:input.phone,owner:profile.id,mode,text:reply,routing:{visitor_reply_message_id:input.messageId}},payload=>officialOutreachSend(admin,profile.id,payload));
  const {error:saveError}=await admin.from('visitor_whatsapp_messages').update({reply,state:'sent'}).eq('message_id',input.messageId).eq('phone',input.phone);
  if(saveError)throw saveError;
  await simulationEvent(admin,profile.id,'simulation_reply_accepted',{message_id:id,inbound_message_id:input.messageId});
  return {handled:true};
}

/** Invoked only after verified signed call completion; identity/destination come from stored context. */
export async function sendBrokerPostCall(admin: Admin, context: {id?:string;created_at?:string;workspace_owner_id:string|null;lead_phone:string|null;conversation_id:string|null;dynamic_variables:Json;source_context?:Json;transcript_summary?:string|null}) {
  if(!context.workspace_owner_id||!context.conversation_id||!context.lead_phone)return false;
  const phone=context.lead_phone.replace(/\D/g,'');
  const source=context.source_context&&typeof context.source_context==='object'&&!Array.isArray(context.source_context)?context.source_context:null;
  const {data:journey,error}=await admin.from('broker_outreach_journeys').select('created_by,call_provider_id,call_status,enabled,opted_out_at,run_started_at,outreach_message_id').eq('broker_id',context.workspace_owner_id).maybeSingle();
  if(error)throw error;
  if(journey && !isCurrentBrokerRun(journey.run_started_at,context.created_at))return false;
  const matched=journey?.call_provider_id===context.conversation_id||(!journey?.call_provider_id&&journey?.call_status==='scheduling'&&source?.['requested_by']==='trusted_service');
  let owner=matched&&journey?.enabled&&!journey.opted_out_at?journey.created_by:null;
  if(!owner){
    const run=source?.['simulation_run'];
    const {data:role,error:roleError}=await admin.from('user_roles').select('user_id').eq('user_id',context.workspace_owner_id).eq('role','super_admin').maybeSingle();
    if(roleError)throw roleError;if(!role){console.warn('[broker-post-call] no eligible journey or rehearsal owner');return false;}
    // With missing practice metadata, require the exact persisted provider call ID instead of guessing a run.
    let query=admin.from('rita_ordered_whatsapp_sends').select('workspace_owner_id').eq('workspace_owner_id',context.workspace_owner_id).eq('phone',phone).eq('step','text');
    query=typeof run==='string'?query.eq('flow_key',`simulation-call:${context.workspace_owner_id}:${run}`).in('status',['sending','accepted']):query.like('flow_key',`simulation-call:${context.workspace_owner_id}:%`).eq('provider_message_id',context.conversation_id).eq('status','accepted');
    const {data:call,error:callError}=await query.maybeSingle();
    if(callError)throw callError;owner=call?.workspace_owner_id??null;
  }
  if(!owner)return false;
  const {data:profile,error:profileError}=await admin.from('profiles').select('gender').eq('id',context.workspace_owner_id).single();
  if(profileError)throw profileError;
  const messages=brokerPostCallMessages(profile.gender);
  const {data:onboarding,error:onboardingError}=await admin.from('admin_broker_onboarding').select('first_login_at,invitation_link_token').eq('user_id',context.workspace_owner_id).maybeSingle();
  if(onboardingError)throw onboardingError;
  const loginLink=onboarding?.invitation_link_token?shortInvitationLink(publicSiteOrigin(),onboarding.invitation_link_token):`${publicSiteOrigin()}/auth`;
  const {data:signedIn}=await admin.from('broker_outreach_journeys').select('first_otp_login_at').eq('broker_id',context.workspace_owner_id).maybeSingle();
  const loggedIn=!!onboarding?.first_login_at||!!signedIn?.first_otp_login_at;
  messages[0]=brokerPostCallSummary(profile.gender,context.transcript_summary??'',loginLink,loggedIn);
  for(const [index,step] of (['thanks','menu'] as const).entries()){
    await orderedRitaSend(admin,{flow:`post-call:${context.conversation_id}`,step,phone,owner,payload:matched?invitationPayload(context.workspace_owner_id,journey?.outreach_message_id,{phone_number:phone,message:messages[index]}):{phone_number:phone,message:messages[index]}},payload=>officialOutreachSend(admin,owner,payload));
  }
  if(context.id){const {error:jobError}=await admin.from('broker_outreach_recovery_jobs').update({status:'accepted',last_error:null,updated_at:new Date().toISOString()}).eq('job_key',`post-call:${context.id}`);if(jobError)throw jobError;}
  return true;
}

/** The demo link goes out as his own short link, so we can see whether he opened it and what he looked at. */
async function personalDemoLinks(admin: Admin, brokerId: string, text: string) {
  if(!new RegExp(RITA_DEMO_URL_RE.source).test(text))return text;
  const {data:code,error}=await admin.rpc('demo_link_code' as never,{_user:brokerId} as never);
  return text.replace(RITA_DEMO_URL_RE,!error&&typeof code==='string'?`https://toraff.co.il/d/${code}`:'https://toraff.co.il/d');
}

/** The resume button when nothing in the fixed sequence is due: Rita writes the next message herself, from the conversation so far. */
export async function sendBrokerConversationFollowup(admin: Admin, j: Record<string,any> & { broker_id: string; created_by: string; outreach_message_id: string | null }, phone: string) {
  const {data:session,error:sessionError}=await admin.from('rita_live_sessions').select('id').eq('user_id',j.broker_id).eq('phone',phone).eq('channel','whatsapp').maybeSingle();
  if(sessionError)throw sessionError;
  if(!session)return null; // No live chat yet: the caller keeps waiting for the broker's permission.
  const {data:rows,error}=await admin.from('rita_live_messages').select('id,role,content,created_at').eq('session_id',session.id).order('created_at',{ascending:false}).limit(30);
  if(error)throw error;
  const transcript=(rows??[]).filter(m=>m.role==='user'||m.role==='assistant'||m.role==='admin').reverse();
  const lastUser=[...transcript].reverse().find(m=>m.role==='user');
  // Free text on the official line only inside 24 hours from the broker's last message.
  if(!lastUser||Date.parse(lastUser.created_at)<Date.now()-24*3600_000)throw new Error('עברו 24 שעות מההודעה האחרונה של המתווך; אפשר לפנות שוב רק בתבנית מאושרת');
  const {data:blocked}=await admin.rpc('contact_send_blocked' as never,{_phone:phone,_user:j.broker_id,_allow_reply:true} as never);
  if(blocked===true)throw new Error('המתווך ביקש הסרה מרשימת התפוצה; לא נשלחה הודעה');
  const aiKey=process.env['LOVABLE_API_KEY'];if(!aiKey)throw new Error('מנוע הנוסח של ריטה אינו זמין');
  const context=await loadBrokerRitaContext(admin,j.broker_id);
  const next=await generateBrokerFollowup(context,transcript,aiKey);
  const message=await personalDemoLinks(admin,j.broker_id,stripHebrewNiqqud(next.text));
  const buttons=/https?:/.test(message)?[]:next.buttons;
  const last=transcript.at(-1);
  // One follow-up per point in the conversation: a second click before anything new happens sends nothing again.
  const messageId=await orderedRitaSend(admin,{flow:`broker-continue:${j.broker_id}:${last?.id??'start'}`,step:'text',phone,owner:j.created_by,payload:invitationPayload(j.broker_id,j.outreach_message_id,{phone_number:phone,message,...(buttons.length?{choices:buttons}:{})})},payload=>officialOutreachSend(admin,j.created_by,payload));
  await outreachEvent(admin,j.broker_id,'conversation_followup_sent',{message_id:messageId});
  return messageId;
}

/** Right after the first OTP login: one warm WhatsApp from Rita (once per broker). */
export async function sendBrokerLoginWelcome(admin: Admin, brokerId: string) {
  const [{data:profile},{data:contact},{data:j}]=await Promise.all([
    admin.from('profiles').select('full_name,gender').eq('id',brokerId).maybeSingle(),
    admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',brokerId).not('whatsapp_phone','is',null).limit(1).maybeSingle(),
    admin.from('broker_outreach_journeys').select('created_by,outreach_message_id').eq('broker_id',brokerId).maybeSingle(),
  ]);
  const phone=contact?.whatsapp_phone;if(!phone)return null;
  const {data:blocked}=await admin.rpc('contact_send_blocked' as never,{_phone:phone,_user:brokerId,_allow_reply:true} as never);
  if(blocked===true)return null;
  const owner=j?.created_by??brokerId;
  const message=brokerLoginWelcome(await brokerAddressName(admin,brokerId,profile?.full_name),profile?.gender);
  const messageId=await orderedRitaSend(admin,{flow:`broker-login-welcome:${brokerId}`,step:'text',phone,owner,payload:invitationPayload(brokerId,j?.outreach_message_id??null,{phone_number:phone,message})},payload=>officialOutreachSend(admin,owner,payload));
  await outreachEvent(admin,brokerId,'login_welcome_sent',{message_id:messageId});
  return messageId;
}

/** A question in the middle of the invitation: Rita answers it first (never a bare "do you want the link?"), then asks about the link. */
export async function sendBrokerQuestionAnswer(admin: Admin, j: Record<string,any> & { broker_id: string; created_by: string; outreach_message_id: string | null }, phone: string, messageId: string, text: string, withLinkQuestion = true) {
  const aiKey=process.env['LOVABLE_API_KEY'];if(!aiKey)return null;
  const {data:session}=await admin.from('rita_live_sessions').select('id').eq('user_id',j.broker_id).eq('phone',phone).eq('channel','whatsapp').maybeSingle();
  // Several messages in a row get one answer: the reply to an earlier one is dropped once a newer one arrived.
  const {data:own}=session?await admin.from('rita_live_messages').select('created_at').eq('session_id',session.id).eq('external_id',messageId).maybeSingle():{data:null};
  const superseded=async()=>{
    if(!session||!own?.created_at)return false;
    const {count}=await admin.from('rita_live_messages').select('id',{count:'exact',head:true}).eq('session_id',session.id).eq('role','user').gt('created_at',own.created_at);
    return (count??0)>0;
  };
  await new Promise(r=>setTimeout(r,4000));
  if(await superseded())return 'superseded';
  const {data:rows}=session?await admin.from('rita_live_messages').select('role,content').eq('session_id',session.id).order('created_at',{ascending:false}).limit(30):{data:[]};
  const transcript=(rows??[]).filter(m=>m.role==='user'||m.role==='assistant').reverse();
  if(!transcript.some(m=>m.role==='user'&&m.content===text))transcript.push({role:'user',content:text});
  const [context,{data:profile}]=await Promise.all([loadBrokerRitaContext(admin,j.broker_id),admin.from('profiles').select('gender').eq('id',j.broker_id).maybeSingle()]);
  const reply=await generateBrokerAnswer(context,transcript,aiKey);
  if(await superseded())return 'superseded';
  let answer=stripHebrewNiqqud(reply.text);
  answer=await personalDemoLinks(admin,j.broker_id,answer);
  // The link question closes the answer only when it is not already there, the broker has not said no, and he is not busy right now.
  const asksAlready=/קישור|להתחבר|התחברות/.test(answer.split('\n').slice(-2).join(' '));
  // Official WhatsApp: the next step is a one-tap button, not a question waiting for a typed yes. The login link is the
  // first button (the same words the invitation's button sends, so the existing consent path handles the tap).
  const hasLink=/https?:/.test(answer);
  const linkButton=withLinkQuestion&&!asksAlready&&!reply.defer&&!hasLink;
  const buttons=hasLink?[]:[...new Set([...(linkButton?[BROKER_LINK_BUTTON_TITLE]:[]),...reply.buttons])].slice(0,3);
  const message=answer;
  const sent=await orderedRitaSend(admin,{flow:`broker-question:${j.broker_id}:${messageId}`,step:'text',phone,owner:j.created_by,payload:invitationPayload(j.broker_id,j.outreach_message_id,{phone_number:phone,message,...(buttons.length?{choices:buttons}:{})})},payload=>officialOutreachSend(admin,j.created_by,payload));
  // He agreed on a time: Rita comes back then and picks up from this point (one pending callback per person).
  if(sent&&reply.callbackAt&&reply.callbackText){
    const {error:cancelError}=await admin.from('rita_callbacks' as never).update({status:'cancelled',error:'replaced by a newer agreed time'} as never).eq('user_id',j.broker_id).eq('status','pending');
    if(cancelError)console.error('[rita-callback] replace failed',cancelError.message);
    const {error:cbError}=await admin.from('rita_callbacks' as never).insert({user_id:j.broker_id,phone,due_at:reply.callbackAt,message:stripHebrewNiqqud(reply.callbackText),source_message_id:messageId} as never);
    if(cbError)console.error('[rita-callback] schedule failed',cbError.message);
    else await outreachEvent(admin,j.broker_id,'rita_callback_scheduled',{due_at:reply.callbackAt,inbound_message_id:messageId});
  }
  return sent;
}

/** Reply to a "no" or a removal word: one message per kind per broker, on the official line, inside the window the broker just opened. */
export async function sendBrokerDeclineReply(admin: Admin, brokerId: string, phone: string, removal: boolean) {
  const [{data:profile,error},{data:j,error:je}]=await Promise.all([
    admin.from('profiles').select('full_name,gender').eq('id',brokerId).maybeSingle(),
    admin.from('broker_outreach_journeys').select('created_by,outreach_message_id').eq('broker_id',brokerId).maybeSingle(),
  ]);
  if(error)throw error;if(je)throw je;
  const owner=j?.created_by??brokerId;
  const message=removal?brokerRemovalConfirmation(profile?.gender):brokerDeclineFarewell(await brokerAddressName(admin,brokerId,profile?.full_name),profile?.gender);
  const messageId=await orderedRitaSend(admin,{flow:`broker-decline:${brokerId}:${removal?'removed':'farewell'}`,step:'text',phone,owner,payload:invitationPayload(brokerId,j?.outreach_message_id??null,{phone_number:phone,message})},payload=>officialOutreachSend(admin,owner,payload));
  await outreachEvent(admin,brokerId,removal?'removal_confirmed':'decline_farewell_sent',{message_id:messageId});
  return messageId;
}

/** Per-message idempotent text reply for a signed-in broker's unrecognized WhatsApp message. */
export async function sendSignedInBrokerAck(admin: Admin, input: {brokerId:string;owner:string;phone:string;messageId:string;kind?:'unknown'|'voice_pending'|'link_pending'|'link_declined'|'link_question'|'auto_reply';outreachId?:string;retryKey?:string}) {
  // Link acceptance must not wait for inventory, brain reads or audio generation.
  const {data:profile,error}=await admin.from('profiles').select('gender,full_name').eq('id',input.brokerId).single();
  if(error)throw error;
  const message=input.kind==='auto_reply'
    ? brokerAutoReplyNudge(await brokerAddressName(admin,input.brokerId,profile?.full_name),profile?.gender)
    : input.kind==='voice_pending'||input.kind==='link_pending'
    ? brokerLoginLinkPendingAck(profile?.gender)
    : input.kind==='link_declined'
      ? brokerLoginLinkDeclined(profile?.gender)
      : input.kind==='link_question'
        ? brokerSimulationAck(profile?.gender,'awaiting_login','')
        : brokerSignedInAck(profile?.gender);
  const messageId=await orderedRitaSend(admin,{flow:`broker-ack:${input.retryKey??input.messageId}`,step:'text',phone:input.phone,owner:input.owner,payload:invitationPayload(input.brokerId,input.outreachId,{phone_number:input.phone,message})},payload=>officialOutreachSend(admin,input.owner,payload));
  await outreachEvent(admin,input.brokerId,input.kind==='auto_reply'?'auto_reply_nudge_sent':'signed_in_ack_sent',{inbound_message_id:input.messageId,message_id:messageId});
  return messageId;
}

/** "Maybe another time" to the invitation: one warm answer with a button back in, once per invitation run. */
export async function sendBrokerMaybeLater(admin: Admin, j: Record<string, any> & { broker_id: string; created_by: string; outreach_message_id: string | null }, phone: string, inboundMessageId: string) {
  const context = await loadBrokerRitaContext(admin, j.broker_id);
  const message = brokerMaybeLaterText(context.firstName, context.gender, context.draftCount);
  const messageId = await orderedRitaSend(admin, { flow: `broker-maybe-later:${j.broker_id}:${j.outreach_message_id}`, step: 'text', phone, owner: j.created_by,
    payload: invitationPayload(j.broker_id, j.outreach_message_id, { phone_number: phone, message, reply_button: { id: `broker-link:${j.broker_id}`, title: BROKER_MAYBE_LATER_BUTTON }, visitor_reply_message_id: inboundMessageId }),
  }, payload => officialOutreachSend(admin, j.created_by, payload));
  await outreachEvent(admin, j.broker_id, 'maybe_later_reply_sent', { message_id: messageId, inbound_message_id: inboundMessageId });
  return messageId;
}
