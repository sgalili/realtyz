export type FirstInvitationState = {
  first_login_at?: string | null;
  first_invitation_at?: string | null;
  invitation_message_id?: string | null;
  invitation_restart_at?: string | null;
};

/** Provider acceptance is enough to block another first invitation, not proof of delivery. */
export function firstInvitationBlock(onboarding: FirstInvitationState | null, lastSignIn: string | null | undefined) {
  if (!onboarding) return { code: 'not_onboarding', reason: 'החשבון אינו בתהליך הצטרפות בניהול מנהל' };
  const restartedBeforeNewLogin = onboarding.invitation_restart_at && lastSignIn
    && Number.isFinite(Date.parse(lastSignIn)) && Date.parse(lastSignIn) <= Date.parse(onboarding.invitation_restart_at);
  if (onboarding.first_login_at || (lastSignIn && !restartedBeforeNewLogin)) return { code: 'already_active', reason: 'החשבון כבר התחבר ל־TORAFF ולכן לא ניתן לשלוח לו הזמנה ראשונה.' };
  if (onboarding.first_invitation_at || onboarding.invitation_message_id) return { code: 'already_invited', reason: 'הזמנה ראשונה כבר נשלחה. ניתן לבדוק את מצבה בהיסטוריית השליחה.' };
  return null;
}