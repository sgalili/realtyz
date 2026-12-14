/**
 * A campaign card's chat link remembers where the user left the campaigns page, so the chat's back
 * button returns there, to the same card and scroll position. Kept in sessionStorage because the
 * chat page replaces its own URL as it opens threads, which would drop router state.
 */
const LEAVE_KEY = 'toraff:campaign-chat-return';
const RESTORE_KEY = 'toraff:campaign-chat-restore';
export type CampaignChatReturn = { returnTo: string; scroll: number; batch: string; chat: string };

function read(key: string): CampaignChatReturn | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const v = value as Partial<CampaignChatReturn>;
    if (typeof v.returnTo !== 'string' || !v.returnTo.startsWith('/') || v.returnTo.startsWith('//') || typeof v.scroll !== 'number' || typeof v.batch !== 'string' || typeof v.chat !== 'string') return null;
    return { returnTo: v.returnTo, scroll: v.scroll, batch: v.batch, chat: v.chat };
  } catch { return null; }
}
export function rememberCampaignChatReturn(value: CampaignChatReturn) {
  try { sessionStorage.setItem(LEAVE_KEY, JSON.stringify(value)); } catch { /* optional */ }
}
/** For the chat's back button: the campaigns page to return to, only for the chat it was opened for. */
export function takeCampaignChatReturn(chat: string | null): CampaignChatReturn | null {
  const value = read(LEAVE_KEY);
  if (!value || !chat || value.chat !== chat) return null;
  try { sessionStorage.removeItem(LEAVE_KEY); sessionStorage.setItem(RESTORE_KEY, JSON.stringify(value)); } catch { /* optional */ }
  return value;
}
/** For the campaigns page: the card and scroll position to restore once, after coming back. */
export function takeCampaignChatRestore(): CampaignChatReturn | null {
  const value = read(RESTORE_KEY);
  try { sessionStorage.removeItem(RESTORE_KEY); } catch { /* optional */ }
  return value;
}
