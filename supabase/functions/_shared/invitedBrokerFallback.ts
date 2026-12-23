/** Safe instant reply when the site handler for a real invited broker fails; wording only, no tools or data. */
export function invitedBrokerFallbackText(gender: unknown): string {
  const g = String(gender ?? '').toLowerCase();
  const female = ['female', 'f', 'woman', 'אישה', 'נקבה'].includes(g);
  return female
    ? 'קיבלתי 🙏 אני חוזרת אלייך כאן עם תשובה בעוד כמה דקות.'
    : 'קיבלתי 🙏 אני חוזרת אליך כאן עם תשובה בעוד כמה דקות.';
}
