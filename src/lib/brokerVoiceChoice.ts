/** A login-link refusal is not consent to audio, a call or an unsubscribe request. */
export function brokerVoiceChoice(text: string): 'accept' | 'decline' | 'stop' | 'question' {
  const value = text.trim().replace(/[.!?]+$/u, '');
  if (/הסרה|תפסיקי|אל תשלחי לי יותר|unsubscribe|^stop$/iu.test(value)) return 'stop';
  if (/^(לא|לא תודה|לא מעוניין|לא מעוניינת)$/u.test(value) || /(?:לא מעוניי?[נןת]*|לא רוצה|בלי|אין צורך|אל תשלחי).*(?:קישור|התחברות|מוקלט|הקלט|קולי)/u.test(value)) return 'decline';
  if (/^(כן|כן בבקשה|אשמח|בטח|יאללה|בהחלט|מעוניין|מעוניינת|כן אשמח)[.!?]*$/u.test(value) || /^(?:כן[, ]+)?(?:תשלחי|שלחי|תשלחו|שלחו|אשמח לקבל).*(?:קישור|התחברות|כניסה)/u.test(value)) return 'accept';
  return 'question';
}