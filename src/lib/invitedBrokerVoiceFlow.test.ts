import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendBrokerVoice, dispatchBrokerDemo } from './brokerOutreach.server';
import { acceptsInvitedBrokerCall } from './invitedBrokerPolicy';

const outbound=vi.hoisted(()=>vi.fn());
vi.mock('./ritaVoiceOutbound.server',()=>({startRitaOutboundCall:outbound}));
vi.mock('./brokerRitaContext.server',()=>({loadBrokerRitaContext:async()=>({firstName:'דנה',gender:'female',draftCount:2,propertyContext:'הרצל, תל אביב',facts:'saved drafts',system:'Rita'}),generateBrokerRitaScript:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();});

function client() {
  const journey={broker_id:'broker',enabled:true,interested_at:new Date().toISOString(),opted_out_at:null,voice_status:'pending',outreach_channel:'whatsapp',created_by:'sender',voice_message_id:null as string|null,first_otp_login_at:null,call_due_at:new Date().toISOString()};
  const updates:Record<string,unknown>[]=[];
  const admin={rpc:vi.fn(async(name:string)=>({data:name==='claim_visitor_whatsapp_message'?'claimed':{...journey,call_phone:'972500000034'},error:null})),from:(table:string)=>{
    const q:Record<string,unknown>={};
    for(const method of ['select','eq','is','order','limit'])q[method]=()=>q;
    q['update']=(v:Record<string,unknown>)=>{updates.push(v);if(table==='broker_outreach_journeys')Object.assign(journey,v);return q;};
    q['insert']=async()=>({error:null});
    q['single']=async()=>({data:table==='profiles'?{full_name:'דנה כהן',gender:'female',email:null,phone:'972500000034'}:table==='broker_whatsapp_contacts'?{whatsapp_phone:'972500000034'}:journey,error:null});
    q['maybeSingle']=async()=>({data:table==='admin_broker_onboarding'?{invitation_link_token:'token'}:journey,error:null});
    q['then']=(resolve:(v:unknown)=>void)=>resolve({data:table==='wa_providers'?[{config:{display_phone_number:'972537983832',phone_number_id:'official',access_token:'test',api_version:'v25.0'}}]:null,error:null});
    return q;
  },storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:'https://storage.example/storage/v1/object/sign/ivr-audio/sender/test.mp3'},error:null})})}};
  return {admin,journey,updates};
}

describe('invited WhatsApp reply → voice → accepted demo',()=>{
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