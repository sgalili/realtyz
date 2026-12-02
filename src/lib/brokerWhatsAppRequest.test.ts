import { afterEach, expect, it, vi } from 'vitest';
import { brokerWhatsAppRequest, BrokerInvitationSkipped } from './brokerWhatsAppRequest';
const state=vi.hoisted(()=>({invoke:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke}}}));
afterEach(()=>{state.invoke.mockReset();vi.useRealTimers();});
it('treats lifecycle skips as a no-send outcome, never success or a retry', async () => {
  state.invoke.mockResolvedValue({ data: { success: false, status: 'skipped', code: 'already_active', reason: 'already active' }, error: null });
  await expect(brokerWhatsAppRequest('admin-broker-invitation', { action: 'send' })).rejects.toBeInstanceOf(BrokerInvitationSkipped);
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
it('retries status reads and returns the existing job unchanged', async()=>{
  vi.useFakeTimers();
  const data={job:{id:'job',status:'pending'},used_today:3};
  state.invoke.mockRejectedValueOnce(new TypeError('connection reset')).mockResolvedValueOnce({data,error:null});
  const result=brokerWhatsAppRequest('broker-whatsapp-worker',{action:'status',broker_id:'broker'});
  await vi.runAllTimersAsync();
  expect(await result).toBe(data);expect(state.invoke).toHaveBeenCalledTimes(2);
});
it('bounds exhausted status retries and emits a sanitized error', async()=>{
  vi.useFakeTimers();state.invoke.mockRejectedValue(new TypeError('connection reset 127.0.0.1:443'));
  const result=brokerWhatsAppRequest('broker-whatsapp-worker',{action:'status'}).catch(error=>error);
  await vi.runAllTimersAsync();
  expect(state.invoke).toHaveBeenCalledTimes(3);expect((await result).message).not.toMatch(/connection reset|127\.0\.0\.1|443/);
});
it('defers an exhausted scanner deadline to the next poll instead of replaying long reads', async()=>{
  state.invoke.mockResolvedValue({data:null,error:{context:new Response(JSON.stringify({error:'החיבור לשירות נקטע זמנית. נסו שוב בעוד רגע.',retryable:true,code:'scanner_request_deadline'}),{status:503})}});
  await expect(brokerWhatsAppRequest('broker-whatsapp-scanner',{action:'status'})).rejects.toBeInstanceOf(Error);
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
it.each(['enqueue','save_contact','start_batch','enqueue_missing','resume','send','register','save_text'])('never replays a %s mutation on a network error',async(action)=>{
  state.invoke.mockRejectedValue(new TypeError('connection reset'));
  await expect(brokerWhatsAppRequest('broker-whatsapp-worker',{action})).rejects.toBeInstanceOf(Error);
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
it.each(['list','history','imports'])('retries the read-only %s view without changing its saved rows',async(action)=>{
  vi.useFakeTimers();const data={items:[{id:'settled',status:'sent'}]};
  state.invoke.mockRejectedValueOnce(new TypeError('connection reset')).mockResolvedValueOnce({data});
  const work=brokerWhatsAppRequest('admin-broker-contact',{action});await vi.runAllTimersAsync();
  expect(await work).toBe(data);expect(state.invoke).toHaveBeenCalledTimes(2);
});