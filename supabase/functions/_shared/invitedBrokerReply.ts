/** The one-tap call button: curious enough to tap, and a tap is a clear yes to the call. */
export const BROKER_CALL_TAP_TITLE = 'איך אני נשמעת? 📞';

/** Generic interest never authorizes a call before a voice offer was accepted. */
export function acceptsInvitedBrokerCall(text: string, voiceAccepted: boolean): boolean {
  if (voiceAccepted && text.trim() === BROKER_CALL_TAP_TITLE) return true;
  return voiceAccepted && /^(כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו|יאללה|בטח|תתקשרי אליי|תתקשרי עכשיו|את מתקשרת|את מתקשרת אליי|מתי את מתקשרת|אפשר שיחה|כן אשמח)[.!?]*$/u.test(text.trim());
}