import { describe, expect, it } from 'vitest';
import { aiCallCampaignEstimate, aiCallCampaignReady } from './aiCallCampaign';
import { ritaOutboundInputSchema } from './ritaVoice';
import { campaignServicePrice } from './campaignServicePricing';

const prices = [
  { action_key: 'ai_call_minute', label_he: 'שיחת טלפון AI', unit_he: 'דקה', price_agorot: 80 },
  { action_key: 'ivr_minute', label_he: 'הודעה טלפונית מוקלטת', unit_he: 'דקה', price_agorot: 20 },
];
describe('AI call campaign rules', () => {
  it('uses 3.2 credits per minute for AI calls', () => {
    expect(campaignServicePrice('ai-call', prices)?.credits).toBe(3.2);
    expect(aiCallCampaignEstimate(prices, 2, 3).total).toBe(19.2);
  });
  it('preserves IVR at 0.8 credits per minute', () => {
    expect(campaignServicePrice('ivr', prices)?.credits).toBe(0.8);
  });
  it.each([
    ['', 'נושא', 'נקודות', 'מטרה', 2, 3],
    ['voice', '', 'נקודות', 'מטרה', 2, 3],
    ['voice', 'נושא', '', 'מטרה', 2, 3],
    ['voice', 'נושא', 'נקודות', '', 2, 3],
    ['voice', 'נושא', 'נקודות', 'מטרה', 0, 3],
  ] as const)('does not arm an incomplete campaign %s %s %s %s %s %s', (voice, topic, points, goal, recipients, minutes) => {
    expect(aiCallCampaignReady(voice, topic, points, goal, recipients, minutes)).toBe(false);
  });
  it('arms only the fully configured voice/topic/audience/duration campaign', () => {
    expect(aiCallCampaignReady('voice', 'נושא', 'נקודות', 'מטרה', 2, 3)).toBe(true);
  });
  it('accepts a three-minute provider limit', () => {
    expect(ritaOutboundInputSchema.parse({ max_duration_seconds: 180 }).max_duration_seconds).toBe(180);
  });
  it.each([0, 59, 1801, 180.5])('rejects an invalid provider duration %s', value => {
    expect(ritaOutboundInputSchema.safeParse({ max_duration_seconds: value }).success).toBe(false);
  });
});