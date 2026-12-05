/** Server-only: never return these cookies or the GoLogin token to a browser. */
export function facebookAuthCookies(raw: unknown, now = Date.now()): Record<string, unknown>[] {
  const input = Array.isArray(raw) ? raw : (raw as { cookies?: unknown } | null)?.cookies;
  if (!Array.isArray(input)) return [];
  return input.filter((cookie) => {
    const domain = String(cookie?.domain ?? cookie?.host ?? '').replace(/^\./, '');
    const expires = Number(cookie?.expirationDate ?? cookie?.expires ?? -1);
    return /(^|\.)facebook\.com$/i.test(domain) && typeof cookie?.value === 'string' && cookie.value.length > 0
      && !(expires > 0 && expires * 1000 <= now);
  });
}

export function hasFacebookAuth(cookies: Record<string, unknown>[]): boolean {
  return ['c_user', 'xs'].every(name => cookies.some(cookie => cookie['name'] === name));
}

export async function pullGoLoginSession(options: {
  token: string; profileId: string; workerUrl: string; secret: string; flush: boolean;
  fetcher?: typeof fetch; pause?: (ms: number) => Promise<void>;
}): Promise<{ active: boolean; cookies: Record<string, unknown>[]; source: string; error?: string }> {
  const request = options.fetcher ?? fetch;
  const pause = options.pause ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const headers = { Authorization: `Bearer ${options.token}` };
  // New runners read the linked profile through CDP and verify Facebook itself.
  // Credentials travel only to the configured trusted worker, never via redirects.
  if (options.workerUrl && options.secret) {
    try {
      const capability = await request(new URL('/capabilities', options.workerUrl), { redirect: 'error', signal: AbortSignal.timeout(3000) });
      const supported = capability.ok && (await capability.json()).gologin_session_sync === true;
      if (!supported) throw new Error('live_sync_not_deployed');
      const response = await request(new URL('/session-sync', options.workerUrl), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(18_000),
        headers: { 'Content-Type': 'application/json', 'x-worker-secret': options.secret },
        body: JSON.stringify({ profile_id: options.profileId, gologin_token: options.token }),
      });
      if (response.status !== 404 && response.status !== 202) {
        const result = await response.json();
        if (response.ok && result.verified === true) {
          const cookies = facebookAuthCookies(result.cookies);
          return { active: hasFacebookAuth(cookies), cookies, source: 'cdp' };
        }
        if (result.error === 'facebook_sign_in_required') return { active: false, cookies: [], source: 'cdp', error: result.error };
      }
    } catch { /* Old/unavailable runner: use the profile cookie API below. */ }
  }
  const url = `https://api.gologin.com/browser/${encodeURIComponent(options.profileId)}`;
  // The REST cookies endpoint reads GoLogin's database, not the live window.
  // Flush even when stale cookies contain c_user/xs; that was the old bug.
  if (options.flush) {
    const stopped = await request(`${url}/web`, { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) });
    if (!stopped.ok && stopped.status !== 404) return { active: false, cookies: [], source: 'profile', error: 'gologin_flush_failed' };
    await pause(1500);
  }
  for (let attempt = 0; attempt < (options.flush ? 3 : 1); attempt++) {
    const response = await request(`${url}/cookies`, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return { active: false, cookies: [], source: 'profile', error: 'gologin_cookies_unavailable' };
    const cookies = facebookAuthCookies(await response.json());
    if (hasFacebookAuth(cookies)) return { active: true, cookies, source: 'profile' };
    if (attempt < 2 && options.flush) await pause(1500);
  }
  return { active: false, cookies: [], source: 'profile', error: 'facebook_sign_in_required' };
}