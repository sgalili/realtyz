/**
 * Short, trackable TORAFF links for the messages we send (https://toraff.co.il/l/<code>).
 * The /l/<code> route records each click and redirects; the account that signs in after the click claims it.
 * Plain TypeScript: used by edge functions and by the app.
 */
export const SITE_ORIGIN = 'https://toraff.co.il';
/** The button under a message that asks the user to sign in (Meta allows up to 20 characters). */
export const LOGIN_CTA_LABEL = 'כניסה למערכת';
/** A line that asks to sign in says this, and the login button or link is attached right after it. */
export const LOGIN_CUE = 'נכנסים בלחיצה למטה';

/** Where the link lands, tagged so the first visit is attributed to WhatsApp and to the message kind. */
export function trackedTarget(path: string, source: string): string {
  const url = new URL(path.startsWith('/') ? path : `/${path}`, SITE_ORIGIN);
  if (url.origin !== SITE_ORIGIN) throw new Error('Invalid target');
  url.searchParams.set('utm_source', 'whatsapp');
  url.searchParams.set('utm_medium', source.slice(0, 60));
  return url.toString();
}

/** A label is one or two words that say what the link opens, joined by a hyphen (no spaces). */
const labelSlug = (label?: string | null) => String(label ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('-').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 30);
export const shortLinkUrl = (code: string, label?: string | null) => `${SITE_ORIGIN}/l/${encodeURIComponent(code)}${labelSlug(label) ? `-${labelSlug(label)}` : ''}`;

/** The login link as its own last lines, for channels without buttons (personal WhatsApp, template values). */
export const loginLinkLines = (url: string) => `${LOGIN_CTA_LABEL} 👈\n${url}`;

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/** Creates a tracked short link; on any failure the plain (untracked) target is returned, so a message never goes without a link. */
export async function createTrackedLink(client: RpcClient, opts: { path: string; source: string; userId?: string | null; leadId?: string | null; label?: string | null }): Promise<string> {
  const target = trackedTarget(opts.path, opts.source);
  try {
    const { data, error } = await client.rpc('create_short_link', { _target: target, _source: opts.source, _user_id: opts.userId ?? null, _lead_id: opts.leadId ?? null });
    if (!error && typeof data === 'string' && /^[0-9a-z]{6,16}$/.test(data)) return shortLinkUrl(data, opts.label);
  } catch { /* fall back to the plain link */ }
  return target;
}
