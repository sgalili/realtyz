import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { authenticatedBrokerInvoke, brokerWhatsAppRequest, BrokerInvitationSkipped, BrokerInvitationUnresolved } from './brokerWhatsAppRequest';
const state=vi.hoisted(()=>({invoke:vi.fn(), getSession:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke},auth:{getSession:state.getSession}}}));
beforeEach(() => { state.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin' }, access_token: 'test-session' } }, error: null }); });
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
  expect(state.invoke).toHaveBeenLastCalledWith('admin-broker-invitation', { body: { action: 'send_status', broker_id: 'broker', request_id: 'request' }, headers: { Authorization: 'Bearer test-session' } });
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
  await vi.waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(1));
  expect(state.invoke).toHaveBeenCalledTimes(1);
  finish?.({ data: { brokers: ['saved'] }, error: null });
  expect(await first).toEqual({ brokers: ['saved'] });
  expect(await second).toEqual({ brokers: ['saved'] });
  state.invoke.mockResolvedValueOnce({ data: { brokers: ['fresh'] }, error: null });
  expect(await brokerWhatsAppRequest('admin-broker-contact', { action: 'list' })).toEqual({ brokers: ['fresh'] });
  expect(state.invoke).toHaveBeenCalledTimes(2);
});

it.each(['queue_list', 'followups', 'wa_avatars'])('shares concurrent %s reads without retaining settled data', async action => {
  let finish: ((value: unknown) => void) | undefined;
  state.invoke.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const first = brokerWhatsAppRequest('admin-broker-contact', { action });
  const second = brokerWhatsAppRequest('admin-broker-contact', { action });
  await vi.waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(1));
  expect(state.invoke).toHaveBeenCalledTimes(1);
  finish?.({ data: { items: ['saved'] }, error: null });
  expect(await first).toEqual({ items: ['saved'] });
  expect(await second).toEqual({ items: ['saved'] });
  state.invoke.mockResolvedValueOnce({ data: { items: ['fresh'] }, error: null });
  expect(await brokerWhatsAppRequest('admin-broker-contact', { action })).toEqual({ items: ['fresh'] });
  expect(state.invoke).toHaveBeenCalledTimes(2);
});

it('bounds distinct contact reads to the existing four status slots', async () => {
  const releases: Array<() => void> = [];
  let active = 0; let peak = 0;
  state.invoke.mockImplementation(() => new Promise(resolve => {
    active++; peak = Math.max(peak, active);
    releases.push(() => { active--; resolve({ data: { brokers: [] }, error: null }); });
  }));
  const work = Array.from({ length: 6 }, (_, i) => brokerWhatsAppRequest('admin-broker-contact', { action: 'list', scope: String(i) }));
  await vi.waitFor(() => expect(state.invoke).toHaveBeenCalledTimes(4));
  expect(state.invoke).toHaveBeenCalledTimes(4);
  releases.splice(0).forEach(release => release());
  for (let i = 0; i < 12; i++) await Promise.resolve();
  expect(state.invoke).toHaveBeenCalledTimes(6);
  releases.splice(0).forEach(release => release());
  await Promise.all(work);
  expect(peak).toBe(4);
});

it('does not replay a contact queue deadline', async () => {
  state.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'הטעינה ארכה יותר מהצפוי. נסו שוב בעוד רגע.', retryable: false, code: 'admin_broker_contact_deadline' }), { status: 503 }) } });
  await expect(brokerWhatsAppRequest('admin-broker-contact', { action: 'queue_list' })).rejects.toBeInstanceOf(Error);
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
it.each(['summary', 'consent', 'send_batch'])('attaches the current session to email %s exactly once', async action => {
  state.invoke.mockResolvedValue({ data: { eligible: 2 }, error: null });
  await authenticatedBrokerInvoke('admin-broker-email-invitation', { action });
  expect(state.invoke).toHaveBeenCalledExactlyOnceWith('admin-broker-email-invitation', { body: { action }, headers: { Authorization: 'Bearer test-session' } });
});
it.each([null, { access_token: '' }])('never submits an email without a session token: %s', async session => {
  state.getSession.mockResolvedValue({ data: { session }, error: null });
  await expect(authenticatedBrokerInvoke('admin-broker-email-invitation', { action: 'send_batch' })).rejects.toThrow('יש להתחבר מחדש כדי להמשיך');
  expect(state.invoke).not.toHaveBeenCalled();
});
it('does not replay an email send rejected with 401', async () => {
  state.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }) } });
  await expect(brokerWhatsAppRequest('admin-broker-email-invitation', { action: 'send_batch' })).rejects.toThrow();
  expect(state.invoke).toHaveBeenCalledTimes(1);
});
