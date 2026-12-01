/** Safe instant reply when the site handler for a real invited broker fails; wording only, no tools or data. */
export function invitedBrokerFallbackText(gender: unknown): string {
  const g = String(gender ?? '').toLowerCase();
  const female = ['female', 'f', 'woman', 'אישה', 'נקבה'].includes(g);
  return female
    ? 'קיבלתי את ההודעה שלך, תודה! 🙏 אני בודקת ואחזור אלייך כאן בעוד רגע. בינתיים אפשר להיכנס לחשבון ולפתוח את התפריט הימני:\nhttps://toraff.co.il/auth'
    : 'קיבלתי את ההודעה שלך, תודה! 🙏 אני בודקת ואחזור אליך כאן בעוד רגע. בינתיים אפשר להיכנס לחשבון ולפתוח את התפריט הימני:\nhttps://toraff.co.il/auth';
}
