import { describe, expect, it } from 'vitest';
import { registryTargets } from '../../supabase/functions/_shared/brokerRegistryTargets';
function fixture(count = 8, fail = '') {
 const ids = Array.from({length:count},(_,i)=>`broker-${i}`);
 const calls: string[] = [];
 const rows: Record<string, Record<string, unknown>[]> = {
  admin_broker_onboarding: ids.map(user_id=>({user_id, imported_license_number:'123', import_source:'yad2',first_login_at:null,first_invitation_at:null,email_invited_at:null,invitation_message_id:null})),
  profiles: [], broker_license_verifications: [], admin_approved_broker_licenses: [], user_roles: [], broker_registry_no_matches: [],
 };
 const pending = [...ids];
 function query(table:string) {
  calls.push(table); let result = [...(rows[table] ?? [])]; let bounds: [number,number] | null=null;
  const q = {
   select:()=>q,order:()=>q,abortSignal:()=>q,
   not:(key:string,_op:string,value:unknown)=>{result=result.filter(r=>r[key]!==value);return q;},
   is:(key:string,value:unknown)=>{result=result.filter(r=>r[key]===value);return q;},
   eq:(key:string,value:unknown)=>{result=result.filter(r=>r[key]===value);return q;},
   in:(key:string,values:string[])=>{result=result.filter(r=>values.includes(String(r[key])));return q;},
   range:(f:number,t:number)=>{bounds=[f,t];return q;},
   then:(resolve:(v:{data:unknown[];error:Error|null})=>unknown)=>Promise.resolve(resolve({data:bounds ? result.slice(bounds[0],bounds[1]+1) : result,error:table===fail?Error('unavailable'):null})),
  }; return q;
 }
 return {ids,rows,pending,calls,admin:{from:query,rpc:(name:string)=>{
  calls.push(name);let from=0,to=999;
  const q={range:(f:number,t:number)=>{from=f;to=t;return q;},abortSignal:()=>q,then:(resolve:(v:{data:string[];error:null})=>unknown)=>Promise.resolve(resolve({data:pending.slice(from,to+1),error:null}))};return q;
 }}};
}
describe('registry start uses exact red waiting eligibility without contact enrichment',()=>{
 it('reads all pages and does not depend on slow inventory or contact data',async()=>{
  const f=fixture(1325);expect(await registryTargets(f.admin)).toEqual(f.ids);
  expect(f.calls).not.toContain('imported_account_inventory_counts');expect(f.calls).not.toContain('broker_whatsapp_contacts');
 });
 it('excludes invited, logged-in, ineligible, developers, verified and locked profiles',async()=>{
  const f=fixture();const a=f.rows['admin_broker_onboarding'];if(!a)throw Error('missing fixture');
  const r0=a[0],r1=a[1];if(!r0||!r1)throw Error('missing rows');r0['first_invitation_at']='today';r1['first_login_at']='today';f.pending.splice(2,1);
  f.rows['user_roles']=[{user_id:'broker-3',role:'developer'}];f.rows['broker_license_verifications']=[{user_id:'broker-4',verified_at:'today'}];f.rows['profiles']=[{id:'broker-5',locked_broker_name:'Verified'}];
  expect(await registryTargets(f.admin)).toEqual(['broker-6','broker-7']);
 });
 it('excludes no-match only for the current exact license and preserves changed-license eligibility',async()=>{
  const f=fixture(2);f.rows['broker_registry_no_matches']=[{broker_id:'broker-0',license_number:'123'},{broker_id:'broker-1',license_number:'123'}];f.rows['profiles']=[{id:'broker-1',broker_license_number:'456'}];
  expect(await registryTargets(f.admin)).toEqual(['broker-1']);
 });
 it('fails closed when an eligibility read fails rather than starting a partial list',async()=>{
  const f=fixture(8,'admin_broker_onboarding');
  await expect(registryTargets(f.admin)).rejects.toThrow('unavailable');
 });
});
