import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendBrokerVoice, dispatchBrokerDemo, sendBrokerFollowup } from './brokerOutreach.server';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';
import { brokerPostInviteText, brokerVoiceIntro, invitedBrokerDemoCall, shortBrokerDemoCall, stripHebrewNiqqud } from './brokerOutreachPolicy';

const outbound=vi.hoisted(()=>vi.fn());
const context=vi.hoisted(()=>({firstName:'דנה',gender:'female' as string|null,hasLoggedIn:true,draftCount:2,propertyContext:'הרצל, תל אביב',facts:'saved drafts',system:'Rita'}));
vi.mock('./ritaVoiceOutbound.server',()=>({startRitaOutboundCall:outbound}));
vi.mock('./brokerRitaContext.server',()=>({loadBrokerRitaContext:async()=>context,generateBrokerRitaScript:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();context.gender='female';context.hasLoggedIn=true;});

function client(profilePhone='972500000034') {
  const journey={broker_id:'broker',enabled:true,interested_at:new Date().toISOString(),opted_out_at:null,voice_status:'pending',outreach_channel:'whatsapp',created_by:'sender',voice_message_id:null as string|null,first_otp_login_at:null as string|null,call_due_at:new Date().toISOString(),call_status:'scheduling'};
  const updates:Record<string,unknown>[]=[];let initialEvent:Record<string,unknown>|null=null;
  const admin={rpc:vi.fn(async(name:string)=>({data:name==='claim_rita_ordered_send'?{claimed:true}:name==='get_public_platform_settings'?[{platform_mode:'brokers_only'}]:name==='claim_visitor_whatsapp_message'?'claimed':name==='claim_rita_broker_demo'?{...journey,call_phone:'972500000034'}:true,error:null})),from:(table:string)=>{
    const q:Record<string,unknown>={};let selected='';
    for(const method of ['select','eq','is','order','limit','lt','in'])q[method]=()=>q;
    q['select']=(value:string)=>{selected=value;return q;};
    q['update']=(v:Record<string,unknown>)=>{updates.push(v);if(table==='broker_outreach_journeys')Object.assign(journey,v);return q;};
    q['insert']=async(v:Record<string,unknown>)=>{if(table==='broker_outreach_events'&&v['kind']==='initial_reply_accepted')initialEvent=v;return {error:null};};
    q['single']=async()=>({data:table==='profiles'?{full_name:'דנה כהן',gender:'female',email:null,phone:profilePhone}:table==='broker_whatsapp_contacts'?{whatsapp_phone:'972500000034'}:journey,error:null});
    q['maybeSingle']=async()=>({data:table==='admin_broker_onboarding'?{invitation_link_token:'11111111-1111-4111-8111-111111111111'}:table==='broker_outreach_events'?(selected==='kind'?{kind:'voice_requested'}:initialEvent):journey,error:null});
    q['then']=(resolve:(v:unknown)=>void)=>resolve({data:table==='wa_providers'?[{config:{display_phone_number:'972537983832',phone_number_id:'official',access_token:'test',api_version:'v25.0'}}]:null,error:null});
    return q;
  },storage:{from:()=>({download:async()=>({data:new Blob([new Uint8Array(2048)],{type:'audio/mpeg'}),error:null}),upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:'https://storage.example/storage/v1/object/sign/ivr-audio/sender/test.mp3'},error:null})})}};
  return {admin,journey,updates};
}

describe('invited WhatsApp reply → verified login → voice → accepted demo',()=>{
  it.each([
    {gender:'male',loggedIn:false},{gender:'female',loggedIn:false},{gender:null,loggedIn:false},
    {gender:'male',loggedIn:true},{gender:'female',loggedIn:true},{gender:null,loggedIn:true},
  ])('selects matching text, post-login TTS and call for gender $gender, logged in $loggedIn',async({gender,loggedIn})=>{
    context.gender=gender;context.hasLoggedIn=true;
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const steps:string[]=[];const written:Record<string,unknown>[]=[];let speech:Record<string,unknown>={};
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/media'))return Response.json({id:'hosted-audio'});
      const body=JSON.parse(String(init?.body)) as Record<string,unknown>;
      if(url.includes('/text-to-speech/')){steps.push('generate');speech=body;return Response.json({audio_base64:btoa('a'.repeat(320000)),alignment:{characters:Array.from(String(body['text'])),character_end_times_seconds:[20]}});}
      if(body['type']==='audio'){steps.push('audio');return Response.json({messages:[{id:'voice-id'}]});}
      steps.push(body['image_url']?'image':'text');written.push(body);return Response.json({success:true,message_id:body['image_url']?'image-id':'text-id'});
    }));
    const {admin,journey,updates}=client('972500000099');
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000034',messageId:'inbound-id',text:'שלום'});
    expect(steps).toEqual(['image','text']);
    expect(written[0]?.['image_url']).toBe('https://toraff.co.il/og-brokers.png?v=20261130');
    expect(written[0]).not.toHaveProperty('caption');
    const actualText=String(written[1]?.['message']);
    const shortLink='https://toraff.co.il/i/11111111-1111-4111-8111-111111111111';
    expect(actualText).toBe(brokerPostInviteText('דנה',gender,2,shortLink,true,true));
    expect(actualText).toContain(shortLink);
    expect(actualText).not.toContain('מיד מצרפת');
    journey.first_otp_login_at=new Date().toISOString();
    await sendBrokerVoice(admin as never,'broker');
    expect(steps).toEqual(['image','text','generate','audio','text']);
    expect(speech['text']).toBe(brokerVoiceIntro('דנה',gender,2,context.propertyContext,true,true));
    expect(stripHebrewNiqqud(String(speech['text']))).toBe(speech['text']);
    expect(updates.some(update=>'phone' in update||'whatsapp_phone' in update||'otp_verified_phone' in update)).toBe(false);
    expect(outbound).not.toHaveBeenCalled();
    if(!loggedIn)journey.first_otp_login_at=null;
    context.hasLoggedIn=loggedIn;
    outbound.mockResolvedValue({conversation_id:'demo-id'});
    await dispatchBrokerDemo(admin as never,'broker');
    const call=outbound.mock.calls[0]?.[0];
    expect(call?.brokerStage).toBe(loggedIn?'onboarded_welcome':undefined);
    const expected=loggedIn?shortBrokerDemoCall('דנה',gender):invitedBrokerDemoCall('דנה',gender,2);
    expect(call?.rawInput.instructions).toBe(expected.prompt.slice(0,1500));
  });

  it('sends the login text on interest, then only Rita audio after OTP login',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const steps:string[]=[];
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
      if(url.endsWith('/media'))return Response.json({id:'hosted-audio'});
      const body=JSON.parse(String(init?.body)) as Record<string,unknown>;
      if(url.includes('/text-to-speech/')){steps.push('generate_voice');return Response.json({audio_base64:btoa('a'.repeat(320000)),alignment:{characters:Array.from(String(body['text'])),character_end_times_seconds:[20]}});}
      if(body['type']==='audio'){steps.push('send_voice');return Response.json({messages:[{id:'voice-id'}]});}
      steps.push(body['image_url']?'send_image':'send_login_link');return Response.json({success:true,message_id:body['image_url']?'image-id':'text-id'});
    }));
    const {admin,journey,updates}=client();
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000034',messageId:'inbound-id',text:'אשמח לשמוע'});
    expect(steps).toEqual(['send_image','send_login_link']);
    journey.first_otp_login_at=new Date().toISOString();
    await sendBrokerVoice(admin as never,'broker');
    expect(steps).toEqual(['send_image','send_login_link','generate_voice','send_voice','send_login_link']);
    expect(journey.voice_status).toBe('accepted');expect(journey.voice_message_id).toBe('voice-id');
    expect(updates).toContainEqual({reply:expect.not.stringContaining('מיד מצרפת'),state:'sent'});
    await sendBrokerVoice(admin as never,'broker');
    expect(steps).toHaveLength(5);
    expect(acceptsInvitedBrokerCall('כן',true)).toBe(true);
    outbound.mockResolvedValue({conversation_id:'demo-id'});
    expect(await dispatchBrokerDemo(admin as never,'broker')).toEqual({dispatched:true});
    expect(outbound.mock.calls[0]?.[0]?.rawInput.call_role).toBe('broker_invite');
  });

  it('uses the same short CTA for the one-time follow-up',async()=>{
    vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const link='https://toraff.co.il/i/11111111-1111-4111-8111-111111111111';
    const admin={rpc:vi.fn(async(name:string)=>({data:name==='claim_import_invitation_followup'?{phone:'972500000034',full_name:'דנה',gender:'female',created_by:'sender',invitation_link_token:'11111111-1111-4111-8111-111111111111'}:true,error:null}))};
    let sent:Record<string,unknown>={};
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{sent=JSON.parse(String(init?.body)) as Record<string,unknown>;return Response.json({success:true,message_id:'followup-id'});}));
    expect(await sendBrokerFollowup(admin as never,'broker')).toEqual({handled:true,sent:true,message_id:'followup-id'});
    expect(sent['message']).not.toContain('https://');
    expect(sent['cta_url']).toBe(link);expect(sent['cta_label']).toBe('כניסה לחשבון בחינם');
  });

  it('does not send an initial reply or audio to a different personal number',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const {admin,journey}=client();
    await expect(sendBrokerVoice(admin as never,'broker',{phone:'972500000099',messageId:'inbound-id',text:'כן'})).rejects.toThrow('מספר התשובה');
    expect(fetch).not.toHaveBeenCalled();expect(journey.voice_status).toBe('pending');
  });
});
