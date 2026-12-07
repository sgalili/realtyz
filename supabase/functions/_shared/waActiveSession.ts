export const ACTIVE_WHATSAPP_SESSION_MS = 24 * 60 * 60 * 1000;

export function activeSessionFailure(input: { leadId: string | null; inboundError: unknown; inboundCount: number }): string | null {
  if (!input.leadId) return 'שיחה פעילה ניתנת לאימות רק עבור ליד שמור במערכת';
  if (input.inboundError) return 'אימות חלון השיחה אינו זמין כרגע';
  return input.inboundCount > 0 ? null : 'חלון 24 השעות סגור; נדרשת תבנית Meta מאושרת';
}

export type CampaignWhatsAppDelivery =
  | { kind: 'active' }
  | { kind: 'template' }
  | { kind: 'failed'; reason: string };

/** Free text is allowed only after a verified inbound reply; otherwise use the approved fallback. */
export function resolveCampaignWhatsAppDelivery(input: {
  hasTemplate: boolean;
  allowActiveSession: boolean;
  leadId: string | null;
  inboundError: unknown;
  inboundCount: number;
}): CampaignWhatsAppDelivery {
  if (input.allowActiveSession && input.leadId && !input.inboundError && input.inboundCount > 0) return { kind: 'active' };
  if (input.hasTemplate) return { kind: 'template' };
  if (!input.allowActiveSession) return { kind: 'failed', reason: 'שליחה המונית בוואטסאפ מחייבת תבנית מאושרת של Meta (Template) — בחר תבנית לפני השיגור' };
  return { kind: 'failed', reason: activeSessionFailure(input) ?? 'אימות חלון השיחה נכשל' };
}
