/** The current version of the terms of use and privacy policy. Change it when either changes materially. */
export const TERMS_VERSION = '2026-12-20';
const KEY = 'toraff:terms-seen';
/** The sign in screen marks that the terms line was shown before the code was sent. */
export function markTermsSeen() { try { sessionStorage.setItem(KEY, TERMS_VERSION); } catch { /* private mode */ } }
/** After sign in: the version shown on the sign in screen, once. */
export function takeTermsSeen(): string | null { try { const v = sessionStorage.getItem(KEY); if (v) sessionStorage.removeItem(KEY); return v; } catch { return null; } }
