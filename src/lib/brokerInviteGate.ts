/** Invitations open only once properties are in the account, unless the Super Admin overrides. Returns the lock reason, or undefined when sending is allowed. */
export function inviteLockReason(b: { is_developer?: boolean; first_login_at: string | null; importing?: boolean; drafts: number }, override: boolean): string | undefined {
  if (b.is_developer || b.first_login_at || override) return undefined;
  if (b.importing) return 'ההזמנה תיפתח בסיום ייבוא הנכסים';
  if (!(b.drafts > 0)) return 'אין עדיין נכסים בחשבון. ייבאו נכסים או אשרו שליחה ללא נכסים';
  return undefined;
}
