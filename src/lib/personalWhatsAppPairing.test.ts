import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPersonalWaLink, checkPersonalWaLink } from './personalWhatsAppSetup.server';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function fixture(authorized = false) {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only-signing-key');
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  const updates: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string) => ({ data: name === 'claim_personal_wa_provision' ? 'test-claim' : true, error: null }));
  const admin = { rpc, from: (table: string) => {
    let updated = false;
    const result = () => ({ data: table === 'grow_subscription_entitlements' ? [] : table === 'workspace_whatsapp_settings' ? { green_api_instance_id: '123456', green_api_token: 'test-token' } : table === 'personal_whatsapp_trials' ? updated ? [{ user_id: 'owner' }] : { phone: '972546811841' } : null, count: 0, error: null });
    const chain = { select: () => chain, eq: () => chain, neq: () => chain, gt: () => chain, in: () => chain, or: () => chain, limit: () => chain, update: (value: Record<string, unknown>) => { updated = true; updates.push({ table, ...value }); return chain; }, maybeSingle: async () => result(), then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve) };
    return chain;
  } } as unknown as Parameters<typeof startPersonalWaLink>[0];
  const request = vi.fn<typeof fetch>(async url => {
    const method = String(url).split('/')[4];
    if (method === 'getStateInstance') return Response.json({ stateInstance: authorized ? 'authorized' : 'notAuthorized' });
    if (method === 'getWaSettings') return Response.json({ phone: '', wid: '972546811841:12@c.us' });
    if (method === 'getAuthorizationCode') return Response.json({ status: true, code: '12345678' });
    return Response.json({});
  });
  vi.stubGlobal('fetch', request);
  return { admin, updates, request, authorize: () => { authorized = true; } };
}
describe('single personal phone-code flow', () => {
  it('returns the provider pairing code, then verifies the same number without sending a Rita request', async () => {
    const f = fixture();
    expect(await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841', 'code')).toEqual({ kind: 'code', value: '12345678' });
    const codeCalls = f.request.mock.calls.filter(([url]) => String(url).includes('/getAuthorizationCode/'));
    expect(codeCalls).toHaveLength(1);
    expect(JSON.parse(String(codeCalls[0]?.[1]?.body))).toEqual({ phoneNumber: 972546811841 });
    f.authorize();
    expect(await checkPersonalWaLink(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: true });
    expect(f.updates.some(row => row['qr_status'] === 'connected' && row['qr_phone'] === '972546811841')).toBe(true);
    expect(f.request.mock.calls.some(([url]) => String(url).includes('send-whatsapp'))).toBe(false);
  });
  it('recognizes an already-authorized instance instead of requesting another code', async () => {
    const f = fixture(true);
    expect(await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841', 'code')).toEqual({ kind: 'linked', value: '' });
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/getAuthorizationCode/'))).toBe(false);
  });
});
