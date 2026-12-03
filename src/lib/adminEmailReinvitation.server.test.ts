import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), updates: [] as { table: string; value: unknown }[], profile: { id: 'broker', full_name: 'בן לגזיאל', email: 'ben@example.com', gender: 'male' }, previous: null as { status: string; message_id: string | null } | null, unsubscribed: false }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: state.from, rpc: state.rpc } }));
vi.mock('./officialWa', () => ({ OFFICIAL_WABA_PHONE: '972537983832' }));
import { emailReinvitationDetails, sendAdminEmailReinvitation, unsubscribeAccountInvitation } from './adminEmailReinvitation.server';
beforeEach(() => {
  vi.stubEnv('LOVABLE_API_KEY', 'test-gateway'); vi.stubEnv('RESEND_API_KEY', 'test-email'); vi.stubEnv('SUPABASE_URL', 'https://example.invalid');
  state.updates = []; state.previous = null; state.unsubscribed = false; state.profile.email = 'ben@example.com';
  state.rpc.mockResolvedValue({ data: true });
  state.from.mockImplementation((table: string) => {
    const data = table === 'profiles' ? state.profile : table === 'admin_broker_onboarding' ? { email_unsubscribed_at: state.unsubscribed ? '2026-12-03' : null, email_unsubscribe_token: 'unsubscribe' } : table === 'admin_email_reinvitation_sends' ? state.previous : null;
    const q: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'is', 'not', 'order', 'limit', 'insert']) q[method] = () => q;
    q['update'] = (value: unknown) => { state.updates.push({ table, value }); return q; };
    q['single'] = q['maybeSingle'] = async () => ({ data, error: null });
    q['then'] = (resolve: (value: unknown) => void) => resolve({ data: null, error: null });
    return q;
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('accepts existing-account sends only after the claim and uses the server-saved email', async () => {
  const send = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'provider-id' }), { status: 200 }));
  vi.stubGlobal('fetch', send);
  expect(await sendAdminEmailReinvitation('broker', 'request', 'admin')).toEqual({ accepted: true, messageId: 'provider-id' });
  expect(state.rpc).toHaveBeenCalledWith('claim_admin_email_reinvitation', { _broker: 'broker', _request: 'request', _actor: 'admin' });
  const options = send.mock.calls[0]?.[1] as RequestInit | undefined;
  const payload = JSON.parse(String(options?.body)) as { to: string[]; text: string };
  expect(payload.to).toEqual(['ben@example.com']);
  expect(payload.text).not.toContain('/auth?');
  expect(state.updates.some(update => ['profiles', 'listings', 'user_roles'].includes(update.table))).toBe(false);
});
it('never replays an uncertain email send', async () => {
  state.previous = { status: 'unknown', message_id: null };
  const send = vi.fn(); vi.stubGlobal('fetch', send);
  await expect(sendAdminEmailReinvitation('broker', 'request', 'admin')).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  expect(state.rpc).not.toHaveBeenCalled();
});
it('keeps a timeout under review rather than freeing it for another send', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
  await expect(sendAdminEmailReinvitation('broker', 'request', 'admin')).rejects.toThrow('timeout');
  expect(state.updates).toContainEqual({ table: 'admin_email_reinvitation_sends', value: { status: 'unknown' } });
});
it('rejects fake email addresses before sending or claiming', async () => {
  state.profile.email = 'broker@example.invalid';
  await expect(emailReinvitationDetails('broker')).rejects.toThrow();
  expect(state.rpc).not.toHaveBeenCalled();
});
it('retains email opt-out protections for manual re-invitations', async () => {
  state.unsubscribed = true;
  await expect(emailReinvitationDetails('broker')).rejects.toThrow();
  expect(state.rpc).not.toHaveBeenCalled();
});
it('rejects an invalid unsubscribe token without updating records', async () => {
  const response = await unsubscribeAccountInvitation('https://toraff.co.il/api/public/account-invitation/unsubscribe?token=invalid');
  expect(response.status).toBe(400);
  expect(state.updates).toHaveLength(0);
});