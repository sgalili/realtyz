import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { outreachReply } from './brokerOutreachPolicy';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';
import { readRitaPlatformMode } from '../../supabase/functions/_shared/ritaBrokerMessaging';
import { brokerVoiceChoice } from './brokerVoiceChoice';
import { scopeBrokerRun } from './brokerJourneyRun';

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

/** Only called by a verified provider handoff; no browser-callable RPC. */
export const handleBrokerOutreachReply=createServerOnlyFn(async(input:{phone:string;messageId:string;replyTo:string|null;text:string})=>{
  const {supabaseAdmin:admin}=await import('@/integrations/supabase/client.server');
  const {error:inboundError}=await admin.rpc('note_broker_outreach_inbound',{_phone:input.phone,_message:input.messageId});
  if(inboundError)console.error('[broker-reminder] inbound cancellation failed',inboundError.message);
  const {handleInviteSimulationReply}=await import('./brokerOutreach.server');
  const simulation=await handleInviteSimulationReply(admin,input);
  if(simulation.handled)return simulation;
  const {data:contacts,error:ce}=await admin.from('broker_whatsapp_contacts').select('broker_id,workspace_owner_id').eq('whatsapp_phone',input.phone);
  if(ce)throw ce;
  if(contacts?.length!==1)return {handled:false};
  const contact=contacts[0];if(!contact||contact.broker_id!==contact.workspace_owner_id)return {handled:false};
  const {error:prepareError}=await admin.rpc('prepare_invited_broker_reply',{_phone:input.phone,_message:input.messageId});
  if(prepareError)throw prepareError;
  const {data:j,error:je}=await admin.from('broker_outreach_journeys').select('*').eq('broker_id',contact.broker_id).maybeSingle();
  if(je)throw je;
  if(!j?.enabled||j.outreach_channel!=='whatsapp'||!j.outreach_message_id||j.opted_out_at)return {handled:false};
  const {data:opening,error:openingError}=await scopeBrokerRun(admin.from('broker_outreach_events').select('id,detail').eq('broker_id',j.broker_id).eq('kind','initial_reply_accepted'),j.run_started_at).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(openingError)throw openingError;
  const {data:offer,error:offerError}=await admin.from('rita_ordered_whatsapp_sends').select('provider_message_id').eq('flow_key',`broker-call-offer:${j.broker_id}:${j.outreach_message_id}`).eq('step','text').eq('phone',input.phone).eq('workspace_owner_id',j.created_by).eq('status','accepted').maybeSingle();
  if(offerError)throw offerError;
  const voiceAccepted=['accepted','sent','delivered','read'].includes(j.voice_status);
  if(acceptsInvitedBrokerCall(input.text,voiceAccepted||!!offer?.provider_message_id)){
    const {data:accepted,error:consentError}=await admin.rpc('accept_invited_broker_demo',{_broker:j.broker_id,_phone:input.phone,_message:input.messageId,_text:input.text,_reply_to:input.replyTo??offer?.provider_message_id??j.voice_message_id??''});
    if(consentError)throw consentError;
    if(accepted){const {dispatchBrokerDemo}=await import('./brokerOutreach.server');await dispatchBrokerDemo(admin,j.broker_id);}
    return {handled:true};
  }
  const openingMessageId=(opening?.detail as Record<string,unknown>|null)?.['message_id'];
  if(input.replyTo&&input.replyTo!==j.outreach_message_id&&input.replyTo!==j.voice_message_id&&input.replyTo!==openingMessageId&&input.replyTo!==offer?.provider_message_id){
    if(!j.first_otp_login_at)return {handled:false};
    const {sendSignedInBrokerAck}=await import('./brokerOutreach.server');
    await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId});
    return {handled:true};
  }
  const brokerOnly=await readRitaPlatformMode({rpc:()=>admin.rpc('get_public_platform_settings')})==='brokers_only';
  const initial=!opening&&(brokerOnly||!j.first_otp_login_at)&&['not_requested','pending'].includes(j.voice_status);
  if(opening&&!voiceAccepted&&!offer?.provider_message_id){
    const choice=brokerVoiceChoice(input.text);
    if(choice==='decline'){
      const {outreachEvent,sendBrokerCallOffer}=await import('./brokerOutreach.server');
      const {loadBrokerRitaContext}=await import('./brokerRitaContext.server');
      const context=await loadBrokerRitaContext(admin,j.broker_id);
      await outreachEvent(admin,j.broker_id,'voice_declined',{inbound_message_id:input.messageId,text:input.text});
      await sendBrokerCallOffer(admin,{brokerId:j.broker_id,owner:j.created_by,phone:input.phone,outreachId:j.outreach_message_id,gender:context.gender,declined:true});
      return {handled:true};
    }
    if(choice==='accept'){
      const {outreachEvent,sendSignedInBrokerAck,sendBrokerVoice}=await import('./brokerOutreach.server');
      await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by,phone:input.phone,messageId:input.messageId,kind:'voice_pending'});
      await outreachEvent(admin,j.broker_id,'voice_requested',{inbound_message_id:input.messageId});
      await sendBrokerVoice(admin,j.broker_id);
      return {handled:true};
    }
  }
  const classification=outreachReply(input.text);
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
    // Initial replies already get the opening text first; later replies get an instant text before the slower voice note.
    if(!initial)await sendSignedInBrokerAck(admin,{brokerId:j.broker_id,owner:j.created_by??j.broker_id,phone:input.phone,messageId:input.messageId,kind:'voice_pending'});
    try{await sendBrokerVoice(admin,j.broker_id,initial?input:undefined);}catch(error){
      const reason=error instanceof Error?error.message:'שליחת הודעת הכניסה לא הושלמה';
      const {error:se}=await admin.from('broker_outreach_journeys').update({last_error:reason}).eq('broker_id',j.broker_id);if(se)throw se;
      throw error;
    }
  }else if(j.call_due_at&&Date.parse(j.call_due_at)>Date.now()){
    const {cancelBrokerDemo}=await import('./brokerOutreach.server');
    await cancelBrokerDemo(admin,j.broker_id);
  }
  return {handled:true};
});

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
  const kind=outreachReply(input.text);if(kind==='unknown')return {handled:false};
  const {data:saved,error:re}=await admin.rpc('record_broker_outreach_reply',{_broker:j.broker_id,_message:`email:${input.messageId}`,_kind:kind,_text:input.text,_reply_to:j.outreach_message_id});if(re)throw re;if(!saved)return {handled:false};
  const {sendBrokerVoice,cancelBrokerDemo}=await import('./brokerOutreach.server');
  if(kind==='positive')await sendBrokerVoice(admin,j.broker_id);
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

/** Called after sign-in; sends Rita's recording once per armed run, keeping failures retryable. */
export const completeInviteSimulation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const admin=await requireSuperAdmin(context.userId,context.supabase).catch(()=>null);
  if(!admin)return {simulated:false};
  const fresh=new Date(Date.now()-30*60_000).toISOString();
  const now=new Date().toISOString();
  const {data:run,error:runError}=await admin.from('invite_simulation_runs').select('armed_at').eq('user_id',context.userId).gt('armed_at',fresh).maybeSingle();
  if(runError)throw runError;
  if(run){
    const {data:alternative,error:alternativeError}=await admin.from('rita_ordered_whatsapp_sends').select('provider_message_id').eq('flow_key',`simulation-alternative:${context.userId}:${run.armed_at}`).eq('step','text').eq('workspace_owner_id',context.userId).eq('status','accepted').maybeSingle();
    if(alternativeError)throw alternativeError;
    if(alternative?.provider_message_id)return {simulated:false};
  }
  const {data:claim,error}=await admin.from('invite_simulation_runs').update({voice_status:'sending',logged_in_at:now,updated_at:now}).eq('user_id',context.userId).gt('armed_at',fresh).in('voice_status',['armed','failed']).select('user_id').maybeSingle();
  if(error)throw new Error('עדכון הסימולציה נכשל');
  if(!claim)return {simulated:false};
  const {sendInviteSimulationVoice}=await import('./brokerOutreach.server');
  try{
    const messageId=await sendInviteSimulationVoice(admin,context.userId);
    const {error:saveError}=await admin.from('invite_simulation_runs').update({voice_status:'accepted',voice_message_id:messageId,last_error:null,updated_at:new Date().toISOString()}).eq('user_id',context.userId);
    if(saveError)throw new Error('outreach_send_uncertain: accepted message could not be saved');
    return {simulated:true,voice:'accepted' as const};
  }catch(e){
    const reason=e instanceof Error?e.message:'שליחת ההקלטה נכשלה';
    await admin.from('invite_simulation_runs').update({voice_status:reason.startsWith('outreach_send_uncertain:')?'needs_review':'failed',last_error:reason,updated_at:new Date().toISOString()}).eq('user_id',context.userId);
    return {simulated:true,voice:'failed' as const,error:reason};
  }
});
