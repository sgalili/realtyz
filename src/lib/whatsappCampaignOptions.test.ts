import { describe, expect, it } from 'vitest';
import { acceptsWaMedia, campaignNameFromContent, emptyWhatsAppActions, whatsappActionsSchema } from './whatsappCampaignOptions';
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