import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleInviteSimulationReply } from './brokerOutreach.server';
const context = vi.hoisted(() => ({ firstName:'דנה', gender:'female', draftCount:2 }));
vi.mock('./brokerRitaContext.server',()=>({loadBrokerRitaContext:async()=>context,generateBrokerRitaScript:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
function fixture(role:boolean, armed:boolean, profileCount=1, status='armed') {
 const updates: string[] = [];
 const admin = { rpc:vi.fn(async(name:string)=>({data:name==='claim_rita_ordered_send'?{claimed:true}:name==='get_public_platform_settings'?[{platform_mode:'brokers_only'}]:'claimed',error:null})), from:(table:string)=>{
  const q:Record<string,unknown>={};
  for(const method of ['select','eq','gt','limit','in','order'])q[method]=()=>q;
  q['update']=()=>{updates.push(table);return q;};
  q['insert']=async()=>({error:null});q['upsert']=async()=>({error:null});q['delete']=()=>q;
  const value=()=>({error:null,data:table==='profiles'?Array.from({length:profileCount},(_,i)=>({id:i?`other-${i}`:'admin',phone:'972500000034'})):table==='user_roles'?(role?[{user_id:'admin'}]:[]):table==='invite_simulation_runs'?(armed?[{user_id:'admin',armed_at:'2026-12-01T00:00:00Z',voice_status:status,voice_message_id:status==='accepted'?'voice':null}]:[]):null});
  q['maybeSingle']=async()=>value();q['then']=(resolve:(value:unknown)=>void)=>resolve(value());
  return q;
 }};
 return {admin,updates};
}
describe('existing-account rehearsal authorization',()=>{
 it.each([{role:false,armed:true,count:1},{role:true,armed:false,count:1}])('does not send without admin role and armed run: %j',async({role,armed,count})=>{
  const {admin,updates}=fixture(role,armed,count);const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'incoming',text:'כן'})).toEqual({handled:false});
  expect(fetch).not.toHaveBeenCalled();expect(updates).toEqual([]);
 });
 it('responds to the initiating number without creating a broker or changing identity',async()=>{
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
  const {admin,updates}=fixture(true,true);let body:Record<string,unknown>={};
  vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{body=JSON.parse(String(init?.body));return Response.json({success:true,message_id:'reply-id'});}));
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'incoming',text:'היי, כאן שי. אשמח לשמוע עוד על TORAFF'})).toEqual({handled:true});
  expect(body['phone_number']).toBe('972500000034');expect(body['tenant_id']).toBe('admin');expect(body['visitor_reply_message_id']).toBe('incoming');
  expect(updates).toEqual(['rita_ordered_whatsapp_sends','rita_ordered_whatsapp_sends','visitor_whatsapp_messages']);
 });
 it('routes a phone shared by duplicate accounts to the armed Super Admin run',async()=>{
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
  const {admin}=fixture(true,true,2);
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({success:true,message_id:'reply-id'})));
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'incoming',text:'היי ריטה'})).toEqual({handled:true});
 });
 it('answers any message after the voice note immediately in text instead of staying silent',async()=>{
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
  const {admin}=fixture(true,true,1,'accepted');let body:Record<string,unknown>={};
  vi.stubGlobal('fetch',vi.fn(async(_url:string,init?:RequestInit)=>{body=JSON.parse(String(init?.body));return Response.json({success:true,message_id:'ack-id'});}));
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'q1',text:'מה זה בדיוק?'})).toEqual({handled:true});
  expect(String(body['message'])).toContain('שיחת הדגמה');
 });
 it('a follow-up "כן" after the opening never repeats the opening and starts the voice note, even when audit logging fails',async()=>{
  vi.stubEnv('SUPABASE_URL','https://storage.example');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test');
  const {admin}=fixture(true,true);const base=admin.from;
  (admin as {from:(t:string)=>unknown}).from=(t:string)=>{const q=base(t) as Record<string,unknown>;if(t==='broker_outreach_events')q['insert']=async()=>({error:{message:'fk'}});return q;};
  const sent:Record<string,unknown>[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_u:string,init?:RequestInit)=>{if(init?.body&&typeof init.body==='string')sent.push(JSON.parse(init.body));return Response.json({success:true,message_id:'id'});}));
  expect(await handleInviteSimulationReply(admin as never,{phone:'972500000034',messageId:'yes',text:'כן'})).toEqual({handled:true});
  expect(sent.some(b=>'image_url' in b)).toBe(false);
  expect(sent.some(b=>String(b['message']??'').includes('simulate=invite'))).toBe(false);
 });
});
