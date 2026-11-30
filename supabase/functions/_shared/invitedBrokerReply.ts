/** Generic interest never authorizes a call before a voice offer was accepted. */
export function acceptsInvitedBrokerCall(text: string, voiceAccepted: boolean): boolean {
  return voiceAccepted && /^(כן|כן בבקשה|אשמח|אשמח לשיחה|תתקשרי|התקשרי אליי|כן תתקשרי|אפשר להתקשר|אפשר להתקשר עכשיו|יאללה|בטח)[.!?]*$/u.test(text.trim());
}