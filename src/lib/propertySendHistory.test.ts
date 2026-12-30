import { describe, expect, it } from 'vitest';
import { findSend, propertyFingerprint, significantChange, sendRecord, type PropertySend } from './propertySendHistory';
import type { BuyerProperty } from './buyerMatching';

const base: BuyerProperty = { id: 'ad1', source: 'yad2', title: 'דירה', address: 'הרצל 12', city: 'הרצליה', neighborhood: '', price: 3000000, rooms: 4, sqm: 101,
  property_type: '', deal_type: 'sale', photos: [], url: 'https://www.yad2.co.il/item/ad1?x=1', attributes: {}, description: '', last_seen_at: null };
const sent = (p: BuyerProperty, extra: Partial<PropertySend> = {}): PropertySend => ({ id: 's', lead_id: 'l', sent_at: '2026-12-01T10:00:00Z', response: 'none', response_note: null, responded_at: null, ...sendRecord(p, null), ...extra } as PropertySend);

describe('property send history', () => {
  it('recognizes the same ad and the same property published again', () => {
    const s = sent(base);
    expect(findSend(base, [s])).toBe(s);
    const republished = { ...base, id: 'ad2', url: 'https://www.yad2.co.il/item/ad2', address: 'הרצל 12', sqm: 100 };
    expect(findSend(republished, [s])).toBe(s);
    expect(findSend({ ...republished, address: 'סוקולוב 3' }, [s])).toBeNull();
  });
  it('needs a street to match by details', () => {
    expect(propertyFingerprint({ ...base, address: '' })).toBeNull();
  });
  it('shows it again only after a real price drop', () => {
    const s = sent(base);
    expect(significantChange({ ...base, price: 2990000 }, s)).toBeNull();
    expect(significantChange({ ...base, price: 2850000 }, s)).toContain('המחיר ירד');
  });
});
