// A personal short demo link (toraff.co.il/d/<code>) tells us whether the person Rita sent it to opened the demo,
// which pages he saw and how long he stayed. The same visit also marks him as an invited broker whose account is ready.
const REF_KEY = 'toraff_demo_ref';
const INVITED_KEY = 'toraff_invited';

export function demoRef(): string | null {
  try { const v = window.localStorage.getItem(REF_KEY); return v && /^[A-Za-z0-9]{6,16}$/.test(v) ? v : null; } catch { return null; }
}
export function rememberDemoRef(code: string) {
  try { window.localStorage.setItem(REF_KEY, code); window.localStorage.setItem(INVITED_KEY, '1'); } catch { /* ignore */ }
}
/** He came from one of our invitations: his account and properties are already in the system, he only signs in. */
export function isInvitedVisitor(): boolean {
  try { return window.localStorage.getItem(INVITED_KEY) === '1' || /[?&]invited=1\b/.test(window.location.search); } catch { return false; }
}
export function markInvitedVisitor() { try { window.localStorage.setItem(INVITED_KEY, '1'); } catch { /* ignore */ } }

export function trackDemo(code: string, kind: 'open' | 'page' | 'leave', path: string, durationMs = 0) {
  const url = import.meta.env.VITE_SUPABASE_URL; const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  // keepalive lets the last "leave" reach us while the tab closes.
  void fetch(`${url}/rest/v1/rpc/track_demo_link`, {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ _code: code, _kind: kind, _path: path.slice(0, 200), _duration_ms: Math.max(0, Math.min(Math.round(durationMs), 6 * 3600_000)) }),
  }).catch(() => undefined);
}
