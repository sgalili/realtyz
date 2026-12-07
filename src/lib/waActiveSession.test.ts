import { describe, expect, it } from 'vitest';
import { activeSessionFailure, ACTIVE_WHATSAPP_SESSION_MS, resolveCampaignWhatsAppDelivery } from '../../supabase/functions/_shared/waActiveSession';

describe('official WhatsApp active-session sends', () => {
  it('uses exactly a 24-hour window and allows a saved lead with a recent inbound reply', () => {
    expect(ACTIVE_WHATSAPP_SESSION_MS).toBe(86_400_000);
    expect(activeSessionFailure({ leadId: 'lead-1', inboundError: null, inboundCount: 1 })).toBeNull();
  });
  it('blocks pasted recipients, closed windows and unavailable verification', () => {
    expect(activeSessionFailure({ leadId: null, inboundError: null, inboundCount: 1 })).toContain('ליד שמור');
    expect(activeSessionFailure({ leadId: 'lead-1', inboundError: null, inboundCount: 0 })).toContain('חלון 24 השעות סגור');
    expect(activeSessionFailure({ leadId: 'lead-1', inboundError: new Error('read failed'), inboundCount: 0 })).toContain('אינו זמין');
  });
  it('uses free text only for a saved lead with a verified active conversation', () => {
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: true, allowActiveSession: true, leadId: 'lead-1', inboundError: null, inboundCount: 1 })).toEqual({ kind: 'active' });
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: true, allowActiveSession: true, leadId: 'lead-1', inboundError: null, inboundCount: 0 })).toEqual({ kind: 'template' });
  });
  it('uses the approved fallback for pasted recipients or unavailable session verification', () => {
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: true, allowActiveSession: true, leadId: null, inboundError: null, inboundCount: 0 })).toEqual({ kind: 'template' });
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: true, allowActiveSession: true, leadId: 'lead-1', inboundError: new Error('read failed'), inboundCount: 0 })).toEqual({ kind: 'template' });
  });
  it('still blocks free text without an approved fallback outside the active window', () => {
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: false, allowActiveSession: true, leadId: 'lead-1', inboundError: null, inboundCount: 0 })).toEqual({ kind: 'failed', reason: 'חלון 24 השעות סגור; נדרשת תבנית Meta מאושרת' });
    expect(resolveCampaignWhatsAppDelivery({ hasTemplate: false, allowActiveSession: false, leadId: 'lead-1', inboundError: null, inboundCount: 1 }).kind).toBe('failed');
  });
});
