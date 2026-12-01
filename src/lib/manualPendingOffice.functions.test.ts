import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ duplicate: false, error: null as null | { code: string; message: string }, eq: vi.fn(), create: vi.fn(), rpc: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: {
  from: () => { const query = { select: () => query, eq: (...args: unknown[]) => { state.eq(...args); return query; }, maybeSingle: async () => ({ data: null, error: null }), limit: async () => ({ data: state.duplicate ? [{ id: 'existing' }] : [], error: null }) }; return query; },
  auth: { admin: { createUser: state.create, deleteUser: vi.fn().mockResolvedValue({ error: null }) } },
  rpc: state.rpc,
} }));
import { addManualPendingOffice } from './manualPendingOffice.functions';
const data = { requestId: '11111111-1111-4111-8111-111111111111', office: 'משרד בדיקה', name: 'אילנה בדיקה', city: 'חיפה', license: '987654321', phone: '972501234567', whatsapp: '972529876543', email: 'test@example.com', gender: 'female' };
const context = { userId: 'admin', supabase: { rpc: async () => ({ data: true, error: null }) } };
const run = addManualPendingOffice as unknown as (args: { data: typeof data; context: typeof context }) => Promise<{ userId: string }>;
beforeEach(() => { state.duplicate = false; state.error = null; state.eq.mockClear(); state.create.mockReset(); state.create.mockResolvedValue({ data: { user: { id: 'created' } }, error: null }); state.rpc.mockReset(); state.rpc.mockImplementation(async () => ({ error: state.error })); });
it('allows same-name offices when the supplied license does not conflict', async () => {
  expect(await run({ data, context })).toEqual({ userId: 'created', licenseSkipped: false });
  expect(state.eq).not.toHaveBeenCalledWith('full_name', data.name);
  expect(state.rpc).toHaveBeenCalledWith('finalize_manual_pending_office_contacts', expect.objectContaining({ _license: '987654321', _gender: 'female', _whatsapp: '972529876543' }));
});
it('saves the card without the license when another account already holds it', async () => {
  state.duplicate = true;
  expect(await run({ data, context })).toEqual({ userId: 'created', licenseSkipped: true });
  expect(state.rpc).toHaveBeenCalledWith('finalize_manual_pending_office_contacts', expect.objectContaining({ _license: '' }));
});
it('saves a card with no license number', async () => {
  expect(await run({ data: { ...data, license: '' }, context })).toEqual({ userId: 'created', licenseSkipped: false });
});
it('surfaces the diagnostic constraint code on an unexpected save failure', async () => {
  state.error = { code: '23502', message: 'null value in column "workspace_owner_id" violates not-null constraint' };
  await expect(run({ data, context })).rejects.toThrow('(23502): null value in column "workspace_owner_id"');
});