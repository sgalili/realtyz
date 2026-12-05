/** Safe instant reply when the site handler for a real invited broker fails; wording only, no tools or data. */
export function invitedBrokerFallbackText(gender: unknown): string {
  const g = String(gender ?? '').toLowerCase();
  const female = ['female', 'f', 'woman', 'אישה', 'נקבה'].includes(g);
  return female
    ? 'קיבלתי את ההודעה שלך. המשך ההזמנה לא הושלם כרגע; אני בודקת את התקלה ואחזור אלייך כאן.'
    : 'קיבלתי את ההודעה שלך. המשך ההזמנה לא הושלם כרגע; אני בודקת את התקלה ואחזור אליך כאן.';
}
