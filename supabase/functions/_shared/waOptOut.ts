/**
 * Removal requests in WhatsApp (anti spam law): a short reply that only asks to stop.
 * Kept strict on purpose, so a normal sentence that happens to contain the word never blocks a client.
 */
const OPT_OUT = /^(?:הסרה|הסר|להסרה|הסירו|הסירו אותי|תסירו|תסירו אותי|הסר אותי|תסיר אותי|תסירי אותי|הסירי אותי|לא מעוניין|לא מעוניינת|לא רלוונטי|תפסיקו|תפסיק|תפסיקי|די|stop|unsubscribe|remove)[.!\s]*$/i;

export function isOptOutText(text: string | null | undefined): boolean {
  const t = String(text ?? '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim();
  return t.length > 0 && t.length <= 30 && OPT_OUT.test(t);
}

/** A short "no" to an invitation or a reminder: removal words plus a plain no. Automatic reminders stop for it. */
const DECLINE = /^(?:לא|לא תודה|תודה לא|לא צריך|לא צריכה|לא רוצה|אין צורך|לא מעוניין(?:ת)?(?: כרגע| תודה| לדבר(?: איתך| אתך)?)?|לא רלוונטי(?: לי)?|לא בשבילי|עזבי|עזוב|no|no thanks)$/i;
export function isDeclineText(text: string | null | undefined): boolean {
  const t = String(text ?? '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[.,!?\s]+/g, ' ').trim();
  return isOptOutText(text) || (t.length > 0 && t.length <= 30 && DECLINE.test(t));
}

/** Same words as SQL is_removal_request: these put the broker on the removal list; any other "no" only stops reminders. */
const REMOVAL = /(הסר|להסיר|תסיר|הסירו|תורידו אותי|הורידו אותי|תפסיק|הפסיקו|אל תשלח|לא לשלוח|לא ליצור (?:איתי |אתי )?קשר|אל תיצרו (?:איתי |אתי )?קשר|לא לפנות אליי|אל תפנו אליי|stop|unsubscribe)/i;
export function isRemovalRequestText(text: string | null | undefined): boolean {
  return REMOVAL.test(String(text ?? ''));
}

/** A written request, of any length, to stop all contact and take the account or listings off the site. */
const KEEP_CONTACT = /(לא להסיר|אל תסיר|לא תסיר|בלי להסיר)/;
export function isFullRemovalRequestText(text: string | null | undefined): boolean {
  const t = String(text ?? '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim();
  return t.length > 0 && t.length <= 600 && REMOVAL.test(t) && !KEEP_CONTACT.test(t);
}

/** The removal line every campaign message to a private contact carries, unless the text already offers removal. */
export const OPT_OUT_FOOTER = 'להסרה מקבלת הודעות, השיבו "הסרה"';
export function withOptOutFooter(message: string): string {
  if (/הסרה|להסרה|unsubscribe/i.test(message)) return message;
  const body = message.trim() === '\u200f' ? '' : message.trimEnd();
  return body ? `${body}\n\n${OPT_OUT_FOOTER}` : OPT_OUT_FOOTER;
}

export const phoneTail = (phone: string | null | undefined) => String(phone ?? '').replace(/\D/g, '').slice(-9);
