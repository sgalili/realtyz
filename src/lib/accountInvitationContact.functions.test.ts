import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ from: vi.fn(), save: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  let validate: (input: unknown) => unknown = input => input;
  const chain = { middleware: () => chain, inputValidator: (fn: typeof validate) => { validate = fn; return chain; }, handler: (fn: (input: unknown) => unknown) => (input: { data: unknown; context: unknown }) => fn({ ...input, data: validate(input.data) }) };
  return chain;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: state.from } }));
import { saveAccountInvitationWhatsApp } from './accountInvitationContact.functions';
const brokerId = 'e49ac14c-0def-4518-b4f9-c7aa493a960d';
beforeEach(() => {
  vi.clearAllMocks();
  state.save.mockResolvedValue({ error: null });
  state.from.mockImplementation((table: string) => {
    const q = { select: () => q, eq: () => q, single: async () => ({ data: { id: brokerId } }), maybeSingle: async () => ({ data: null }), upsert: state.save, insert: async () => ({ error: null }) };
    if (table === 'profiles' || table === 'demo_view_accounts' || table === 'broker_whatsapp_shared_numbers' || table === 'broker_whatsapp_contacts' || table === 'audit_logs') return q;
    throw new Error(`unexpected table ${table}`);
  });
});
it('saves a separate normalized WhatsApp recipient on the exact existing account', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  await expect(saveAccountInvitationWhatsApp({ data: { brokerId, phone: '050-2222222', confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).resolves.toEqual({ phone: '972502222222' });
  expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ broker_id: brokerId, workspace_owner_id: brokerId, whatsapp_phone: '972502222222' }));
  expect(state.from.mock.calls.every(([table]) => ['profiles', 'demo_view_accounts', 'broker_whatsapp_shared_numbers', 'broker_whatsapp_contacts', 'audit_logs'].includes(table))).toBe(true);
});
it('does not save any contact for an unauthorized caller', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: false });
  await expect(saveAccountInvitationWhatsApp({ data: { brokerId, phone: '0502222222', confirmed: true }, context: { userId: 'admin', supabase: { rpc } } } as never)).rejects.toThrow();
  expect(state.from).not.toHaveBeenCalled();
  expect(state.save).not.toHaveBeenCalled();
});