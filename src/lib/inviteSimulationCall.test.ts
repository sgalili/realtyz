import { afterEach, describe, expect, it, vi } from 'vitest';
import { startRitaOutboundCall } from './ritaVoiceOutbound.server';
const owner='00000000-0000-0000-0000-000000000034';
const run=new Date().toISOString();
function fixture(role=true,voice=true,consent=true,alternative=false){
  const saved:Record<string,unknown>[]=[];
  const admin={from:(table:string)=>{
    const q:Record<string,unknown>={};
    let flow='';
    for(const method of ['select','gt','update'])q[method]=()=>q;
    q['eq']=(key:string,value:string)=>{if(key==='flow_key')flow=value;return q;};
    q['insert']=(v:Record<string,unknown>)=>{saved.push(v);return q;};
    const data=table==='user_roles'?(role?{user_id:owner}:null):table==='invite_simulation_runs'?{voice_status:voice?'accepted':'armed',voice_message_id:voice?'voice-id':null,armed_at:run}:table==='rita_ordered_whatsapp_sends'?(consent?{flow_key:'consent'}:null):table==='profiles'?{full_name:'דנה כהן',phone:'972500000034',gender:'female'}:table==='white_label_settings'?{agency_name:'משרד'}:table==='rita_voice_runtime'?{agent_id:'agent',agent_phone_number_id:'line'}:table==='rita_call_contexts'?{id:'context'}:null;
    q['single']=q['maybeSingle']=async()=>({data:table==='rita_ordered_whatsapp_sends'&&flow.startsWith('simulation-alternative:')?(alternative?{provider_message_id:'alternative-offer'}:null):data,error:null});q['then']=(resolve:(value:unknown)=>void)=>resolve({data,error:null});return q;
  }};
  return {admin:admin as never,saved};
}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('own-account post-voice simulation call',()=>{
  it('allows a declined-recording alternative with a persisted offer and separate dialing confirmation',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>Response.json(url.endsWith('/user/subscription')?{character_count:0,character_limit:1000,can_extend_character_limit:false}:{success:true,conversation_id:'alternative-call'})));
    const {admin}=fixture(true,false,true,true);
    const result=await startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,simulationRun:run,brokerStage:'onboarded_welcome',rawInput:{workspace_owner_id:owner,phone_number:'972500000034',call_role:'broker_invite',record_call:false}});
    expect(result.conversation_id).toBe('alternative-call');
  });
  it('never treats a recording refusal alone as dialing consent',async()=>{
    const {admin}=fixture(true,false,false,true);const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    await expect(startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,simulationRun:run,rawInput:{workspace_owner_id:owner,phone_number:'972500000034',call_role:'broker_invite'}})).rejects.toThrow('Simulation requires');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('uses existing admin identity, saved gender and welcome stage without creating a broker',async()=>{
    vi.stubEnv('ELEVENLABS_API_KEY','test');
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>Response.json(url.endsWith('/user/subscription')?{character_count:0,character_limit:1000,can_extend_character_limit:false}:{success:true,conversation_id:'simulation-call'})));
    const {admin,saved}=fixture();
    const result=await startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,simulationRun:run,brokerStage:'onboarded_welcome',rawInput:{workspace_owner_id:owner,phone_number:'972500000034',call_role:'broker_invite',record_call:false}});
    expect(result.dynamic_variables.gender).toBe('female');expect(result.dynamic_variables.broker_stage).toBe('onboarded_welcome');expect(saved).toHaveLength(1);expect(saved[0]?.['workspace_owner_id']).toBe(owner);expect(saved[0]?.['lead_id']).toBeNull();
  });
  it.each([{role:false,voice:true,consent:true},{role:true,voice:false,consent:true},{role:true,voice:true,consent:false}])('requires server role, accepted voice and explicit consent: %j',async({role,voice,consent})=>{
    const {admin,saved}=fixture(role,voice,consent);const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    await expect(startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,simulationRun:run,rawInput:{workspace_owner_id:owner,phone_number:'972500000034',call_role:'broker_invite'}})).rejects.toThrow('Simulation requires');
    expect(fetch).not.toHaveBeenCalled();expect(saved).toEqual([]);
  });
  it('rejects a different requested number before dialing',async()=>{
    const {admin}=fixture();const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    await expect(startRitaOutboundCall({admin,userClient:admin,userId:null,service:true,simulationRun:run,rawInput:{workspace_owner_id:owner,phone_number:'972500000099',call_role:'broker_invite'}})).rejects.toThrow('Simulation requires');expect(fetch).not.toHaveBeenCalled();
  });
});