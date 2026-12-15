import { describe, expect, it } from 'vitest';
import { buildRecordingSeed, RECORDING_REAL_CONTACT } from './demoRecordingSeed';

describe('recording workspace seed', () => {
  const seed = buildRecordingSeed('11111111-2222-3333-4444-555555555555', 'https://toraff.co.il');
  it('uses only the allowed real numbers, all other clients stay fictional', () => {
    const phones = seed.leads.map(l => l.phone_number);
    const yoram = seed.leads.filter(l => l.phone_number === RECORDING_REAL_CONTACT.phone);
    expect(yoram.map(l => l.full_name)).toEqual(['יורם וקנין']);
    for (const p of phones) expect(p === RECORDING_REAL_CONTACT.phone || /^9725000000\d\d$/.test(p)).toBe(true);
  });
  it('keeps Rita off autopilot and links every client to a property', () => {
    expect(seed.leads.every(l => l.ai_autopilot === false && l.rita_mode === 'semi' && l.is_demo)).toBe(true);
    expect(seed.leadListings).toHaveLength(seed.leads.length);
    expect(seed.leads.every(l => !('lead_category' in l))).toBe(true);
    expect(seed.owners.length).toBeGreaterThan(0);
    expect(seed.listings.every(l => Number(l.affiliate_tier4_amount) > 0)).toBe(true);
    expect(seed.listings.every(l => l.media_photos.every(u => u.startsWith('https://toraff.co.il/demo/properties/')))).toBe(true);
  });
});
