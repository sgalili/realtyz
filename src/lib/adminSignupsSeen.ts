/** When the Super Admin last looked at new signups, per account on this device. */
const key = (userId: string) => `toraff-admin-signups-seen:${userId}`;

export function readSignupsSeenAt(userId: string | undefined): number {
  const fallback = Date.now() - 24 * 60 * 60 * 1000;
  if (!userId || typeof window === 'undefined') return fallback;
  const value = Number(window.localStorage.getItem(key(userId)));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function markSignupsSeen(userId: string | undefined, at = Date.now()) {
  if (!userId || typeof window === 'undefined') return;
  try { window.localStorage.setItem(key(userId), String(at)); } catch { /* private mode */ }
  window.dispatchEvent(new Event('admin-signups:seen'));
}

export const NEW_SIGNUPS_PATH = '/super-admin?section=users';
