export type DeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed' | 'pending';
export function providerDeliveryStatus(metadata: unknown): DeliveryStatus {
  if (!metadata || typeof metadata !== 'object') return 'sent';
  const status = (metadata as Record<string, unknown>).status;
  if (status === 'read' || status === 'delivered' || status === 'failed') return status;
  if (status === 'pending' || status === 'queued' || status === 'sending') return 'pending';
  return 'sent';
}
export function unreadIncoming(incoming: boolean, read: boolean | null | undefined) {
  return incoming && read !== true;
}

/** A short, safe Hebrew explanation for the failed-delivery disclosure in a bubble. */
export function messageFailureReason(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object') return 'ההודעה לא נמסרה. יש לנסות שוב לאחר בדיקת החיבור.';
  const value = metadata as Record<string, unknown>;
  const errors = Array.isArray(value.status_errors) ? value.status_errors : [];
  const first = (errors[0] && typeof errors[0] === 'object' ? errors[0] : {}) as Record<string, unknown>;
  const code = Number(first.code ?? 0);
  if (code === 131047) return 'עברו יותר מ24 שעות מההודעה האחרונה של הנמען. נדרשת תבנית מאושרת לפתיחת שיחה מחדש.';
  // Meta gives 131026 for a number that blocked the business, cannot get messages from businesses, or has no WhatsApp.
  // When earlier messages to the same number were delivered, the number is active and the cause is on the recipient's side.
  if (code === 131026) return 'Meta לא מסרה את ההודעה למספר הזה. הסיבות השכיחות: הנמען חסם את המספר הרשמי, או שהוא לא מקבל הודעות מעסקים. אם הודעות קודמות אליו נמסרו, המספר פעיל, ושליחה חוזרת מהמספר הרשמי כנראה תיכשל שוב.';
  if (code === 130472) return 'Meta לא שלחה את ההודעה כי המספר הזה נכלל בניסוי של Meta שמגביל הודעות שיווקיות. שליחה חוזרת מהמספר הרשמי תיכשל גם היא.';
  if (code === 131049) return 'Meta עצרה את ההודעה כי הנמען קיבל לאחרונה הרבה הודעות שיווקיות מעסקים. אפשר לנסות שוב בעוד יום או יומיים.';
  if (code === 131042) return 'השליחה נעצרה בגלל בעיה באמצעי התשלום של חשבון וואטסאפ העסקי.';
  if (code === 131031) return 'חשבון וואטסאפ העסקי מוגבל כרגע. יש לבדוק את מצב החשבון.';
  const raw = String(value.error ?? first.message ?? first.title ?? '').trim();
  if (/blocked list/i.test(raw)) return 'המספר נמצא ברשימת חסימה ולכן ההודעה לא נשלחה.';
  if (/username|password|token|unauthorized|authentication/i.test(raw)) return 'חיבור שירות ההודעות אינו תקין. יש לבדוק את פרטי החיבור.';
  if (/24 hours|re.?engagement/i.test(raw)) return 'עברו יותר מ24 שעות מההודעה האחרונה של הנמען. נדרשת תבנית מאושרת לפתיחת שיחה מחדש.';
  if (/[א-ת]/.test(raw)) return raw.slice(0, 300);
  return 'שירות ההודעות דיווח שההודעה לא נמסרה. יש לבדוק את החיבור ואת זמינות הנמען ולנסות שוב.';
}
