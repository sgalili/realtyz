import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendBrokerVoice, dispatchBrokerDemo } from './brokerOutreach.server';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';
import { brokerPostInviteText, brokerVoiceIntro, invitedBrokerDemoCall, shortBrokerDemoCall } from './brokerOutreachPolicy';

const outbound=vi.hoisted(()=>vi.fn());
const context=vi.hoisted(()=>({firstName:'דנה',gender:'female' as string|null,hasLoggedIn:false,draftCount:2,propertyContext:'הרצל, תל אביב',facts:'saved drafts',system:'Rita'}));
vi.mock('./ritaVoiceOutbound.server',()=>({startRitaOutboundCall:outbound}));
vi.mock('./brokerRitaContext.server',()=>({loadBrokerRitaContext:async()=>context,generateBrokerRitaScript:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();context.gender='female';context.hasLoggedIn=false;});

function client(profilePhone='972500000034') {
  const journey={broker_id:'broker',enabled:true,interested_at:new Date().toISOString(),opted_out_at:null,voice_status:'pending',outreach_channel:'whatsapp',created_by:'sender',voice_message_id:null as string|null,first_otp_login_at:null,call_due_at:new Date().toISOString()};
  const updates:Record<string,unknown>[]=[];
  const admin={rpc:vi.fn(async(name:string)=>({data:name==='claim_visitor_whatsapp_message'?'claimed':{...journey,call_phone:'972500000034'},error:null})),from:(table:string)=>{
    const q:Record<string,unknown>={};
    for(const method of ['select','eq','is','order','limit'])q[method]=()=>q;
    q['update']=(v:Record<string,unknown>)=>{updates.push(v);if(table==='broker_outreach_journeys')Object.assign(journey,v);return q;};
    q['insert']=async()=>({error:null});
    q['single']=async()=>({data:table==='profiles'?{full_name:'דנה כהן',gender:'female',email:null,phone:profilePhone}:table==='broker_whatsapp_contacts'?{whatsapp_phone:'972500000034'}:journey,error:null});
    q['maybeSingle']=async()=>({data:table==='admin_broker_onboarding'?{invitation_link_token:'token'}:journey,error:null});
    q['then']=(resolve:(v:unknown)=>void)=>resolve({data:table==='wa_providers'?[{config:{display_phone_number:'972537983832',phone_number_id:'official',access_token:'test',api_version:'v25.0'}}]:null,error:null});
    return q;
  },storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:'https://storage.example/storage/v1/object/sign/ivr-audio/sender/test.mp3'},error:null})})}};
  return {admin,journey,updates};
}

describe('invited WhatsApp reply → voice → accepted demo',()=>{
  it.each([
    {gender:'male',loggedIn:false},{gender:'female',loggedIn:false},{gender:null,loggedIn:false},
    {gender:'male',loggedIn:true},{gender:'female',loggedIn:true},{gender:null,loggedIn:true},
  ])('selects matching text, TTS and call for gender $gender, logged in $loggedIn',async({gender,loggedIn})=>{
    context.gender=gender;context.hasLoggedIn=loggedIn;
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const steps:string[]=[];const written:Record<string,unknown>[]=[];let speech:Record<string,unknown>={};
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
      const body=JSON.parse(String(init?.body)) as Record<string,unknown>;
      if(url.includes('/text-to-speech/')){steps.push('generate');speech=body;return new Response(new Uint8Array([1,2,3]));}
      if(body['type']==='audio'){steps.push('audio');return Response.json({messages:[{id:'voice-id'}]});}
      steps.push('text');written.push(body);return Response.json({success:true,message_id:'text-id'});
    }));
    const {admin,updates}=client('972500000099');
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000034',messageId:'inbound-id',text:'שלום'});
    expect(steps).toEqual(['text','generate','audio','text']);
    const link='https://toraff.co.il/invite?broker=broker&token=token';
    // Compare selected templates, not fixed marketing copy.
    const actualText=String(written[0]?.['message']);
    const actualLink=actualText.match(/https:\/\/[^\s]+/)?.[0];
    expect(actualLink).toBeDefined();
    expect(actualText).toBe(brokerPostInviteText('דנה',gender,2,actualLink??link,true));
    expect(speech['text']).toBe(brokerVoiceIntro('דנה',gender,2,context.propertyContext,true,loggedIn));
    expect(updates.some(update=>'phone' in update||'whatsapp_phone' in update||'otp_verified_phone' in update)).toBe(false);
    // No call is dispatched merely because a voice offer was accepted by the provider.
    expect(outbound).not.toHaveBeenCalled();
    outbound.mockResolvedValue({conversation_id:'demo-id'});
    await dispatchBrokerDemo(admin as never,'broker');
    const call=outbound.mock.calls[0]?.[0];
    expect(call?.brokerStage).toBe(loggedIn?'onboarded_welcome':undefined);
    const expected=loggedIn?shortBrokerDemoCall('דנה',gender):invitedBrokerDemoCall('דנה',gender,2);
    expect(call?.rawInput.instructions).toBe(expected.prompt.slice(0,1500));
  });
  it('sends text first, generates Rita audio immediately, then sends it and selects the pre-login call',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const steps:string[]=[];
    vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
      const body=JSON.parse(String(init?.body)) as Record<string,unknown>;
      if(url.includes('/text-to-speech/')){steps.push('generate_voice');return new Response(new Uint8Array([1,2,3]));}
      if(body['type']==='audio'){steps.push('send_voice');return Response.json({messages:[{id:'voice-id'}]});}
      steps.push(steps.length?'send_login_link':'send_initial_reply');
      return Response.json({success:true,message_id:'text-id'});
    }));
    const {admin,journey,updates}=client();
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000034',messageId:'inbound-id',text:'אשמח לשמוע'});
    expect(steps).toEqual(['send_initial_reply','generate_voice','send_voice','send_login_link']);
    expect(journey.voice_status).toBe('accepted');
    expect(journey.voice_message_id).toBe('voice-id');
    expect(updates).toContainEqual({state:'sent'});
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000034',messageId:'inbound-id',text:'אשמח לשמוע'});
    expect(steps).toHaveLength(4);
    expect(acceptsInvitedBrokerCall('כן',true)).toBe(true);
    outbound.mockResolvedValue({conversation_id:'demo-id'});
    expect(await dispatchBrokerDemo(admin as never,'broker')).toEqual({dispatched:true});
    const call=outbound.mock.calls[0]?.[0];
    expect(call?.rawInput.call_role).toBe('broker_invite');
    expect(call?.rawInput.phone_number).toBe('972500000034');
    expect(call?.brokerStage).toBeUndefined();
  });
  it('does not send an initial reply or audio to a different personal number',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const {admin,journey}=client();
    await sendBrokerVoice(admin as never,'broker',{phone:'972500000099',messageId:'inbound-id',text:'כן'});
    expect(fetch).not.toHaveBeenCalled();
    expect(journey.voice_status).toBe('needs_review');
  });
});