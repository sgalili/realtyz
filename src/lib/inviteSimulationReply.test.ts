import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleInviteSimulationReply } from './brokerOutreach.server';
const context = vi.hoisted(() => ({ firstName:'דנה', gender:'female', draftCount:2 }));
vi.mock('./brokerRitaContext.server',()=>({loadBrokerRitaContext:async()=>context,generateBrokerRitaScript:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
function fixture(role:boolean, armed:boolean, profileCount=1) {
 const updates: string[] = [];
 const admin = { rpc:vi.fn(async(name:string)=>({data:name==='claim_rita_ordered_send'?{claimed:true}:name==='get_public_platform_settings'?[{platform_mode:'brokers_only'}]:'claimed',error:null})), from:(table:string)=>{
  const q:Record<string,unknown>={};
  for(const method of ['select','eq','gt','limit','in'])q[method]=()=>q;
  q['update']=()=>{updates.push(table);return q;};
  q['insert']=async()=>({error:null});
  const value=()=>({error:null,data:table==='profiles'?Array.from({length:profileCount},()=>({id:'admin',phone:'972500000034'})):table==='user_roles'?(role?{user_id:'admin'}:null):table==='invite_simulation_runs'?(armed?{user_id:'admin',voice_status:'armed'}:null):null});
  q['maybeSingle']=async()=>value();q['then']=(resolve:(value:unknown)=>void)=>resolve(value());
  return q;
 }};
 return {admin,updates};
}
describe('existing-account rehearsal authorization',()=>{
 it.each([{role:false,armed:true,count:1},{role:true,armed:false,count:1},{role:true,armed:true,count:2}])('does not send without unique account, admin role and armed run: %j',async({role,armed,count})=>{
  const {admin,updates}=fixture(role,armed,count);const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'incoming',text:'כן'})).toEqual({handled:false});
  expect(fetch).not.toHaveBeenCalled();expect(updates).toEqual([]);
 });
 it('responds to the initiating number without creating a broker or changing identity',async()=>{
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
  const {admin,updates}=fixture(true,true);let body:Record<string,unknown>={};
  vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{body=JSON.parse(String(init?.body));return Response.json({success:true,message_id:'reply-id'});}));
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'incoming',text:'היי ריטה'})).toEqual({handled:true});
  expect(body['phone_number']).toBe('972500000034');expect(body['tenant_id']).toBe('admin');expect(body['visitor_reply_message_id']).toBe('incoming');
  expect(updates).toEqual(['rita_ordered_whatsapp_sends','rita_ordered_whatsapp_sends','visitor_whatsapp_messages']);
 });
});
