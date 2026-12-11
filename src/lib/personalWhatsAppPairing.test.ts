import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPersonalWaLink, checkPersonalWaLink, disconnectPersonalWa, pollPersonalWaPairing } from './personalWhatsAppSetup.server';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function fixture(authorized = false, hasInstance = true, listed: Array<Record<string, unknown>> = [], missingOnce = false, stateFailures: number[] = []) {
  let missing = missingOnce;
  let provisioned = hasInstance;
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only-signing-key');
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  const updates: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string) => ({ data: name === 'claim_personal_wa_provision' ? 'test-claim' : true, error: null }));
  const admin = { rpc, from: (table: string) => {
    let updated = false;
    const result = () => ({ data: table === 'grow_subscription_entitlements' ? [] : table === 'personal_wa_phone_verifications' ? { phone: '972546811841', verified_at: new Date().toISOString() } : table === 'platform_private_settings' ? { green_partner_token: 'partner-test-token' } : table === 'workspace_whatsapp_settings' ? provisioned ? { green_api_instance_id: '123456', green_api_token: 'test-token', qr_status: 'pending', last_checked_at: new Date().toISOString() } : {} : table === 'personal_whatsapp_trials' ? updated ? [{ user_id: 'owner' }] : { phone: '972546811841' } : null, count: 0, error: null });
    const chain = { select: () => chain, eq: () => chain, neq: () => chain, is: () => chain, not: () => chain, gt: () => chain, in: () => chain, or: () => chain, limit: () => chain, update: (value: Record<string, unknown>) => { updated = true; if (table === 'workspace_whatsapp_settings' && value['green_api_instance_id'] === null) provisioned = false; updates.push({ table, ...value }); return chain; }, maybeSingle: async () => result(), then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve) };
    return chain;
  } } as unknown as Parameters<typeof startPersonalWaLink>[0];
  const request = vi.fn<typeof fetch>(async url => {
    const method = String(url).split('/')[4];
    if (method === 'getStateInstance' && missing) { missing = false; return Response.json({}, { status: 404 }); }
    if (method === 'getStateInstance' && stateFailures.length) return Response.json({}, { status: stateFailures.shift() ?? 502 });
    if (method === 'getStateInstance') return Response.json({ stateInstance: authorized ? 'authorized' : 'notAuthorized' });
    if (method === 'getWaSettings') return Response.json({ phone: '', wid: '972546811841:12@c.us' });
    if (method === 'getAuthorizationCode') return Response.json({ status: true, code: '12345678' });
    if (method === 'getInstances') return Response.json(listed);
    if (method === 'createInstance') { provisioned = true; return Response.json({ idInstance: 123456, apiTokenInstance: 'test-token' }); }
    if (method === 'deleteInstanceAccount') return Response.json({ deleteInstanceAccount: true });
    return Response.json({});
  });
  vi.stubGlobal('fetch', request);
  return { admin, updates, request, authorize: () => { authorized = true; } };
}
describe('single personal phone-code flow', () => {
  it('returns the provider pairing code, then verifies the same number without sending a Rita request', async () => {
    const f = fixture();
    expect(await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841')).toEqual({ kind: 'provisioning', value: '' });
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/getAuthorizationCode/'))).toBe(false);
    expect(await pollPersonalWaPairing(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: false, kind: 'code', value: '12345678' });
    const codeCalls = f.request.mock.calls.filter(([url]) => String(url).includes('/getAuthorizationCode/'));
    expect(codeCalls).toHaveLength(1);
    expect(JSON.parse(String(codeCalls[0]?.[1]?.body))).toEqual({ phoneNumber: 972546811841 });
    f.authorize();
    expect(await checkPersonalWaLink(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: true });
    expect(f.updates.some(row => row['qr_status'] === 'connected' && row['qr_phone'] === '972546811841')).toBe(true);
    expect(f.request.mock.calls.some(([url]) => String(url).includes('send-whatsapp'))).toBe(false);
  });
  it('never opens a second instance when Green API already lists one for the same phone', async () => {
    const f = fixture(false, false, [{ idInstance: 999, name: 'TORAFF 972546811841', deleted: false }]);
    expect(await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841')).toEqual({ kind: 'duplicate', value: 'pending' });
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/createInstance/'))).toBe(false);
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/qr/'))).toBe(false);
  });
  it('names a new instance after the phone so later duplicates can be detected', async () => {
    const f = fixture(false, false, [{ idInstance: 5, name: 'TORAFF 972500000000', deleted: false }]);
    await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841');
    const create = f.request.mock.calls.find(([url]) => String(url).includes('/partner/createInstance/'));
    expect(JSON.parse(String(create?.[1]?.body)).name).toContain('972546811841');
  });
  it('creates a partner instance with the inbound webhook and returns no credentials', async () => {
    const f = fixture(false, false);
    const result = await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841');
    expect(result).toEqual({ kind: 'provisioning', value: '' });
    expect(result).not.toHaveProperty('token');
    const create = f.request.mock.calls.find(([url]) => String(url).includes('/partner/createInstance/'));
    expect(create).toBeDefined();
    const body = JSON.parse(String(create?.[1]?.body));
    expect(body.webhookUrl).toBe('https://example.test/functions/v1/greenapi-webhook');
    expect(body.incomingWebhook).toBe('yes');
    expect(body.stateWebhook).toBe('yes');
  });
  it('deletes only the owned partner instance and cancels pending work without sending', async () => {
    const f = fixture();
    expect(await disconnectPersonalWa(f.admin, 'owner', 'owner')).toEqual({ disconnected: true });
    const deletion = f.request.mock.calls.find(([url]) => String(url).includes('/partner/deleteInstanceAccount/'));
    expect(JSON.parse(String(deletion?.[1]?.body))).toEqual({ idInstance: 123456 });
    expect(f.updates.some(row => row['status'] === 'cancelled' && row['last_error'] === 'personal_instance_deleted')).toBe(true);
    expect(f.request.mock.calls.some(([url]) => String(url).includes('send-whatsapp'))).toBe(false);
  });
  it('recognizes an already-authorized instance instead of requesting another code', async () => {
    const f = fixture(true);
    expect(await startPersonalWaLink(f.admin, 'owner', 'owner', '0546811841')).toEqual({ kind: 'provisioning', value: '' });
    expect(await pollPersonalWaPairing(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: true });
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/getAuthorizationCode/'))).toBe(false);
  });
  it('drops an instance Green API no longer has (404) and provisions a fresh one instead of failing', async () => {
    const f = fixture(false, true, [], true);
    expect(await pollPersonalWaPairing(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: false, kind: 'provisioning', value: '' });
    expect(f.updates.some(row => row['table'] === 'workspace_whatsapp_settings' && row['green_api_instance_id'] === null)).toBe(true);
    expect(f.request.mock.calls.filter(([url]) => String(url).includes('/partner/createInstance/'))).toHaveLength(1);
  });
  it('retries a temporary 502 on the same instance and continues to the saved pairing code', async () => {
    const f = fixture(false, true, [], false, [502]);
    expect(await pollPersonalWaPairing(f.admin, 'owner', 'owner', '0546811841')).toEqual({ connected: false, kind: 'code', value: '12345678' });
    // One retry in the poll check, then two settled notAuthorized reads before issuing the code.
    expect(f.request.mock.calls.filter(([url]) => String(url).includes('/getStateInstance/'))).toHaveLength(4);
    // Unchanged webhook settings never trigger the restarting setSettings call.
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/setSettings/'))).toBe(false);
    expect(f.request.mock.calls.some(([url]) => String(url).includes('/createInstance/'))).toBe(false);
  }, 10000);
});

import { greenErrorText } from './personalWhatsAppSetup.server';
import { describe as d2, it as i2, expect as e2 } from 'vitest';
d2('greenErrorText', () => {
  i2('shows the real provider reason in Hebrew', () => {
    const err = Object.assign(new Error('green_http_466'), { detail: 'quota exceeded' });
    e2(greenErrorText(err, 'קבלת קוד הקישור')).toBe('קבלת קוד הקישור נכשל: חריגה ממכסת המופע (קוד 466). quota exceeded');
  });
  i2('names a provider timeout', () => {
    e2(greenErrorText(Object.assign(new Error('x'), { name: 'TimeoutError' }), 'קבלת קוד הקישור')).toBe('קבלת קוד הקישור: השרת חווה כרגע השהיה זמנית בתגובה. ההתקדמות נשמרה, אפשר לבדוק שוב בעוד רגע');
  });
});
