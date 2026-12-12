import { expect, it, vi } from 'vitest';
import { facebookAuthCookies, hasFacebookAuth, pullGoLoginSession } from '../../supabase/functions/_shared/goLoginSessionSync';

const cookies = [{ domain: '.facebook.com', name: 'c_user', value: 'fixture-user' }, { domain: '.facebook.com', name: 'xs', value: 'fixture-session' }];
const options = { token: 'test-only-token', profileId: '123456789012345678901234', workerUrl: 'https://worker.example', secret: 'test-only-secret', flush: true, pause: async () => {} };

it('uses verified live CDP cookies without stopping the cloud window', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify({ gologin_session_sync: true, gologin_non_disruptive_sync: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ verified: true, cookies })));
  const result = await pullGoLoginSession({ ...options, fetcher });
  expect(result.active).toBe(true);
  expect(result.source).toBe('cdp');
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('reads legacy stored cookies without stopping the live login window even on explicit sync', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response(JSON.stringify(cookies)));
  const result = await pullGoLoginSession({ ...options, fetcher });
  expect(result.active).toBe(true);
  expect(fetcher.mock.calls.every(call => call[1]?.method !== 'DELETE')).toBe(true);
  expect(String(fetcher.mock.calls[1]?.[0])).toContain('/cookies');
});

it('does not revive a Facebook checkpoint with saved stale cookies', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify({ gologin_session_sync: true, gologin_non_disruptive_sync: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ verified: false, error: 'facebook_sign_in_required' })));
  expect((await pullGoLoginSession({ ...options, fetcher })).active).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('rejects expired auth cookies and cookies from unrelated domains', () => {
  const now = 10_000;
  const filtered = facebookAuthCookies([
    ...cookies, { domain: '.facebook.com', name: 'xs', value: 'expired', expirationDate: 1 },
    { domain: 'notfacebook.com', name: 'xs', value: 'unrelated' },
  ], now);
  expect(filtered).toEqual(cookies);
  expect(hasFacebookAuth(facebookAuthCookies([{ domain: '.facebook.com', name: 'c_user', value: 'valid' }]))).toBe(false);
});
it('never calls a legacy runner that opens tabs during sync', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({gologin_session_sync:true}))).mockResolvedValueOnce(new Response(JSON.stringify(cookies)));
  expect((await pullGoLoginSession({...options,fetcher})).active).toBe(true);
  expect(fetcher.mock.calls.every(call=>!String(call[0]).includes('/session-sync'))).toBe(true);
});
