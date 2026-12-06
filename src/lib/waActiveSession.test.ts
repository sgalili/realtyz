import { describe, expect, it } from 'vitest';
import { activeSessionFailure, ACTIVE_WHATSAPP_SESSION_MS } from '../../supabase/functions/_shared/waActiveSession';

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
});
