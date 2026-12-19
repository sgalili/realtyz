import { afterEach, expect, it, vi } from 'vitest';
const state=vi.hoisted(()=>({admin:{} as unknown,steps:[] as string[],gender:null as string|null}));
const outbound=vi.hoisted(()=>vi.fn(async()=>({conversation_id:'new-call'})));
vi.mock('@tanstack/react-start',()=>({createServerOnlyFn:(fn:unknown)=>fn,createServerFn:()=>{const chain={middleware:()=>chain,inputValidator:()=>chain,handler:(fn:unknown)=>fn};return chain;}}));
vi.mock('@/integrations/supabase/auth-middleware',()=>({requireSupabaseAuth:{}}));
vi.mock('@/integrations/supabase/client.server',()=>({get supabaseAdmin(){return state.admin;}}));
vi.mock('./ritaVoiceOutbound.server',()=>({startRitaOutboundCall:outbound}));
vi.mock('./brokerRitaContext.server',()=>({generateBrokerRitaScript:async()=> 'שלום דנה, כאן ריטה. החשבון שלך מוכן.',loadBrokerRitaContext:async()=>{state.steps.push('context');return {firstName:'דנה',gender:state.gender??'male',hasLoggedIn:false,draftCount:2,propertyContext:'',facts:''};}}));
import { handleBrokerOutreachReply, handleBrokerOutreachEmailReply, resumeBrokerOutreach } from './brokerOutreach.functions';
import { sendBrokerPostCall } from './brokerOutreach.server';

afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();state.steps=[];state.gender=null;});
function fixture(gender:string|null,withOpening=true,withJourney=true,channel='whatsapp') {
  state.gender=gender;
  let restoredJourney=withJourney;
  const runStarted='2026-12-02T17:07:00Z';
  const journey:Record<string,unknown>={broker_id:'broker',created_by:'sender',enabled:true,run_started_at:runStarted,outreach_channel:channel,outreach_message_id:'new-invitation',interested_at:new Date().toISOString(),voice_status:'pending',first_otp_login_at:null};
  const events:Record<string,unknown>[]=[
    {kind:'initial_reply_accepted',created_at:'2026-12-01T17:07:00Z',detail:{message_id:'old-opening'}},
    {kind:'voice_declined',created_at:'2026-12-01T17:07:00Z'},
    ...(withOpening?[{kind:'initial_reply_accepted',created_at:runStarted,detail:{message_id:'new-opening',inbound_message_id:'initial-positive',body:'האם תרצה שאשלח לך קישור להתחברות?',permission_version:2}}]:[]),
  ];
  const sends=new Map<string,Record<string,unknown>>();
  const payloads:Record<string,unknown>[]=[];const transcripts:string[]=[];
  const admin={
    rpc:async(name:string,input:Record<string,unknown>)=>{
      if(name==='has_role')return {data:true,error:null};
      if(name==='record_broker_outreach_reply')return {data:true,error:null};
      if(name==='record_rita_outreach_message')return {data:'email-session',error:null};
      if(name==='claim_visitor_whatsapp_message')return {data:'claimed',error:null};
      if(name==='record_rita_whatsapp_message'){transcripts.push(String(input['_external_id']));return {data:'session',error:null};}
      if(name==='claim_rita_ordered_send'){
        const key=String(input['_flow'])+':'+String(input['_step']);const saved=sends.get(key);
        if(saved)return {data:{...saved,claimed:false},error:null};
        sends.set(key,{status:'sending'});return {data:{claimed:true},error:null};
      }
      if(name==='accept_invited_broker_demo'){journey['call_due_at']=new Date().toISOString();journey['call_status']='pending';return {data:true,error:null};}
      if(name==='claim_rita_broker_demo'){journey['call_status']='scheduling';return {data:{...journey,call_phone:'972500000034'},error:null};}
      return {data:null,error:null};
    },
    from:(table:string)=>{
      const filters:Record<string,unknown>={};let values:Record<string,unknown>|undefined;
      const q:Record<string,unknown>={};
      for(const method of ['select','order','limit','lt','not'])q[method]=()=>q;
      q['eq']=(column:string,value:unknown)=>{filters[column]=value;return q;};
      q['is']=(column:string)=>{filters[column]=null;return q;};
      q['gte']=(column:string,value:string)=>{filters['since:'+column]=value;return q;};
      q['in']=(column:string,value:unknown)=>{filters[column]=value;return q;};
      q['update']=(v:Record<string,unknown>)=>{values=v;return q;};
      q['insert']=async(v:Record<string,unknown>)=>{if(table==='broker_outreach_events')events.push({...v,created_at:new Date().toISOString()});if(table==='broker_outreach_journeys'){restoredJourney=true;Object.assign(journey,v);}return {error:null};};
      q['upsert']=async()=>({error:null});
      const result=(single:boolean)=>{
        if(values&&table==='broker_outreach_journeys')Object.assign(journey,values);
        if(values&&table==='rita_ordered_whatsapp_sends')Object.assign(sends.get(String(filters['flow_key'])+':'+String(filters['step']))??{},values);
        let data:unknown=null;
        if(table==='profiles')data=single?{gender,email:'broker@example.test',full_name:'דנה כהן',phone:'972500000034'}:[{id:'broker'}];
        if(table==='user_roles')data=[];
        if(table==='broker_whatsapp_contacts')data=single?{whatsapp_phone:'972500000034'}:[{broker_id:'broker',workspace_owner_id:'broker'}];
        if(table==='broker_outreach_journeys')data=restoredJourney?journey:null;
        if(table==='broker_invitation_sends')data={broker_id:'broker',message_id:'accepted-invitation',created_by:'sender',created_at:'2026-12-02T17:00:00Z'};
        if(table==='broker_outreach_events'){
          const kinds=filters['kind'];data=events.filter(e=>(Array.isArray(kinds)?kinds.includes(e['kind']):e['kind']===kinds)&&(!filters['event_key']||e['event_key']===filters['event_key'])&&String(e['created_at'])>=String(filters['since:created_at']??'')).at(-1)??null;
        }
        if(table==='admin_broker_onboarding')data={invitation_link_token:'00000000-0000-0000-0000-000000000035',first_login_at:null};
        if(table==='rita_ordered_whatsapp_sends')data=sends.get(String(filters['flow_key'])+':'+String(filters['step']))??null;
        if(table==='wa_providers')data=[{config:{phone_number_id:'official',access_token:'test',display_phone_number:'972537983832',api_version:'v25.0'}}];
        return {data,error:null};
      };
      q['single']=q['maybeSingle']=async()=>result(true);
      q['then']=(resolve:(value:unknown)=>void)=>resolve(result(false));return q;
    },
    storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:'https://storage.example/storage/v1/object/sign/ivr-audio/sender/new.mp3'},error:null}),download:async()=>({data:new Blob([new Uint8Array(2048)],{type:'audio/mpeg'}),error:null})})},
  };
  state.admin=admin;
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');vi.stubEnv('ELEVENLABS_API_KEY','test');
  vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
    if(url.endsWith('/media')){state.steps.push('upload');return Response.json({id:'media'});}
    const body=JSON.parse(String(init?.body)) as Record<string,unknown>;
    if(url.includes('/with-timestamps')){state.steps.push('generate');return Response.json({audio_base64:btoa('a'.repeat(320000)),alignment:{characters:Array.from(String(body['text'])),character_end_times_seconds:[20]}});}
    payloads.push(body);
    if(body['type']==='audio'){state.steps.push('audio');return Response.json({messages:[{id:'new-voice'}]});}
    state.steps.push('text');return Response.json({success:true,message_id:'text-'+payloads.length,id:'text-'+payloads.length});
  }));
  return {admin:admin as never,payloads,journey,events,transcripts,reply:(id:string)=>handleBrokerOutreachReply({phone:'972500000034',messageId:id,replyTo:null,text:'כן'})};
}

it('first invitation yes sends only the permission question; a second yes sends recording and link',async()=>{
  const {reply,payloads,transcripts,events}=fixture('female',false);
  expect(await reply('initial-positive')).toEqual({handled:true});
  expect(payloads).toHaveLength(1);
  expect(events.some(e=>e['kind']==='login_link_requested')).toBe(false);
  expect(transcripts).toEqual(['text-1']);
  expect(state.steps).not.toContain('generate');
  await reply('initial-positive');
  expect(payloads).toHaveLength(1);
  await reply('separate-confirmation');
  expect(state.steps).toContain('audio');
  expect(payloads.at(-1)?.['cta_url']).toBe('https://toraff.co.il/i/00000000-0000-0000-0000-000000000035');
  expect(payloads.at(-2)?.['message']).toBe('רוצה שאתקשר אלייך למספר הזה לשיחת הדגמה קצרה? אפשר פשוט לענות "כן"');
  expect(payloads.at(-2)?.['reply_button']).toEqual({id:'broker-call:broker',title:'כן'});
  expect(transcripts).toEqual(['text-1','text-2','new-voice','text-4','text-5']);
  await reply('separate-confirmation');
  expect(payloads).toHaveLength(5);
  expect(outbound).not.toHaveBeenCalled();
});

it('restores missing official journey without manufacturing link permission',async()=>{
  const {reply,payloads,events,journey}=fixture('male',false,false);
  await reply('initial-positive');
  expect(journey['run_started_at']).toBe('2026-12-02T17:00:00Z');
  expect(events.some(event=>event['kind']==='invitation_journey_restored')).toBe(true);
  expect(events.some(event=>event['kind']==='login_link_requested')).toBe(false);
  expect(payloads).toHaveLength(1);
});

it('resume waits for separate permission without repeating a saved question',async()=>{
  const {payloads,events}=fixture('male');
  const result=await resumeBrokerOutreach({data:{brokerId:'broker'},context:{userId:'admin',supabase:state.admin}} as never);
  expect(result).toMatchObject({resumed:false,status:'consent_required'});
  expect(payloads).toHaveLength(0);
  expect(events.some(e=>e['kind']==='login_link_requested')).toBe(false);
});

it('upgrades an old full opening once and rejects its automatic consent',async()=>{
  const {payloads,events}=fixture('female');
  const opening=events.at(-1);if(opening)opening['detail']={message_id:'old-pitch',inbound_message_id:'initial-positive'};
  events.push({kind:'login_link_requested',created_at:new Date().toISOString(),detail:{inbound_message_id:'initial-positive'}});
  const args={data:{brokerId:'broker'},context:{userId:'admin',supabase:state.admin}} as never;
  expect(await resumeBrokerOutreach(args)).toMatchObject({status:'consent_required'});
  expect(await resumeBrokerOutreach(args)).toMatchObject({status:'consent_required'});
  expect(payloads).toHaveLength(1);
  expect(state.steps).not.toContain('generate');
});

function consent(events:Record<string,unknown>[]) {
  events.push({kind:'login_link_requested',created_at:new Date().toISOString(),detail:{inbound_message_id:'separate-confirmation',text:'כן',explicit_confirmation:true,question_message_id:'new-opening'}});
}

it('retries a confirmed unsent preparation with broker-scoped official authorization',async()=>{
  const {payloads,events}=fixture('male');
  consent(events);
  events.push({id:'failure-1',kind:'login_link_preparation_failed',created_at:new Date().toISOString(),detail:{reason:'send_skipped:admin_onboarding_silent'}});
  const result=await resumeBrokerOutreach({data:{brokerId:'broker'},context:{userId:'admin',supabase:state.admin}} as never);
  expect(result).toMatchObject({resumed:true,status:'accepted'});
  expect(payloads[0]).toMatchObject({broker_id:'broker',broker_outreach_id:'new-invitation'});
  expect(payloads.at(-1)).toMatchObject({broker_id:'broker',broker_outreach_id:'new-invitation'});
});

it('resumes only the missing link after the voice was already accepted',async()=>{
  const {payloads,journey,events}=fixture('female');
  journey['voice_status']='accepted';journey['voice_message_id']='existing-voice';
  events.push(
    {kind:'login_link_requested',created_at:new Date().toISOString(),detail:{inbound_message_id:'separate-confirmation',text:'כן',explicit_confirmation:true,question_message_id:'new-opening'}},
    {kind:'login_link_preparation_sent',created_at:new Date().toISOString(),detail:{message_id:'existing-preparation'}},
    {kind:'voice_accepted',created_at:new Date().toISOString(),detail:{message_id:'existing-voice'}},
  );
  const result=await resumeBrokerOutreach({data:{brokerId:'broker'},context:{userId:'admin',supabase:state.admin}} as never);
  expect(result).toMatchObject({resumed:true,status:'link_resumed',link_message_id:'text-1'});
  expect(payloads).toHaveLength(1);
  expect(payloads[0]?.['cta_url']).toBe('https://toraff.co.il/i/00000000-0000-0000-0000-000000000035');
  expect(state.steps).toEqual(['context','text']);
});

it('retries only the missing voice when the login link was already sent',async()=>{
  const {payloads,events,transcripts}=fixture('male');
  events.push(
    {kind:'login_link_requested',created_at:new Date().toISOString(),detail:{inbound_message_id:'separate-confirmation',text:'כן',explicit_confirmation:true,question_message_id:'new-opening'}},
    {kind:'login_link_preparation_sent',created_at:new Date().toISOString(),detail:{message_id:'existing-preparation'}},
    {kind:'login_link_accepted',created_at:new Date().toISOString(),detail:{message_id:'existing-link',voice_failed:true}},
  );
  const result=await resumeBrokerOutreach({data:{brokerId:'broker'},context:{userId:'admin',supabase:state.admin}} as never);
  expect(result).toMatchObject({resumed:true,status:'accepted',message_id:'new-voice'});
  expect(payloads).toHaveLength(2);
  expect(payloads[0]?.['type']).toBe('audio');
  expect(payloads[1]?.['message']).toBe('רוצה שאתקשר אליך למספר הזה לשיחת הדגמה קצרה? אפשר פשוט לענות "כן"');
  expect(transcripts).toEqual(['new-voice','text-2']);
});

it.each(['male','female',null])('sends link preparation, audio and then the link, with a separate yes required for a call: %s',async gender=>{
  const {reply,payloads,admin,transcripts}=fixture(gender);
  expect(await reply('recording-consent')).toEqual({handled:true});
  expect(state.steps.slice(0,5)).toEqual(['text','context','generate','upload','audio']);
  expect(payloads[0]?.['message']).toBe(gender==='female'?'מעולה, קיבלתי את האישור שלך. אני מכינה את הקישור לאזור האישי שלך.':'מעולה, קיבלתי את האישור שלך. אני מכינה את הקישור לאזור האישי שלך.');
  expect(String(payloads[0]?.['message'])).not.toMatch(/מוקלט|הקלטה|קולית/);
  expect(payloads.at(-1)?.['message']).toContain('https://toraff.co.il/i/00000000-0000-0000-0000-000000000035');
  expect(payloads.at(-1)?.['cta_url']).toBe('https://toraff.co.il/i/00000000-0000-0000-0000-000000000035');
  expect(String(payloads[2]?.['message'])).toContain('שאתקשר');
  expect(transcripts).toEqual(['text-1','new-voice','text-3','text-4']);
  expect(outbound).not.toHaveBeenCalled();
  expect(await reply('call-consent')).toEqual({handled:true});
  expect(outbound).toHaveBeenCalledOnce();
  const before=payloads.length;
  expect(await sendBrokerPostCall(admin,{workspace_owner_id:'broker',lead_phone:'972500000034',conversation_id:'new-call',created_at:new Date().toISOString(),dynamic_variables:{}})).toBe(true);
  expect(payloads).toHaveLength(before+2);
});
it('never reuses the original invitation yes as later call consent after a delayed webhook retry',async()=>{
  const {reply,journey,events}=fixture('male');
  journey['voice_status']='read';journey['voice_message_id']='voice-after-yes';
  events.push({kind:'positive_reply',event_key:'whatsapp:original-yes',created_at:'2026-12-02T17:08:00Z',detail:{text:'כן'}});
  expect(await reply('original-yes')).toEqual({handled:true});
  expect(outbound).not.toHaveBeenCalled();
});

it('never sends a previous-run post-call message into the restarted journey',async()=>{
  const {admin,payloads}=fixture('female');
  expect(await sendBrokerPostCall(admin,{workspace_owner_id:'broker',lead_phone:'972500000034',conversation_id:'old-call',created_at:'2026-12-01T17:07:00Z',dynamic_variables:{}})).toBe(false);
  expect(payloads).toHaveLength(0);
});
it('actual email replies require a separately confirmed permission question too',async()=>{
  const {events,payloads}=fixture('female',false,true,'email');
  const emailReply=(messageId:string)=>handleBrokerOutreachEmailReply({email:'broker@example.test',messageId,text:'כן'});
  await emailReply('email-interest');
  expect(events.some(e=>e['kind']==='permission_question_sent')).toBe(true);
  expect(events.some(e=>e['kind']==='login_link_requested')).toBe(false);
  expect(payloads).toHaveLength(1);
  await emailReply('email-interest');
  expect(payloads).toHaveLength(1);
  vi.stubEnv('LOVABLE_API_KEY','test');vi.stubEnv('RESEND_API_KEY','test');
  await emailReply('email-confirmation');
  expect(events.some(e=>e['kind']==='login_link_requested')).toBe(true);
  expect(events.some(e=>e['kind']==='voice_accepted')).toBe(true);
  expect(events.some(e=>e['kind']==='login_link_accepted')).toBe(true);
  expect(payloads.at(-1)?.['attachments']).toBeTruthy();
  expect(String(payloads.at(-1)?.['text'])).toContain('https://toraff.co.il');
});
