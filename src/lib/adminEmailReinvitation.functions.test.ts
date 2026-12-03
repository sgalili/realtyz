import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ preflight: vi.fn(), send: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  let validate: (input: unknown) => unknown = input => input;
  const chain = { middleware: () => chain, inputValidator: (fn: typeof validate) => { validate = fn; return chain; }, handler: (fn: (input: unknown) => unknown) => (input: { data: unknown; context: unknown }) => fn({ ...input, data: validate(input.data) }) };
  return chain;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('./adminEmailReinvitation.server', () => ({ emailReinvitationDetails: state.preflight, sendAdminEmailReinvitation: state.send }));
import { reinviteAccountByEmail } from './adminEmailReinvitation.functions';
const brokerId = 'e49ac14c-0def-4518-b4f9-c7aa493a960d';
const requestId = '00000000-0000-4000-8000-000000000001';
beforeEach(() => { vi.clearAllMocks(); state.preflight.mockResolvedValue({ id: brokerId }); state.send.mockResolvedValue({ accepted: true, messageId: 'email-id' }); });
it('explicitly re-invites the same existing account through the preservation-safe reset', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: { restarted: true } });
  await expect(reinviteAccountByEmail({ data: { brokerId, requestId, confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).resolves.toEqual({ accepted: true, messageId: 'email-id' });
  expect(rpc).toHaveBeenLastCalledWith('restart_broker_invitation', { _broker: brokerId, _request: requestId });
  expect(state.send).toHaveBeenCalledWith(brokerId, requestId, 'admin');
});
it('rejects callers without a verified Super Admin role before any recipient access', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: false });
  await expect(reinviteAccountByEmail({ data: { brokerId, requestId, confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).rejects.toThrow();
  expect(state.preflight).not.toHaveBeenCalled();
  expect(state.send).not.toHaveBeenCalled();
});
it('does not reset an unsubscribed or invalid-email recipient', async () => {
  state.preflight.mockRejectedValue(new Error('unsubscribed'));
  const rpc = vi.fn().mockResolvedValue({ data: true });
  await expect(reinviteAccountByEmail({ data: { brokerId, requestId, confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).rejects.toThrow('unsubscribed');
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(state.send).not.toHaveBeenCalled();
});
it('does not send when an earlier invitation requires review', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ error: { message: 'outgoing_work_requires_review' } });
  await expect(reinviteAccountByEmail({ data: { brokerId, requestId, confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).rejects.toThrow();
  expect(state.send).not.toHaveBeenCalled();
});