import { describe, expect, it } from 'vitest';
import { personalWaCampaignInput } from './personalWhatsAppCampaignPolicy';
describe('personal campaign identity', () => {
  it('ignores a supplied name and saves the first message line instead', () => {
    const campaign = personalWaCampaignInput.parse({ workspace: '00000000-0000-4000-8000-000000000001', batch: '00000000-0000-4000-8000-000000000002', kind: 'contact', targets: [{ id: '972546811841@c.us', name: 'שי גלילי' }], message: 'נכס חדש בהרצליה\nפרטים ותמונות', campaignName: 'שם ישן', acknowledged: true });
    expect(campaign.campaignName).toBe('נכס חדש בהרצליה');
  });
});
