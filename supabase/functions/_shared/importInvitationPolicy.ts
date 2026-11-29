export const FOLLOWUP_DELAY_MS = 48 * 60 * 60 * 1000;
export const BROKER_FOLLOWUP_DELAY_MS = 60 * 1000;

export function pendingFirstInvitation(row: { import_source: string | null; first_login_at: string | null; first_invitation_at: string | null }, lastSignIn: string | null) {
  return !!row.import_source && !row.first_login_at && !row.first_invitation_at && !lastSignIn;
}

export function followupDue(sentAt: string, now: number, clickedAt: string | null, firstLoginAt: string | null) {
  return !clickedAt && !firstLoginAt && now >= Date.parse(sentAt) + FOLLOWUP_DELAY_MS;
}

// Legacy configured domains must never override the canonical invitation destination.
export function publicSiteOrigin(_legacyConfiguredOrigin?: string) {
  return 'https://toraff.co.il';
}

export function invitationLink(origin: string, userId: string, token: string) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || /lovable\./.test(site.hostname)) throw new Error('Invalid public site');
  return `${site.origin}/auth?broker=${encodeURIComponent(userId)}&invitation=${encodeURIComponent(token)}`;
}

/** Short WhatsApp entry; the server redirect restores the existing invitation query before OTP. */
export function shortInvitationLink(origin: string, token: string) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || /lovable\./.test(site.hostname)) throw new Error('Invalid public site');
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw new Error('Invalid invitation token');
  return `${site.origin}/i/${encodeURIComponent(token)}`;
}

export type InvitationDemoType = 'broker' | 'marketing' | 'developer' | 'owner' | 'buyer' | 'affiliate';

/** Specific professional roles win over the generic partner role; unknown roles choose their own demo. */
export function demoTypeForRoles(roles: readonly string[]): InvitationDemoType | null {
  if (roles.includes('marketing_company')) return 'marketing';
  if (roles.includes('developer')) return 'developer';
  if (roles.includes('property_owner')) return 'owner';
  if (roles.includes('property_seeker')) return 'buyer';
  if (roles.some(role => ['agent', 'lead_agent', 'managing_broker', 'junior_agent'].includes(role))) return 'broker';
  if (roles.includes('affiliate')) return 'affiliate';
  return null;
}

export function demoInvitationLink(origin: string, roles: readonly string[]) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || /lovable\./.test(site.hostname)) throw new Error('Invalid public site');
  const type = demoTypeForRoles(roles);
  return `${site.origin}/demo${type ? `/${type}` : ''}`;
}
