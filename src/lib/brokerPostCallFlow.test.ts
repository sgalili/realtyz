import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendBrokerPostCall } from './brokerOutreach.server';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
function fixture(eligible:boolean,simulation=false){
  const records=new Map<string,Record<string,unknown>>();
  const admin={rpc:async(_name:string,input:Record<string,unknown>)=>{
    const key=String(input['_step']);const existing=records.get(key);
    if(existing)return {data:{...existing,claimed:false},error:null};
    records.set(key,{status:'sending'});return {data:{claimed:true},error:null};
  },from:(table:string)=>{
    let values:Record<string,unknown>={};let step='';
    const filters:Record<string,string>={};
    const q:Record<string,unknown>={};
    for(const method of ['select','like','in'])q[method]=()=>q;
    q['eq']=(column:string,value:string)=>{filters[column]=value;if(column==='step')step=value;return q;};
    q['update']=(v:Record<string,unknown>)=>{values=v;return q;};
    const data=()=>table==='profiles'?{gender:simulation?'male':'female'}:table==='user_roles'&&simulation?{user_id:'broker'}:table==='rita_ordered_whatsapp_sends'&&simulation&&(!filters['provider_message_id']||filters['provider_message_id']==='conversation')&&filters['phone']==='972500000034'?{workspace_owner_id:'broker'}:table==='broker_outreach_journeys'&&eligible?{created_by:'sender',call_provider_id:'conversation',enabled:true,opted_out_at:null}:null;
    q['single']=q['maybeSingle']=async()=>({data:data(),error:null});
    q['then']=(resolve:(value:unknown)=>void)=>{if(table==='rita_ordered_whatsapp_sends')records.set(step,values);resolve({data,error:null});};
    return q;
  }};
  return admin;
}
describe('completed broker demo follow-up',()=>{
  const context={workspace_owner_id:'broker',lead_phone:'+972500000034',conversation_id:'conversation',dynamic_variables:{gender:'female'}};
  it('sends two separate text messages to the stored call phone, once per conversation',async()=>{
    vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const sent:Record<string,unknown>[]=[];
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{sent.push(JSON.parse(String(init?.body)));return Response.json({success:true,message_id:`follow-${sent.length}`});}));
    const admin=fixture(true);
    await sendBrokerPostCall(admin as never,context);await sendBrokerPostCall(admin as never,context);
    expect(sent).toHaveLength(2);
    for(const payload of sent){expect(payload['phone_number']).toBe('972500000034');expect(payload['tenant_id']).toBe('sender');expect(typeof payload['message']).toBe('string');expect(payload).not.toHaveProperty('image_url');}
  });
  it('sends nothing without an eligible stored broker journey or simulation call',async()=>{
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    await sendBrokerPostCall(fixture(false) as never,context);expect(fetch).not.toHaveBeenCalled();
  });
  it('sends a rehearsal follow-up without a journey even when simulation_run metadata is missing, using exact stored call proof',async()=>{
    vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
    const sent:Record<string,unknown>[]=[];
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{sent.push(JSON.parse(String(init?.body)));return Response.json({success:true,message_id:`follow-${sent.length}`});}));
    expect(await sendBrokerPostCall(fixture(false,true) as never,{...context,dynamic_variables:{gender:'male'}})).toBe(true);
    expect(sent).toHaveLength(2);expect(sent[0]?.['tenant_id']).toBe('broker');expect(sent[0]?.['phone_number']).toBe('972500000034');
  });
  it('never borrows another rehearsal call when metadata is missing',async()=>{
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    expect(await sendBrokerPostCall(fixture(false,true) as never,{...context,conversation_id:'unrelated-call'})).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});