import { beforeEach, expect, it, vi } from 'vitest';
import { readAccountReadyTemplate, registerAccountReadyTemplate, sendAccountReady } from './accountReadyWhatsApp';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('./brokerWhatsAppRequest', () => ({ authenticatedBrokerInvoke: invoke }));
beforeEach(() => { invoke.mockReset(); });

it.each(['NOT_REGISTERED', 'PENDING', 'REJECTED', 'UNKNOWN', 'PAUSED'])('never sends recipients with template status %s', async status => {
  invoke.mockResolvedValue({ data: { status }, error: null });
  await expect(sendAccountReady(['chosen-broker'])).rejects.toThrow();
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith('welcome-whatsapp', { action: 'account_ready_status' });
});

it('registration does not send or queue selected recipients', async () => {
  invoke.mockResolvedValue({ data: { status: 'PENDING' }, error: null });
  expect(await registerAccountReadyTemplate()).toBe('PENDING');
  expect(invoke.mock.calls).toEqual([['welcome-whatsapp', { action: 'register_account_ready' }]]);
});

it('checks current approval before sending exactly the explicitly selected brokers once', async () => {
  invoke.mockResolvedValueOnce({ data: { status: 'APPROVED' } }).mockResolvedValueOnce({ data: { sent: 2, skipped: 0 } });
  expect(await sendAccountReady(['one', 'two'])).toEqual({ sent: 2, skipped: 0 });
  expect(invoke.mock.calls).toEqual([
    ['welcome-whatsapp', { action: 'account_ready_status' }],
    ['welcome-whatsapp', { action: 'account_ready', broker_ids: ['one', 'two'] }],
  ]);
});

it('handles approval revoked between the read and send without replay', async () => {
  invoke.mockResolvedValueOnce({ data: { status: 'APPROVED' } }).mockResolvedValueOnce({ error: { context: new Response(JSON.stringify({ error: 'template_not_approved', status: 'NOT_REGISTERED' }), { status: 409 }) } });
  await expect(sendAccountReady(['one'])).rejects.toThrow('התבנית טרם נשלחה לאישור');
  expect(invoke).toHaveBeenCalledTimes(2);
});

it('fails closed when status lookup fails', async () => {
  invoke.mockRejectedValue(new Error('network failure'));
  await expect(sendAccountReady(['one'])).rejects.toThrow();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it('treats a missing status as unknown', async () => {
  invoke.mockResolvedValue({ data: {} });
  expect(await readAccountReadyTemplate()).toBe('UNKNOWN');
});