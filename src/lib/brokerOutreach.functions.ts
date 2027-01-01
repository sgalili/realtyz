import { isMaybeLaterReply } from '../../supabase/functions/_shared/brokerOutreachReply';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { outreachReply, isBrokerAutoReply, autoReplyPersonName } from './brokerOutreachPolicy';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';
import { readRitaPlatformMode } from '../../supabase/functions/_shared/ritaBrokerMessaging';
import { brokerVoiceChoice } from './brokerVoiceChoice';
import { scopeBrokerRun } from './brokerJourneyRun';
import { canRestoreAcceptedBrokerInvitation } from '../../supabase/functions/_shared/brokerInvitationJourney';
import { isDeclineText, isFullRemovalRequestText, isRemovalRequestText } from '../../supabase/functions/_shared/waOptOut';

const brokerInput=z.object({brokerId:z.string().uuid()});
export const configureBrokerOutreach=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({brokerId:z.string().uuid(),enabled:z.boolean(),messageConsent:z.boolean(),callConsent:z.boolean(),note:z.string().max(500)}).parse(input)).handler(async({data,context})=>{
  const {error}=await context.supabase.rpc('configure_broker_outreach',{_broker:data.brokerId,_enabled:data.enabled,_message_consent:data.messageConsent,_call_consent:data.callConsent,_note:data.note});
  if(error)throw new Error('שמירת המסלול נכשלה; נדרש מתווך מיובא ותיעוד הסכמה');
  if(!data.enabled||!data.callConsent){
    const {data:j,error:je}=await context.supabase.from('broker_outreach_journeys').select('call_provider_id,call_due_at,call_status').eq('broker_id',data.brokerId).single();if(je)throw je;
    if(j.call_due_at&&Date.parse(j.call_due_at)>Date.now()&&['pending','ready_to_schedule','scheduling'].includes(j.call_status)){
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      const {cancelBrokerDemo}=await import('./brokerOutreach.server');
      return cancelBrokerDemo(supabaseAdmin,data.brokerId);
    }
  }
  return {cancelled:false,pending:false};
});
export const getBrokerOutreach=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>brokerInput.parse(input)).handler(async({data,context})=>{
  const {data:role,error:roleError}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});
  if(roleError||!role)throw new Error('גישה למנהל בלבד');
  const [{data:journey,error:je},{data:events,error:ee},{data:profile,error:pe},{data:property,error:le}]=await Promise.all([
    context.supabase.from('broker_outreach_journeys').select('*').eq('broker_id',data.brokerId).maybeSingle(),
    context.supabase.from('broker_outreach_events').select('id,kind,detail,created_at').eq('broker_id',data.brokerId).order('created_at',{ascending:false}).limit(25),
    context.supabase.from('profiles').select('id,full_name,phone,gender').eq('id',data.brokerId).single(),
    context.supabase.from('listings').select('id,address,city,source_url').eq('workspace_owner_id',data.brokerId).eq('source','yad2').not('address','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle(),
  ]);
  if(je||ee||pe||le)throw new Error('טעינת מסלול הפנייה נכשלה');
  return {journey,events:events??[],profile,property};
});

export const cancelBrokerOutreachCall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>brokerInput.parse(input)).handler(async({data,context})=>{
  const {data:role,error}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});
  const {data:demo,error:de}=await context.supabase.from('demo_view_accounts').select('user_id').eq('user_id',context.userId).maybeSingle();
  if(error||de||!role||demo)throw new Error('פעולה למנהל בלבד, ללא מצב הדגמה');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {cancelBrokerDemo}=await import('./brokerOutreach.server');
  return cancelBrokerDemo(supabaseAdmin,data.brokerId);
});

export const resumeBrokerOutreach=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>brokerInput.parse(input)).handler(async({data,context})=>{
  const admin=await requireSuperAdmin(context.userId,context.supabase);
  const {data:demo,error:demoError}=await context.supabase.from('demo_view_accounts').select('user_id').eq('user_id',context.userId).maybeSingle();
  if(demoError||demo)throw new Error('פעולה למנהל בלבד, ללא מצב הדגמה');
  let {data:j,error:journeyError}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',data.brokerId).maybeSingle();
  if(journeyError)throw journeyError;
  if(j?.enabled&&!j.opted_out_at&&!j.outreach_message_id){
    const {data:contact,error:contactError}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',data.brokerId).eq('workspace_owner_id',data.brokerId).single();
    if(contactError||!contact?.whatsapp_phone)throw new Error('לא נשמר מספר וואטסאפ אישי');
    const {data:session,error:sessionError}=await admin.from('rita_live_sessions').select('id').eq('user_id',data.brokerId).eq('phone',contact.whatsapp_phone).eq('channel','whatsapp').maybeSingle();
    if(sessionError)throw sessionError;
    if(!session)throw new Error('לא נמצאה תשובת וואטסאפ שמורה');
    const {data:messages,error:messagesError}=await scopeBrokerRun(admin.from('rita_live_messages').select('content,external_id').eq('session_id',session.id).eq('role','user'),j.run_started_at).order('created_at',{ascending:false}).limit(50);
    if(messagesError)throw messagesError;
    const positive=messages?.find(message=>outreachReply(message.content)==='positive'&&!!message.external_id);
    if(!positive?.external_id)throw new Error('נדרשת תשובה חיובית אמיתית לפני המשך ההזמנה');
    const {error:prepareError}=await admin.rpc('prepare_invited_broker_reply',{_phone:contact.whatsapp_phone,_message:positive.external_id});
    if(prepareError)throw prepareError;
    const fresh=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',data.brokerId).maybeSingle();
    if(fresh.error)throw fresh.error;
    j=fresh.data;
    if(j?.outreach_message_id){
      const {error:replyError}=await admin.rpc('record_broker_outreach_reply',{_broker:data.brokerId,_message:positive.external_id,_kind:'positive',_text:positive.content,_reply_to:j.outreach_message_id});
      if(replyError)throw replyError;
      const {sendBrokerPermissionQuestion}=await import('./brokerOutreach.server');
      await sendBrokerPermissionQuestion(admin,j,contact.whatsapp_phone,positive.external_id);
      return {resumed:false,status:'consent_required' as const};
    }
  }
  if(!j?.enabled||j.outreach_channel!=='whatsapp'||!j.outreach_message_id||j.opted_out_at)throw new Error('מסלול ההזמנה אינו זמין להמשך');
  if(j.first_otp_login_at)return {resumed:false,status:'completed' as const};
  if(['sending','needs_review'].includes(j.voice_status)||/outreach_send_uncertain/.test(String(j.last_error??'')))throw new Error('שליחה קודמת עדיין בבדיקה; לא נשלחו הודעות כפולות');
  const {data:contact,error:contactError}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',data.brokerId).eq('workspace_owner_id',data.brokerId).single();
  if(contactError||!contact?.whatsapp_phone)throw new Error('לא נשמר מספר הוואטסאפ האישי של המתווך');
  const {data:existingLink,error:linkError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id').eq('broker_id',data.brokerId).eq('kind','login_link_accepted'),j.run_started_at).limit(1).maybeSingle();
  if(linkError)throw linkError;
  const voiceOnly=!!existingLink;
  if(existingLink&&['accepted','sent','delivered','read'].includes(j.voice_status))return {resumed:false,status:'completed' as const};
  const {data:opening,error:openingError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('detail').eq('broker_id',data.brokerId).in('kind',['initial_reply_accepted','permission_question_sent']),j.run_started_at).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(openingError)throw openingError;
  const openingDetail=opening?.detail as Record<string,unknown>|null;
  let messageId=typeof openingDetail?.['inbound_message_id']==='string'?openingDetail['inbound_message_id']:'';
  if(!opening){
    const {data:positive,error:positiveError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('event_key,detail').eq('broker_id',data.brokerId).eq('kind','positive_reply'),j.run_started_at).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(positiveError)throw positiveError;
    const key=String(positive?.event_key??'');
    messageId=key.startsWith('whatsapp:')?key.slice('whatsapp:'.length):'';
    if(!messageId)throw new Error('לא נמצאה תשובה חיובית שמורה; נדרשת בדיקה לפני המשך');
    const detail=positive?.detail as Record<string,unknown>|null;
    const {sendBrokerVoice}=await import('./brokerOutreach.server');
    await sendBrokerVoice(admin,data.brokerId,{phone:contact.whatsapp_phone,messageId,text:typeof detail?.['text']==='string'?detail['text']:'כן',resume:true});
  }
  const {readBrokerLinkPermission}=await import('./brokerLinkPermission.server');
  const permission=await readBrokerLinkPermission(admin,j.broker_id,j.run_started_at);
  if(!permission.allowed){
    if(permission.decision?.kind==='login_link_declined')return {resumed:false,status:'declined' as const};
    if(permission.questionDetail['permission_version']!==2){
      const {sendBrokerPermissionQuestion}=await import('./brokerOutreach.server');
      await sendBrokerPermissionQuestion(admin,j,contact.whatsapp_phone,messageId);
      return {resumed:false,status:'consent_required' as const};
    }
    // The question already went out and nothing fixed is due: Rita moves the conversation forward herself.
    if(j.outreach_channel==='whatsapp'){
      const {sendBrokerConversationFollowup}=await import('./brokerOutreach.server');
      const sent=await sendBrokerConversationFollowup(admin,j,contact.whatsapp_phone);
      if(sent)return {resumed:true,status:'followup_sent' as const};
    }
    return {resumed:false,status:'consent_required' as const};
  }
  messageId=String((permission.decision?.detail as Record<string,unknown>)['inbound_message_id']);
  const {continueBrokerLoginSequence}=await import('./brokerOutreach.server');
  const result=await continueBrokerLoginSequence(admin,j,{phone:contact.whatsapp_phone,messageId:messageId||`resume:${j.outreach_message_id}`,resumed:true,voiceOnly});
  return {resumed:true,...result};
});

export const completeBrokerOutreachLogin=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {data:journey,error}=await supabaseAdmin.rpc('activate_broker_outreach_login',{_broker:context.userId});
  if(error)throw new Error('רישום הכניסה למסלול הפנייה נכשל');
  if(!journey){
    const {data:pending,error:pe}=await supabaseAdmin.from('broker_outreach_journeys').select('call_status,call_due_at,first_otp_login_at,voice_status').eq('broker_id',context.userId).maybeSingle();
    if(pe)throw pe;
    if(pending?.call_status==='ready_to_schedule'&&pending.call_due_at&&Date.parse(pending.call_due_at)>Date.now()){
      const {scheduleBrokerDemo}=await import('./brokerOutreach.server');await scheduleBrokerDemo(supabaseAdmin,context.userId);
    }
    if(pending?.first_otp_login_at){const {sendBrokerVoice}=await import('./brokerOutreach.server');await sendBrokerVoice(supabaseAdmin,context.userId);}
    return {activated:false};
  }
  const {scheduleBrokerDemo,sendBrokerVoice,officialOutreachSend,outreachEvent}=await import('./brokerOutreach.server');
  let voice=await sendBrokerVoice(supabaseAdmin,context.userId);
  // One bounded retry so a transient provider failure does not skip Rita's first-login recording.
  if(voice.status==='pending')voice=await sendBrokerVoice(supabaseAdmin,context.userId);
  // Rita greets the broker on the other side right away; a failure never blocks the login.
  try{const {sendBrokerLoginWelcome}=await import('./brokerOutreach.server');await sendBrokerLoginWelcome(supabaseAdmin,context.userId);}
  catch(e){console.error('[broker-login] welcome failed',e instanceof Error?e.message:e);}
  try{const {queueBrokerDay2Value}=await import('./brokerOutreach.server');await queueBrokerDay2Value(supabaseAdmin,context.userId);}
  catch(e){console.error('[broker-login] day2 queue failed',e instanceof Error?e.message:e);}
  await scheduleBrokerDemo(supabaseAdmin,context.userId);
  const {data:roles,error:re}=await supabaseAdmin.from('user_roles').select('user_id').eq('role','super_admin');
  if(re)throw re;
  const {data:profile}=await supabaseAdmin.from('profiles').select('full_name').eq('id',context.userId).single();
  for(const admin of roles??[]) {
    try {
      const {data:p,error:pe}=await supabaseAdmin.from('profiles').select('phone').eq('id',admin.user_id).single();if(pe)throw pe;
      const messageId=await officialOutreachSend(supabaseAdmin,admin.user_id,{phone_number:p.phone,message:`${profile?.full_name??'מתווך'} נכנס לחשבון בפעם הראשונה. לניהול שיחת ההדגמה: https://toraff.co.il/super-admin/broker/${context.userId}`});
      await outreachEvent(supabaseAdmin,context.userId,'admin_whatsapp_accepted',{recipient:admin.user_id,message_id:messageId});
    }catch(e){await outreachEvent(supabaseAdmin,context.userId,'admin_whatsapp_failed',{recipient:admin.user_id,reason:e instanceof Error?e.message:'שליחת ההתראה נכשלה'});}
  }
  return {activated:true,voice};
});

export async function handleBrokerFollowupRequest(request: Request): Promise<Response> {
  try {
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const secret=request.headers.get('x-cron-secret')??'';
    if(secret){
      const {data:allowed,error}=await supabaseAdmin.rpc('verify_internal_secret',{_secret:secret});
      if(error||!allowed)return Response.json({error:'Unauthorized'},{status:401});
    }else{
      const {requireServiceBearer}=await import('./ritaVoiceSecurity.server');requireServiceBearer(request);
    }
    const input=z.object({user_id:z.string().uuid()}).strict().parse(await request.json());
    const {sendBrokerFollowup}=await import('./brokerOutreach.server');
    return Response.json(await sendBrokerFollowup(supabaseAdmin,input.user_id));
  }catch(error){
    const status=error instanceof z.ZodError||error instanceof SyntaxError?400:error instanceof Error&&error.message==='Unauthorized'?401:500;
    return Response.json({error:status===400?'Invalid request':status===401?'Unauthorized':'Follow-up failed'},{status});
  }
}

/** The scheduler's tick: Rita writes the next step in each quiet conversation (3 hours of silence, inside the 24 hour window). */
export async function handleBrokerContinueTick(request: Request): Promise<Response> {
  try {
    const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
    const {requireServiceBearer}=await import('./ritaVoiceSecurity.server');requireServiceBearer(request);
    const {data:due,error}=await admin.rpc('broker_conversation_followup_candidates' as never,{_limit:8} as never);
    if(error)throw error;
    const {sendBrokerConversationFollowup}=await import('./brokerOutreach.server');
    let sent=0;const failed:string[]=[];
    for(const row of (due??[]) as {broker_id:string;phone:string;last_user_text:string|null}[]){
      // Only a person who really wrote to Rita; an automatic greeting is not a conversation to continue.
      if(!row.last_user_text||isBrokerAutoReply(row.last_user_text))continue;
      try{
        const {data:j}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',row.broker_id).maybeSingle();
        if(!j)continue;
        if(await sendBrokerConversationFollowup(admin,{...j,created_by:j.created_by??row.broker_id},row.phone))sent++;
      }catch(e){failed.push(`${row.broker_id.slice(0,8)}: ${e instanceof Error?e.message.slice(0,120):'failed'}`);}
    }
    if(failed.length)console.error('[broker-continue]',failed.join(' | '));
    return Response.json({sent,failed:failed.length});
  }catch(error){
    const unauthorized=error instanceof Error&&error.message==='Unauthorized';
    return Response.json({error:unauthorized?'Unauthorized':'Continue failed'},{status:unauthorized?401:500});
  }
}

/** Only called by a verified provider handoff; no browser-callable RPC. */
export const handleBrokerOutreachReply=createServerOnlyFn(async(input:{phone:string;messageId:string;replyTo:string|null;text:string})=>{
  // An automatic greeting often carries the broker's real name: keep it on his profile before Rita answers it.
  if(isBrokerAutoReply(input.text)){
    const realName=autoReplyPersonName(input.text);
    if(realName){
      try{
        const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
        const {data:contacts}=await admin.from('broker_whatsapp_contacts').select('broker_id,workspace_owner_id').eq('whatsapp_phone',input.phone);
        const contact=contacts?.length===1?contacts[0]:null;
        if(contact&&contact.broker_id===contact.workspace_owner_id){
          const {data:prof}=await admin.from('profiles').select('full_name,locked_broker_name').eq('id',contact.broker_id).maybeSingle();
          const {outreachEvent}=await import('./brokerOutreach.server');
          // The person on this number: Rita addresses him by this name from now on.
          if(prof&&prof.full_name?.trim()!==realName)await outreachEvent(admin,contact.broker_id,'contact_name_from_auto_reply',{name:realName,profile_name:prof.full_name??null,inbound_message_id:input.messageId});
          // A licence-locked name stays the registry's; only an unverified profile takes the real name.
          if(prof&&!prof.locked_broker_name&&prof.full_name?.trim()!==realName){
            await admin.from('profiles').update({full_name:realName}).eq('id',contact.broker_id);
            await outreachEvent(admin,contact.broker_id,'name_from_auto_reply',{previous:prof.full_name??null,name:realName,inbound_message_id:input.messageId});
          }
        }
      }catch(error){console.error('[broker-reply] name update failed',error instanceof Error?error.message:error);}
    }
  }
  const result=await handleBrokerOutreachReplyFlow(input);
  if(result.handled)return result;
  // An automatic reply the flow did not place needs no answer: never a fallback message to a robot.
  if(isBrokerAutoReply(input.text))return {handled:true,auto_reply:true};
  // Any message the flow did not place still gets a real answer from Rita: the question itself, then back toward signing in.
  try{
    const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
    const {data:contacts}=await admin.from('broker_whatsapp_contacts').select('broker_id,workspace_owner_id').eq('whatsapp_phone',input.phone);
    const contact=contacts?.length===1?contacts[0]:null;
    if(!contact||contact.broker_id!==contact.workspace_owner_id||isBrokerAutoReply(input.text))return result;
    const {data:j}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',contact.broker_id).maybeSingle();
    const declined=!!j?.opted_out_at||j?.enabled===false||!!j?.first_otp_login_at||!!j?.otp_verified_at;
    const {sendBrokerQuestionAnswer}=await import('./brokerOutreach.server');
    const sent=await sendBrokerQuestionAnswer(admin,{...(j??{}),broker_id:contact.broker_id,created_by:j?.created_by??contact.broker_id,outreach_message_id:j?.outreach_message_id??null},input.phone,input.messageId,input.text,!declined);
    if(sent)return {handled:true,answered:true};
  }catch(error){console.error('[broker-reply] guided answer failed',error instanceof Error?error.message:error);}
  return result;
});

/** "Send me a link", "שלחי קישור", "אפשר לינק?": an explicit request for the sign in link, never a no. */
export function isExplicitLinkRequest(text:string):boolean{
  const t=String(text??'').replace(/[\u200e\u200f]/g,'').trim();
  if(!t||t.length>60||/(^|\s)(לא|אל)(\s|$)/.test(t))return false;
  return /(קישור|לינק|link|להתחבר|התחברות|כניסה)/i.test(t)&&(/(שלח|תשלח|תשלחי|אשמח|רוצה|כן|תני|תן|אפשר|בבקשה)/.test(t)||t.length<=12);
}

const handleBrokerOutreachReplyFlow=async(input:{phone:string;messageId:string;replyTo:string|null;text:string}):Promise<Record<string,unknown>&{handled:boolean}>=>{
  const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
  // An automatic away message is not a person answering: keep the no-reply reminders running.
  const maybeAuto=isBrokerAutoReply(input.text);
  if(!maybeAuto){
    const {error:inboundError}=await admin.rpc('note_broker_outreach_inbound',{_phone:input.phone,_message:input.messageId});
    if(inboundError)console.error('[broker-reminder] inbound cancellation failed',inboundError.message);
  }
  const {handleInviteSimulationReply,continueBrokerLoginSequence}=await import('./brokerOutreach.server');
  const simulation=await handleInviteSimulationReply(admin,input);
  if(simulation.handled)return simulation;
  const {data:contacts,error:ce}=await admin.from('broker_whatsapp_contacts').select('broker_id,workspace_owner_id').eq('whatsapp_phone',input.phone);
  if(ce)throw ce;
  if(contacts?.length!==1)return {handled:false};
  const contact=contacts[0];if(!contact||contact.broker_id!==contact.workspace_owner_id)return {handled:false};
  // A plain "no" (or a removal word) stops every automatic reminder and Rita's flow for this broker.
  if(!maybeAuto&&(isDeclineText(input.text)||isFullRemovalRequestText(input.text))){
    // The immediate reply goes out first: once the number is on the removal list, nothing more can be sent to it.
    try{const {sendBrokerDeclineReply}=await import('./brokerOutreach.server');await sendBrokerDeclineReply(admin,contact.broker_id,input.phone,isRemovalRequestText(input.text));}
    catch(error){console.error('[broker-reminder] decline reply failed',error instanceof Error?error.message:error);}
    const {error:declineError}=await admin.rpc('mark_broker_declined_reply' as never,{_broker:contact.broker_id,_message:input.messageId,_text:input.text.slice(0,500)} as never);
    if(declineError)console.error('[broker-reminder] decline mark failed',declineError.message);
    else return {handled:true};
  }
  const {error:prepareError}=await admin.rpc('prepare_invited_broker_reply',{_phone:input.phone,_message:input.messageId});
  if(prepareError)throw prepareError;
  let {data:j,error:je}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',contact.broker_id).maybeSingle();
  if(je)throw je;
  // Older accepted first-contact invitations may predate journey provisioning. Restore only
  // from their exact accepted Meta send; never re-enable an existing disabled/opted-out journey.
  if(!j){
    const {data:invitation,error:invitationError}=await admin.from('broker_invitation_sends').select('broker_id,message_id,created_by,created_at').eq('broker_id',contact.broker_id).eq('status','accepted').not('message_id','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(invitationError)throw invitationError;
    if(!canRestoreAcceptedBrokerInvitation(j,invitation))return {handled:false};
    const {error:restoreError}=await admin.from('broker_outreach_journeys').insert({broker_id:contact.broker_id,workspace_owner_id:contact.broker_id,created_by:invitation.created_by,enabled:true,message_consent_at:invitation.created_at,consent_note:'שחזור מהזמנה רשמית שהתקבלה ב-Meta',outreach_message_id:invitation.message_id,outreach_channel:'whatsapp',stage:'outreach_accepted',run_started_at:invitation.created_at,updated_at:new Date().toISOString()});
    if(restoreError&&(restoreError as {code?:string}).code!=='23505')throw restoreError;
    const {data:restored,error:restoredError}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',contact.broker_id).maybeSingle();
    if(restoredError)throw restoredError;
    j=restored;
    if(j){
      const {outreachEvent}=await import('./brokerOutreach.server');
      await outreachEvent(admin,contact.broker_id,'invitation_journey_restored',{message_id:invitation.message_id,reason:'missing_journey_after_accepted_invitation'});
    }
  }
  if(!j?.enabled||j.outreach_channel!=='whatsapp'||!j.outreach_message_id||j.opted_out_at)return {handled:false};
  // "Send me a link" (typed or the button) is the clearest yes there is: the link goes out now, whatever step the flow is on.
  if(!maybeAuto&&!j.first_otp_login_at&&!j.otp_verified_at&&isExplicitLinkRequest(input.text)){
    const {outreachEvent}=await import('./brokerOutreach.server');
    if(!j.interested_at){
      const {error:interestError}=await admin.rpc('record_broker_outreach_reply',{_broker:j.broker_id,_message:input.messageId,_kind:'positive',_text:input.text,_reply_to:j.outreach_message_id});
      if(interestError)console.error('[broker-reply] interest mark failed',interestError.message);
    }
    await outreachEvent(admin,j.broker_id,'login_link_requested',{inbound_message_id:input.messageId,text:input.text,explicit_link_request:true});
    const fresh=(await admin.from('broker_outreach_journeys').select('*').eq('broker_id',j.broker_id).single()).data??j;
    const result=await continueBrokerLoginSequence(admin,fresh,{phone:input.phone,messageId:input.messageId});
    if((result as {sent?:boolean}).sent!==false)return {handled:true,...result};
  }
  // "Maybe another time" is not a no: one answer that takes the cost worry away, with a button back in. Never a second one.
  if(!maybeAuto&&!j.first_otp_login_at&&isMaybeLaterReply(input.text)){
    const {sendBrokerMaybeLater}=await import('./brokerOutreach.server');
    await sendBrokerMaybeLater(admin,j,input.phone,input.messageId);
    return {handled:true};
  }
  const {data:opening,error:openingError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id,detail').eq('broker_id',j.broker_id).in('kind',['initial_reply_accepted','permission_question_sent']),j.run_started_at).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(openingError)throw openingError;
  const {data:linkEvent,error:linkEventError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('detail').eq('broker_id',j.broker_id).eq('kind','login_link_accepted'),j.run_started_at).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(linkEventError)throw linkEventError;
  const loginLinkMessageId=(linkEvent?.detail as Record<string,unknown>|null)?.['message_id'];
  const {data:offer,error:offerError}=await admin.from('rita_ordered_whatsapp_sends').select('provider_message_id').eq('flow_key',`broker-call-offer:${j.broker_id}:${j.outreach_message_id}`).eq('step','text').eq('phone',input.phone).eq('workspace_owner_id',j.created_by).eq('status','accepted').maybeSingle();
  if(offerError)throw offerError;
  const voiceAccepted=['accepted','sent','delivered','read'].includes(j.voice_status);
  const {readBrokerLinkPermission}=await import('./brokerLinkPermission.server');
  const linkPermission=await readBrokerLinkPermission(admin,j.broker_id,j.run_started_at);
  const confirmationDetail=linkPermission.decision?.detail as Record<string,unknown>|null;
  if(confirmationDetail?.['inbound_message_id']===input.messageId){
    if(linkPermission.allowed&&!voiceAccepted){
      const result=await continueBrokerLoginSequence(admin,j,{phone:input.phone,messageId:input.messageId});
      return {handled:true,...result};
    }
    return {handled:true};
  }
  // A delayed webhook retry cannot reuse the same affirmative for a second, later consent purpose.
  const {data:previousPositive,error:previousPositiveError}=await admin.from('broker_outreach_events').select('id').eq('broker_id',j.broker_id).eq('event_key',`whatsapp:${input.messageId}`).eq('kind','positive_reply').maybeSingle();
  if(previousPositiveError)throw previousPositiveError;
  // The call question lives inside the recording; a bare yes only dials when it quotes that recording
  // or answers a written call offer. Otherwise Rita first asks in text, so a yes is never misread.
  const callAsked=!!offer?.provider_message_id||(voiceAccepted&&!!input.replyTo&&input.replyTo===j.voice_message_id);
  if(!previousPositive&&voiceAccepted&&!callAsked&&acceptsInvitedBrokerCall(input.text,true)){
    const {sendBrokerCallOffer}=await import('./brokerOutreach.server');
    const {data:prof,error:profError}=await admin.from('profiles').select('gender').eq('id',j.broker_id).maybeSingle();
    if(profError)throw profError;
    await sendBrokerCallOffer(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,outreachId:j.outreach_message_id,gender:prof?.gender});
    return {handled:true};
  }
  if(!previousPositive&&acceptsInvitedBrokerCall(input.text,callAsked)){
    const {data:accepted,error:consentError}=await admin.rpc('accept_invited_broker_demo',{_broker:j.broker_id,_phone:input.phone,_message:input.messageId,_text:input.text,_reply_to:input.replyTo??offer?.provider_message_id??j.voice_message_id??''});
    if(consentError)throw consentError;
    if(accepted){const {dispatchBrokerDemo}=await import('./brokerOutreach.server');await dispatchBrokerDemo(admin,j.broker_id);return {handled:true};}
    // He asked for the call (a tap or a clear yes) and agreed to calls before: dial now, unless he was called in the last 30 minutes.
    if(j.call_consent_at&&!j.opted_out_at&&j.enabled&&j.call_status!=='scheduling'){
      const {count:recentCall}=await admin.from('broker_outreach_events').select('id',{count:'exact',head:true}).eq('broker_id',j.broker_id).eq('kind','call_dispatched').gte('created_at',new Date(Date.now()-30*60_000).toISOString());
      if(!recentCall){
        const {error:armError}=await admin.from('broker_outreach_journeys').update({call_status:'pending',call_provider:'elevenlabs',call_provider_id:null,call_due_at:new Date().toISOString(),cancel_requested_at:null,last_error:null}).eq('broker_id',j.broker_id).neq('call_status','scheduling');
        if(!armError){const {dispatchBrokerDemo}=await import('./brokerOutreach.server');const r=await dispatchBrokerDemo(admin,j.broker_id);if((r as {dispatched?:boolean}).dispatched)return {handled:true};}
      }
    }
    // Not dialed (already called, window closed): never silence. Rita answers the message herself below.
    return {handled:false,call_refused:true};
  }
  const openingMessageId=(opening?.detail as Record<string,unknown>|null)?.['message_id'];
  if(input.replyTo&&input.replyTo!==j.outreach_message_id&&input.replyTo!==j.voice_message_id&&input.replyTo!==openingMessageId&&input.replyTo!==linkPermission.questionDetail['message_id']&&input.replyTo!==loginLinkMessageId&&input.replyTo!==offer?.provider_message_id){
    if(!j.first_otp_login_at)return {handled:false};
    const {sendSignedInBrokerAck}=await import('./brokerOutreach.server');
    await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId});
    return {handled:true};
  }
  const brokerOnly=await readRitaPlatformMode({rpc:()=>admin.rpc('get_public_platform_settings')})==='brokers_only';
  const initial=!opening&&(brokerOnly||!j.first_otp_login_at)&&['not_requested','pending'].includes(j.voice_status);
  if(opening&&!voiceAccepted&&!offer?.provider_message_id){
    const permission=linkPermission;
    if(input.messageId===permission.questionDetail['inbound_message_id'])return {handled:true};
    if(permission.questionDetail['permission_version']!==2){
      const {sendBrokerPermissionQuestion}=await import('./brokerOutreach.server');
      await sendBrokerPermissionQuestion(admin,j,input.phone,input.messageId);
      return {handled:true};
    }
    const choice=brokerVoiceChoice(input.text);
    if(choice==='decline'){
      const {outreachEvent,sendSignedInBrokerAck}=await import('./brokerOutreach.server');
      await outreachEvent(admin,j.broker_id,'login_link_declined',{inbound_message_id:input.messageId,text:input.text});
      await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by,phone:input.phone,messageId:input.messageId,kind:'link_declined'});
      return {handled:true};
    }
    const affirmative=choice==='accept';
    if(affirmative){
      const {outreachEvent}=await import('./brokerOutreach.server');
      if(!permission.allowed)await outreachEvent(admin,j.broker_id,'login_link_requested',{inbound_message_id:input.messageId,text:input.text,explicit_confirmation:true,question_message_id:permission.questionDetail['message_id']});
      await continueBrokerLoginSequence(admin,j,{phone:input.phone,messageId:input.messageId});
      return {handled:true};
    }
    if(choice==='question'){
      const {sendSignedInBrokerAck,sendBrokerQuestionAnswer}=await import('./brokerOutreach.server');
      // Answer the question itself; the fixed link question is only the fallback when the answer cannot be written.
      const answered=await sendBrokerQuestionAnswer(admin,j,input.phone,input.messageId,input.text).catch(error=>{console.error('[broker-reply] question answer failed',error instanceof Error?error.message:error);return null;});
      if(!answered)await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by,phone:input.phone,messageId:input.messageId,kind:'link_question'});
      return {handled:true};
    }
  }
  const classification=outreachReply(input.text);
  // An automatic reply is never a person answering: on the first reply or any later one it starts no reminder, call or demo.
  if(classification==='unknown'){
    const {data:sent}=initial?await admin.from('broker_invitation_sends').select('created_at').eq('message_id',j.outreach_message_id).limit(1).maybeSingle():{data:null};
    const seconds=sent?.created_at?(Date.now()-Date.parse(sent.created_at))/1000:null;
    if(isBrokerAutoReply(input.text,seconds)){
      if(!initial){
        const {outreachEvent}=await import('./brokerOutreach.server');
        await outreachEvent(admin,j.broker_id,'auto_reply_detected',{inbound_message_id:input.messageId,text:input.text.slice(0,500),later_reply:true});
        return {handled:true};
      }
      const {outreachEvent,sendSignedInBrokerAck}=await import('./brokerOutreach.server');
      await outreachEvent(admin,j.broker_id,'auto_reply_detected',{inbound_message_id:input.messageId,text:input.text.slice(0,500),seconds_after_send:seconds});
      // One personal line per invitation run; later automatic replies are only noted.
      const {data:nudged,error:nudgedError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id').eq('broker_id',j.broker_id).eq('kind','auto_reply_nudge_sent'),j.run_started_at).limit(1).maybeSingle();
      if(nudgedError)throw nudgedError;
      if(!nudged)await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId,kind:'auto_reply',outreachId:j.outreach_message_id});
      return {handled:true};
    }
  }
  const kind=initial&&classification==='unknown'?'positive':classification;
  if(kind==='unknown'){
    await admin.from('import_invitation_followups').update({status:'cancelled'}).eq('user_id',j.broker_id).in('status',['scheduled','pending']);
    if(!j.first_otp_login_at)return {handled:false};
    // Signed-in broker, unrecognized message: never leave it unanswered.
    const {sendSignedInBrokerAck}=await import('./brokerOutreach.server');
    await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId});
    return {handled:true};
  }
  const {data:saved,error:ue}=await admin.rpc('record_broker_outreach_reply',{_broker:j.broker_id,_message:input.messageId,_kind:kind,_text:input.text,_reply_to:j.outreach_message_id});
  if(ue)throw ue;if(!saved)return {handled:false};
  if(kind==='positive'){
    const {sendBrokerVoice,sendSignedInBrokerAck}=await import('./brokerOutreach.server');
    if(!initial){
      await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId});
      return {handled:true};
    }
    try{
      await sendBrokerVoice(admin,j.broker_id,input);
    }catch(error){
      const reason=error instanceof Error?error.message:'שליחת הודעת הכניסה לא הושלמה';
      const {error:se}=await admin.from('broker_outreach_journeys').update({last_error:reason}).eq('broker_id',j.broker_id);if(se)throw se;
      throw error;
    }
  }else if(j.call_due_at&&Date.parse(j.call_due_at)>Date.now()){
    const {cancelBrokerDemo}=await import('./brokerOutreach.server');
    await cancelBrokerDemo(admin,j.broker_id);
  }
  return {handled:true};
};

export const handleBrokerOutreachEmailReply=createServerOnlyFn(async(input:{email:string;messageId:string;text:string})=>{
  const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
  const {data:profiles,error:pe}=await admin.from('profiles').select('id').eq('email',input.email.toLowerCase()).limit(2);if(pe)throw pe;if(profiles?.length!==1)return {handled:false};
  const profile=profiles[0];if(!profile)return {handled:false};
  // An email question is engagement too, even if it cannot be classified as yes/no.
  const {data:whatsapp,error:whatsappError}=await admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id',profile.id).eq('workspace_owner_id',profile.id).limit(1).maybeSingle();
  if(whatsappError)throw whatsappError;
  if(whatsapp?.whatsapp_phone){const {error:inboundError}=await admin.rpc('note_broker_outreach_inbound',{_phone:whatsapp.whatsapp_phone,_message:`email:${input.messageId}`.slice(0,300)});if(inboundError)throw inboundError;}
  const {data:j,error:je}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',profile.id).eq('outreach_channel','email').maybeSingle();if(je)throw je;
  if(!j?.enabled||j.opted_out_at||!j.outreach_message_id)return {handled:false};
  const {data:transcript,error:transcriptError}=await admin.rpc('record_rita_outreach_message',{_user:j.broker_id,_channel:'email',_role:'user',_content:input.text,_external_id:`email-reply:${input.messageId}`,_kind:'invitation'});
  if(transcriptError||!transcript)throw new Error('שמירת תשובת המייל בשיחת ריטה נכשלה');
  const kind=outreachReply(input.text);if(kind==='unknown')return {handled:false};
  const {data:saved,error:re}=await admin.rpc('record_broker_outreach_reply',{_broker:j.broker_id,_message:`email:${input.messageId}`,_kind:kind,_text:input.text,_reply_to:j.outreach_message_id});if(re)throw re;if(!saved)return {handled:false};
  const {sendBrokerVoice,cancelBrokerDemo,sendBrokerPermissionQuestion,outreachEvent}=await import('./brokerOutreach.server');
  if(kind==='positive'){
    const {readBrokerLinkPermission}=await import('./brokerLinkPermission.server');
    const permission=await readBrokerLinkPermission(admin,j.broker_id,j.run_started_at);
    const messageId=`email:${input.messageId}`;
    if(permission.questionDetail['permission_version']!==2){
      await sendBrokerPermissionQuestion(admin,j,whatsapp?.whatsapp_phone??'',messageId);
    }else if(messageId!==permission.questionDetail['inbound_message_id']&&brokerVoiceChoice(input.text)==='accept'){
      if(!permission.allowed)await outreachEvent(admin,j.broker_id,'login_link_requested',{inbound_message_id:messageId,text:input.text,explicit_confirmation:true,question_message_id:permission.questionDetail['message_id']});
      const {queueBrokerLoginRecovery,updateBrokerLoginRecovery}=await import('./brokerOutreach.server');
      await queueBrokerLoginRecovery(admin,j,whatsapp?.whatsapp_phone??null);
      const result=await sendBrokerVoice(admin,j.broker_id);
      await updateBrokerLoginRecovery(admin,j,result);
    }
  }
  else if(j.call_due_at&&Date.parse(j.call_due_at)>Date.now())await cancelBrokerDemo(admin,j.broker_id);
  return {handled:true};
});

/** The existing service-authenticated minute dispatcher invokes this only when work is due. */
export async function handleBrokerOutreachRecoveryRequest(request:Request):Promise<Response> {
  try {
    const {requireServiceBearer}=await import('./ritaVoiceSecurity.server');requireServiceBearer(request);
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const {runBrokerOutreachRecovery}=await import('./brokerOutreachRecovery.server');
    return Response.json(await runBrokerOutreachRecovery(supabaseAdmin));
  } catch(error){
    const reason=error instanceof Error?error.message:String(error);
    console.error('[broker-outreach-recovery] request failed',reason);
    return Response.json({error:reason==='Unauthorized'?'Unauthorized':'Recovery pending'},{status:reason==='Unauthorized'?401:503});
  }
}

async function requireSuperAdmin(userId:string, client: (typeof import('@/integrations/supabase/client.server'))['supabaseAdmin']){
  const {data,error}=await client.rpc('has_role',{_user_id:userId,_role:'super_admin'});
  if(error||!data)throw new Error('Forbidden');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}

/** Arms a 30-minute first-time invite simulation for the calling Super Admin's own account only. */
export const armInviteSimulation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await requireSuperAdmin(context.userId,context.supabase);
  const now=new Date().toISOString();
  const {data:existing,error:existingError}=await admin.from('invite_simulation_runs').select('voice_status').eq('user_id',context.userId).maybeSingle();
  if(existingError)throw existingError;
  if(existing?.voice_status==='sending'||existing?.voice_status==='needs_review')throw new Error('שליחה קודמת עדיין בבדיקה; אין להפעיל שוב');
  const {error}=await admin.from('invite_simulation_runs').upsert({user_id:context.userId,armed_at:now,logged_in_at:null,voice_status:'armed',voice_message_id:null,last_error:null,updated_at:now});
  if(error)throw new Error('הפעלת הסימולציה נכשלה');
  return {armed:true,path:'/auth?simulate=invite',whatsappUrl:'https://wa.me/972537983832?text='+encodeURIComponent('היי ריטה, אשמח לקבל הסבר מלא על TORAFF')};
});

/** Login never substitutes for the affirmative WhatsApp login-link reply. */
export const completeInviteSimulation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await requireSuperAdmin(context.userId,context.supabase).catch(()=>null);
  return {simulated:false,status:admin?'link_consent_required' as const:'not_eligible' as const,voice:'consent_required' as const,error:null as string|null};
});
