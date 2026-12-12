import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  let validate = (value: unknown) => value;
  const chain = { middleware: () => chain, inputValidator: (fn: typeof validate) => { validate = fn; return chain; }, handler: (fn: (input: unknown) => unknown) => (input: { data: unknown; context: unknown }) => fn({ ...input, data: validate(input.data) }) };
  return chain;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('./personalWhatsAppCampaign.server', () => ({ authorizePersonalWa: state.authorize }));
import { readPersonalWaDrafts } from './personalWhatsAppDrafts.functions';
const owner = '11111111-1111-4111-8111-111111111111';
beforeEach(() => { vi.clearAllMocks(); state.authorize.mockResolvedValue(undefined); });
function context() {
  const builder = { select: () => builder, eq: () => builder, not: () => builder, in: () => builder, order: () => builder, limit: async () => ({ data: [], error: null }) };
  return { userId: owner, supabase: { from: vi.fn(() => builder) } };
}
it('reads personal history through exact-owner read authorization rather than the active office send gate', async () => {
  const ctx = context();
  await readPersonalWaDrafts({ data: { workspace: owner }, context: ctx } as never);
  expect(state.authorize).toHaveBeenCalledWith(ctx.supabase, owner, owner, true);
  expect(ctx.supabase.from).toHaveBeenCalledWith('campaign_activity_queue');
});
it('does not read another owner history when authorization rejects it', async () => {
  state.authorize.mockRejectedValue(new Error('אין הרשאה'));
  const ctx = context();
  await expect(readPersonalWaDrafts({ data: { workspace: '22222222-2222-4222-8222-222222222222' }, context: ctx } as never)).rejects.toThrow('אין הרשאה');
  expect(ctx.supabase.from).not.toHaveBeenCalled();
});