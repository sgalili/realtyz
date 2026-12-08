import { describe, expect, it } from 'vitest';
import { resetPersonalWaLink } from './personalWhatsAppSetup.server';

function fakeAdmin(qrStatus: string | null) {
  const calls: Array<{ table: string; op: string; filters: string[]; patch?: unknown }> = [];
  const admin = { from: (table: string) => {
    const call: { table: string; op: string; filters: string[]; patch?: unknown } = { table, op: 'select', filters: [] };
    const result = () => Promise.resolve(call.op === 'select' ? { data: qrStatus === null ? null : { qr_status: qrStatus }, error: null } : { data: null, error: null });
    const chain: Record<string, unknown> = {
      select: () => chain,
      update: (patch: unknown) => { call.op = 'update'; call.patch = patch; calls.push(call); return chain; },
      delete: () => { call.op = 'delete'; calls.push(call); return chain; },
      eq: (c: string) => { call.filters.push(c); return chain; }, neq: (c: string) => { call.filters.push(`!${c}`); return chain; },
      is: (c: string) => { call.filters.push(`is:${c}`); return chain; },
      maybeSingle: () => result(),
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result().then(ok, bad),
    };
    return chain;
  } } as unknown as Parameters<typeof resetPersonalWaLink>[0];
  return { admin, calls };
}

describe('personal WhatsApp full reset', () => {
  it('clears a stuck attempt completely so the number can start over', async () => {
    const { admin, calls } = fakeAdmin('pending');
    await expect(resetPersonalWaLink(admin, 'u1', 'u1')).resolves.toEqual({ reset: true });
    const ops = calls.map(c => `${c.op}:${c.table}`);
    expect(ops).toContain('delete:personal_wa_link_progress');
    expect(ops).toContain('delete:personal_wa_phone_verifications');
    expect(calls.find(c => c.table === 'workspace_whatsapp_settings')?.patch).toMatchObject({ qr_status: 'disconnected', qr_phone: null });
    expect(calls.find(c => c.op === 'delete' && c.table === 'personal_whatsapp_trials')?.filters).toContain('is:activated_at');
  });
  it('never touches a working connected instance', async () => {
    const { admin, calls } = fakeAdmin('connected');
    await expect(resetPersonalWaLink(admin, 'u1', 'u1')).resolves.toEqual({ reset: false });
    expect(calls).toHaveLength(0);
  });
});
