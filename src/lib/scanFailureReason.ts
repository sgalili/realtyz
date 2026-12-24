// Turns a raw WhatsApp scan failure into a short Hebrew reason the broker can act on.
export function scanFailureReason(raw: string | null | undefined): string {
  const text = String(raw ?? '');
  const inner = text.match(/\(([\s\S]*)\)\s*$/)?.[1] ?? text;
  if (/[֐-׿]/.test(inner) && !/^הסריקה לא הושלמה/.test(inner)) return inner;
  const t = inner.toLowerCase();
  if (/payment|credit|402|billing|quota/.test(t)) return 'ניתוח השיחה לא זמין כרגע בגלל מגבלת שימוש בשירות הניתוח. נסו שוב בעוד שעה';
  if (/timeout|timed out|abort|deadline/.test(t)) return 'הוואטסאפ האישי לא הגיב בזמן. נסו שוב בעוד דקה';
  if (/401|403|unauthori|not ?authori|notauthorized|instance|logged ?out|qr/.test(t)) return 'החיבור האישי לוואטסאפ התנתק. חברו אותו מחדש בסריקת QR ונסו שוב';
  if (/404|not found|chat/.test(t)) return 'לא נמצאה שיחה עם המספר הזה בוואטסאפ האישי';
  if (/429|rate|too many/.test(t)) return 'יותר מדי בקשות לוואטסאפ ברגע זה. נסו שוב בעוד דקה';
  if (/fetch|network|econn|socket|dns/.test(t)) return 'אין כרגע תקשורת עם שרת הוואטסאפ. נסו שוב בעוד דקה';
  return 'הסריקה לא הסתיימה. לחצו שוב על סרוק עכשיו';
}
