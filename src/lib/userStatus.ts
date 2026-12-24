// One definition of a user's stage, for the users window and Rita's chats alike (Shay's definitions):
// waiting: invited and not signed in, has not answered; stuck: still joining and did not complete a step
// (wrote back but did not sign in, or signed in and did not act within 3 days); new: signed in by OTP, at most one
// real action; active: more than one real action and acted in the last 3 days; dormant: was active, 3 days without acting.
export type UserStatusKey = 'waiting' | 'new' | 'active' | 'dormant' | 'stuck';
const DAY = 86_400_000;

export function userStatusKey(i: { invitedNotSignedIn: boolean; wroteBack: boolean; since: string; actions: number; lastActionAt: string | null; now?: number }): UserStatusKey {
  const now = i.now ?? Date.now();
  if (i.invitedNotSignedIn) return i.wroteBack ? 'stuck' : 'waiting';
  if (i.actions <= 1) return now - Date.parse(i.since) < 3 * DAY ? 'new' : 'stuck';
  const ref = i.lastActionAt && i.lastActionAt >= i.since ? i.lastActionAt : i.since;
  return now - Date.parse(ref) < 3 * DAY ? 'active' : 'dormant';
}

/** The thin frame color of each status, the same colors as the users window. */
export const USER_STATUS_FRAME: Record<UserStatusKey, string> = {
  new: 'border-rita-semi', active: 'border-success', dormant: 'border-warning', stuck: 'border-destructive', waiting: 'border-sky-500',
};
export const USER_STATUS_LABEL: Record<UserStatusKey, string> = { new: 'חדש', active: 'פעיל', dormant: 'רדום', stuck: 'תקוע', waiting: 'ממתין' };
