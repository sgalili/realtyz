import { describe, expect, it } from 'vitest';
import { normalizeSiteOrigin } from '../../supabase/functions/_shared/siteOrigin';
import { whatsappSendApproved } from '../../supabase/functions/_shared/whatsappApproval';

describe('site address used for webhook hand-offs', () => {
  it('adds https:// to an address saved without it', () => {
    expect(normalizeSiteOrigin('realtyz.kalpiz.co.il')).toBe('https://realtyz.kalpiz.co.il');
  });
  it('keeps a full address and drops a trailing slash', () => {
    expect(normalizeSiteOrigin('https://toraff.co.il/')).toBe('https://toraff.co.il');
  });
  it('falls back to the main domain when nothing usable is saved', () => {
    expect(normalizeSiteOrigin('')).toBe('https://toraff.co.il');
    expect(normalizeSiteOrigin(undefined)).toBe('https://toraff.co.il');
    expect(normalizeSiteOrigin('not a url')).toBe('https://toraff.co.il');
  });
});

describe('manual WhatsApp send approval', () => {
  const lead = '11111111-1111-4111-8111-111111111111';
  it('refuses a send without approval', () => {
    expect(whatsappSendApproved(undefined, { leadId: lead, content: 'שלום', finalContent: 'שלום' })).toBe(false);
  });
  it('accepts the exact client and text', () => {
    expect(whatsappSendApproved({ lead_id: lead, content: 'שלום' }, { leadId: lead, content: 'שלום', finalContent: 'שלום' })).toBe(true);
  });
  it('refuses another client or another text', () => {
    expect(whatsappSendApproved({ lead_id: '22222222-2222-4222-8222-222222222222', content: 'שלום' }, { leadId: lead, content: 'שלום', finalContent: 'שלום' })).toBe(false);
    expect(whatsappSendApproved({ lead_id: lead, content: 'שלום' }, { leadId: lead, content: 'להתראות', finalContent: 'להתראות' })).toBe(false);
  });
  it('accepts a phone-only chat only for the exact number', () => {
    expect(whatsappSendApproved({ phone_number: '050-1234567', content: 'שלום' }, { phone: '972501234567', content: 'שלום', finalContent: 'שלום' })).toBe(true);
    expect(whatsappSendApproved({ phone_number: '050-7654321', content: 'שלום' }, { phone: '972501234567', content: 'שלום', finalContent: 'שלום' })).toBe(false);
    expect(whatsappSendApproved({ content: 'שלום' }, { content: 'שלום', finalContent: 'שלום' })).toBe(false);
  });
  it('a phone approval never stands in for a saved client', () => {
    expect(whatsappSendApproved({ phone_number: '0501234567', content: 'שלום' }, { leadId: lead, phone: '0501234567', content: 'שלום', finalContent: 'שלום' })).toBe(false);
  });
  it('accepts the text the sender saw before the invitation link was filled in', () => {
    expect(whatsappSendApproved({ lead_id: lead, content: 'הצטרפו {LINK}' }, { leadId: lead, content: 'הצטרפו {LINK}', finalContent: 'הצטרפו https://toraff.co.il/x' })).toBe(true);
  });
});
