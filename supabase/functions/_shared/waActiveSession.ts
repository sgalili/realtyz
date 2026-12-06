export const ACTIVE_WHATSAPP_SESSION_MS = 24 * 60 * 60 * 1000;

export function activeSessionFailure(input: { leadId: string | null; inboundError: unknown; inboundCount: number }): string | null {
  if (!input.leadId) return 'שיחה פעילה ניתנת לאימות רק עבור ליד שמור במערכת';
  if (input.inboundError) return 'אימות חלון השיחה אינו זמין כרגע';
  return input.inboundCount > 0 ? null : 'חלון 24 השעות סגור; נדרשת תבנית Meta מאושרת';
}
