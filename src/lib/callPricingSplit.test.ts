import { describe, expect, it } from 'vitest';
import { campaignServicePrice } from './campaignServicePricing';
import { whatsappActionPrice } from './whatsappCampaignOptions';
const prices = [
  { action_key: 'ai_call_minute', label_he: 'שיחת טלפון AI', unit_he: 'דקה', price_agorot: 80 },
  { action_key: 'ivr_minute', label_he: 'הודעה מוקלטת IVR', unit_he: 'דקה', price_agorot: 20 },
  { action_key: 'rita_chat', label_he: 'צ׳אט', unit_he: 'שיחה', price_agorot: 25 },
];
describe('AI call vs IVR pricing', () => {
  it('AI phone call costs 3.2 credits per minute', () => {
    expect(campaignServicePrice('voice', prices)?.credits).toBe(3.2);
    expect(whatsappActionPrice('call', prices)?.credits).toBe(3.2);
  });
  it('IVR recorded message stays 0.8 credits per minute', () => {
    expect(campaignServicePrice('ivr', prices)?.credits).toBe(0.8);
    expect(whatsappActionPrice('ivr', prices)?.credits).toBe(0.8);
  });
});
