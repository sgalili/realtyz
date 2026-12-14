import { describe, expect, it } from 'vitest';
import { buildRecordingSeed, RECORDING_REAL_PHONES } from './demoRecordingSeed';

describe('recording workspace seed', () => {
  const seed = buildRecordingSeed('11111111-2222-3333-4444-555555555555', 'https://toraff.co.il');
  it('uses only the allowed real numbers, all other clients stay fictional', () => {
    const phones = seed.leads.map(l => l.phone_number);
    expect(phones.filter(p => (RECORDING_REAL_PHONES as readonly string[]).includes(p))).toHaveLength(2);
    for (const p of phones) expect((RECORDING_REAL_PHONES as readonly string[]).includes(p) || /^97250000000\d\d?$|^9725000000\d\d$/.test(p)).toBe(true);
  });
  it('keeps Rita off autopilot and links every client to a property', () => {
    expect(seed.leads.every(l => l.ai_autopilot === false && l.rita_mode === 'semi' && l.is_demo)).toBe(true);
    expect(seed.leadListings).toHaveLength(seed.leads.length);
    expect(seed.owners.length).toBeGreaterThan(0);
    expect(seed.listings.every(l => l.media_photos.every(u => u.startsWith('https://toraff.co.il/demo/properties/')))).toBe(true);
  });
});
