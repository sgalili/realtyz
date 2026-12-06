import { describe, expect, it } from 'vitest';
import { acceptsWaMedia, campaignNameFromContent, emptyWhatsAppActions, whatsappActionsSchema, whatsappActionPrice, canEnableWhatsAppAction } from './whatsappCampaignOptions';
describe('WhatsApp campaign options', () => {
  it('supports all eight independent Rita selections and defaults to no follow-up', () => {
    expect(emptyWhatsAppActions).toEqual({ call: false, chat: false, ivr: false, topic: '' });
    for (let mask = 0; mask < 8; mask++) {
      const actions = { call: Boolean(mask & 1), chat: Boolean(mask & 2), ivr: Boolean(mask & 4), topic: 'נכס בהרצליה' };
      expect(whatsappActionsSchema.parse(actions)).toEqual(actions);
    }
    expect(whatsappActionsSchema.safeParse({ call: 1, chat: false, ivr: false, topic: '' }).success).toBe(false);
  });
  it('uses only the first content line for official campaign identity', () => {
    expect(campaignNameFromContent('  נכס חדש בהרצליה\nפרטים על הנכס')).toBe('נכס חדש בהרצליה');
    expect(campaignNameFromContent('')).toBe('');
  });
  it('caps supported files at 25MB and rejects executable/empty files', () => {
    expect(acceptsWaMedia('application/pdf', 25 * 1024 * 1024)).toBe(true);
    expect(acceptsWaMedia('application/pdf', 25 * 1024 * 1024 + 1)).toBe(false);
    expect(acceptsWaMedia('application/x-msdownload', 20)).toBe(false);
    expect(acceptsWaMedia('image/jpeg', 0)).toBe(false);
  });
  it('restricts story files to images/videos, not documents or audio', () => {
    expect(acceptsWaMedia('image/jpeg', 20, true)).toBe(true);
    expect(acceptsWaMedia('video/mp4', 20, true)).toBe(true);
    expect(acceptsWaMedia('application/pdf', 20, true)).toBe(false);
    expect(acceptsWaMedia('audio/mpeg', 20, true)).toBe(false);
  });
});
describe('configured Rita action costs', () => {
  const prices = [{ action_key: 'rita_chat', price_agorot: 0.2, unit_he: 'הודעה' }, { action_key: 'ai_call_minute', price_agorot: 20, unit_he: 'דקה' }, { action_key: 'whatsapp_marketing', price_agorot: 25, unit_he: 'הודעה' }];
  it('prices Rita chat from its own action rather than a marketing message', () => { expect(whatsappActionPrice('chat', prices)).toEqual({ credits: 0.008, unit: 'הודעה' }); });
  it('uses the configured minute price for calls and IVR', () => { expect(whatsappActionPrice('call', prices)).toEqual({ credits: 0.8, unit: 'דקה' }); expect(whatsappActionPrice('ivr', prices)).toEqual({ credits: 0.8, unit: 'דקה' }); });
  it('does not invent a price when configuration is missing', () => { expect(whatsappActionPrice('chat', [])).toBeNull(); });
});

describe('Rita action consent', () => {
  it('requires checked consent before any action can be enabled', () => { expect(canEnableWhatsAppAction(false, { credits: 0.8 }, false)).toBe(false); expect(canEnableWhatsAppAction(true, { credits: 0.8 }, false)).toBe(true); });
  it('blocks activation with missing or failed pricing', () => { expect(canEnableWhatsAppAction(true, null, false)).toBe(false); expect(canEnableWhatsAppAction(true, { credits: 0.8 }, true)).toBe(false); });
});
