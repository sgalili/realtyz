import { afterEach, expect, it, vi } from 'vitest';
import { brokerWhatsAppRequest, BrokerInvitationSkipped, BrokerInvitationUnresolved } from './brokerWhatsAppRequest';
const state=vi.hoisted(()=>({invoke:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke},auth:{getSession:async()=>({data:{session:{user:{id:'admin'},access_token:'test-session'}}})}}}));
afterEach(()=>{state.invoke.mockReset();vi.useRealTimers();});
it('treats lifecycle skips as a no-send outcome, never success or a retry', async () => {
  state.invoke.mockResolvedValue({ data: { success: false, status: 'skipped', code: 'already_active', reason: 'already active' }, error: null });
  await expect(brokerWhatsAppRequest('admin-broker-invitation', { action: 'send' })).rejects.toBeInstanceOf(BrokerInvitationSkipped);
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
it('recovers concurrent acceptance with a status read, never a second send', async () => {
  state.invoke.mockResolvedValueOnce({ data: { success: false, status: 'unresolved' }, error: null })
    .mockResolvedValueOnce({ data: { success: true, status: 'accepted', message_id: 'wamid.saved' }, error: null });
  await expect(brokerWhatsAppRequest('admin-broker-invitation', { action: 'send', broker_id: 'broker', request_id: 'request' })).resolves.toMatchObject({ success: true, message_id: 'wamid.saved' });
  expect(state.invoke.mock.calls.map(([, options]) => options.body.action)).toEqual(['send', 'send_status']);
  expect(state.invoke).toHaveBeenLastCalledWith('admin-broker-invitation', { body: { action: 'send_status', broker_id: 'broker', request_id: 'request' } });
});
it.each([null, { message: 'status read failed' }])('blocks unresolved requests even when the status read fails: %s', error => {
  state.invoke.mockResolvedValueOnce({ data: { success: false, status: 'unresolved', reason: 'בדקו היסטוריה' }, error: null })
    .mockResolvedValueOnce({ data: { success: false, status: 'unresolved' }, error });
  return expect(brokerWhatsAppRequest('admin-broker-invitation', { action: 'send', broker_id: 'broker', request_id: 'request' })).rejects.toBeInstanceOf(BrokerInvitationUnresolved)
    .then(() => expect(state.invoke.mock.calls.map(([, options]) => options.body.action)).toEqual(['send', 'send_status']));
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
it('shares concurrent identical contact reads but fetches fresh data after completion', async () => {
  let finish: ((value: unknown) => void) | undefined;
  state.invoke.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const first = brokerWhatsAppRequest('admin-broker-contact', { action: 'list' });
  const second = brokerWhatsAppRequest('admin-broker-contact', { action: 'list' });
  await Promise.resolve();
  expect(state.invoke).toHaveBeenCalledTimes(1);
  finish?.({ data: { brokers: ['saved'] }, error: null });
  expect(await first).toEqual({ brokers: ['saved'] });
  expect(await second).toEqual({ brokers: ['saved'] });
  state.invoke.mockResolvedValueOnce({ data: { brokers: ['fresh'] }, error: null });
  expect(await brokerWhatsAppRequest('admin-broker-contact', { action: 'list' })).toEqual({ brokers: ['fresh'] });
  expect(state.invoke).toHaveBeenCalledTimes(2);
});