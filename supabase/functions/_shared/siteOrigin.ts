const FALLBACK = 'https://toraff.co.il';

/** The site's address as a full origin: a saved value without "https://" still works, and a broken one falls back to the main domain. */
export function normalizeSiteOrigin(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return FALLBACK;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') ? withScheme : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

export function siteOrigin(): string {
  return normalizeSiteOrigin((globalThis as unknown as { Deno?: { env: { get: (key: string) => string | undefined } } }).Deno?.env.get('PUBLIC_SITE_URL'));
}
