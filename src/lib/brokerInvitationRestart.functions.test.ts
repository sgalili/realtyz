import { expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{
  let validate:(input:unknown)=>unknown=(input)=>input;
  const chain={middleware:()=>chain,inputValidator:(fn:typeof validate)=>{validate=fn;return chain;},handler:(fn:(input:unknown)=>unknown)=>(input:{data:unknown;context:unknown})=>fn({...input,data:validate(input.data)})};
  return chain;
}}));
vi.mock('@/integrations/supabase/auth-middleware',()=>({requireSupabaseAuth:{}}));
import { restartBrokerInvitation } from './brokerInvitationRestart.functions';
const brokerId='00000000-0000-0000-0000-000000000034';
const requestId='00000000-0000-0000-0000-000000000035';
it('authorizes the actual signed-in caller and forwards the exact target and stable reset request',async()=>{
  const rpc=vi.fn().mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:{restarted:true},error:null});
  await expect(restartBrokerInvitation({data:{brokerId,requestId,confirmed:true},context:{userId:'caller',supabase:{rpc}}} as never)).resolves.toEqual({restarted:true});
  expect(rpc.mock.calls).toEqual([['has_role',{_user_id:'caller',_role:'super_admin'}],['restart_broker_invitation',{_broker:brokerId,_request:requestId}]]);
});
it('never resets for a caller without a server-verified Super Admin role',async()=>{
  const rpc=vi.fn().mockResolvedValue({data:false,error:null});
  await expect(restartBrokerInvitation({data:{brokerId,requestId,confirmed:true},context:{userId:'caller',supabase:{rpc}}} as never)).rejects.toBeInstanceOf(Error);
  expect(rpc).toHaveBeenCalledTimes(1);
});
it('requires explicit confirmation before any authorization or reset request',async()=>{
  const rpc=vi.fn();
  expect(()=>restartBrokerInvitation({data:{brokerId,requestId,confirmed:false},context:{userId:'caller',supabase:{rpc}}} as never)).toThrow();
  expect(rpc).not.toHaveBeenCalled();
});
it('does not misreport an unrelated reset failure as a license requirement',async()=>{
  const rpc=vi.fn().mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:null,error:{message:'managed_onboarding_required'}});
  await expect(restartBrokerInvitation({data:{brokerId,requestId,confirmed:true},context:{userId:'caller',supabase:{rpc}}} as never)).rejects.toThrow('לא נמצא מסלול הצטרפות מנוהל לחשבון הזה.');
});