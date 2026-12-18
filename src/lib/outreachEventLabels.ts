/** Invitation journey labels, matched to the broker's gender. An automatic WhatsApp reply is never shown as a yes. */
export function outreachEventLabel(kind: string, gender?: string | null): string | null {
  const f = gender === 'female';
  const labels: Record<string, string> = {
    initial_reply_accepted: f ? 'הגיבה להזמנה' : 'הגיב להזמנה',
    positive_reply: f ? 'הגיבה בחיוב' : 'הגיב בחיוב',
    auto_reply_detected: 'התקבל מענה אוטומטי',
    auto_reply_nudge_sent: 'נשלחה פנייה אישית אחרי המענה האוטומטי',
    opted_out: f ? 'הסירה את עצמה' : 'הסיר את עצמו',
    first_login: f ? 'נכנסה לחשבון' : 'נכנס לחשבון',
  };
  return labels[kind] ?? null;
}
