import { describe, expect, it } from 'vitest';
import { clientMessage, learnedSkips, openHouseNote, pickNewMatches } from './autoMatch.server';
import type { BuyerProperty } from './buyerMatching';

const prop = (id: string, extra: Partial<BuyerProperty> = {}): BuyerProperty => ({
  id, source: 'yad2', title: `רחוב ${id}`, address: '', city: 'חיפה', neighborhood: 'כרמל', price: 2000000, rooms: 4, sqm: 100,
  property_type: 'דירה', deal_type: 'sale', photos: [], url: `https://www.yad2.co.il/item/${id}`, attributes: {}, description: '', last_seen_at: null, ...extra,
});
const criteria = { city: 'חיפה', deal_type: 'sale' };

describe('automatic matching', () => {
  it('never offers a property twice and keeps to 3 per draft', () => {
    const memory = [{ property_key: 'yad2:a', property_url: null, neighborhood: 'כרמל', status: 'sent' }];
    const picked = pickNewMatches(criteria, ['a', 'b', 'c', 'd', 'e'].map(id => prop(id)), memory);
    expect(picked.map(p => p.id)).toEqual(['b', 'c', 'd']);
  });
  it('skips a neighborhood rejected twice with nothing sent there', () => {
    const memory = [1, 2].map(i => ({ property_key: `yad2:r${i}`, property_url: null, neighborhood: 'הדר', status: 'rejected' }));
    expect(learnedSkips(memory).has('הדר')).toBe(true);
    expect(pickNewMatches(criteria, [prop('x', { neighborhood: 'הדר' }), prop('y')], memory).map(p => p.id)).toEqual(['y']);
  });
  it('drops properties outside the client city', () => {
    expect(pickNewMatches(criteria, [prop('t', { city: 'תל אביב' })], [])).toEqual([]);
  });
  it('finds an open house in the ad and writes a short message without dashes', () => {
    expect(openHouseNote('דירה יפה. בית פתוח ביום שישי 10:00')).toBe('בית פתוח ביום שישי 10:00');
    const text = clientMessage('דנה כהן', [{ key: 'k', title: 'הרצל 5, 4 חדרים, כרמל', url: 'https://toraff.co.il/p/x', source: 'יד2', availability: '', must_haves: [], open_house: null, price: 2000000 }]);
    expect(text.startsWith('היי דנה, מצאתי נכס חדש')).toBe(true);
    expect(text).not.toMatch(/[—–]/);
  });
});
