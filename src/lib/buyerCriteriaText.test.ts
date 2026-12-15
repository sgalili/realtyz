import { describe, expect, it } from 'vitest';
import { normalizeBuyerCriteria, parseRequirementText } from './buyerCriteriaText';
import { missingCriticalCriteria, rankBuyerProperties, type BuyerProperty } from './buyerMatching';

const prop = (p: Partial<BuyerProperty>): BuyerProperty => ({ id: 'x', source: 'yad2', title: '', address: '', city: 'הרצליה', neighborhood: '', price: 2400000, rooms: 4, sqm: 100, property_type: 'דירה', deal_type: 'sale', photos: [], url: null, attributes: {}, description: '', last_seen_at: null, ...p });

describe('requirement chips become criteria', () => {
  it('reads rooms and city from one chip', () => {
    expect(parseRequirementText('3-4 חדרים הרצליה')).toMatchObject({ city: 'הרצליה', rooms_min: 3, rooms_max: 4, rest: '' });
  });
  it('reads budgets in shekels and millions', () => {
    expect(parseRequirementText('עד 2600000 ש״ח').budget_max).toBe(2600000);
    expect(parseRequirementText('פינוי בינוי עד 2.3 מיליון')).toMatchObject({ budget_max: 2300000, rest: 'פינוי בינוי' });
  });
  it('fills the card so the search is not blocked for a missing city', () => {
    const c = normalizeBuyerCriteria({ deal_type: 'sale', requirements: ['3-4 חדרים הרצליה', 'עד 2600000 ש״ח'] });
    expect(c).toMatchObject({ city: 'הרצליה', rooms_min: 3, rooms_max: 4, budget_max: 2600000, requirements: [] });
    expect(missingCriticalCriteria(c)).toEqual([]);
  });
  it('drops properties with the wrong room count and treats a zero price as unknown', () => {
    const c = { deal_type: 'sale', requirements: ['3-4 חדרים הרצליה', 'עד 2600000 ש״ח'] };
    const ranked = rankBuyerProperties(c, [prop({ id: 'six', rooms: 6, price: 0 }), prop({ id: 'five', rooms: 5, price: 2590000 }), prop({ id: 'four', rooms: 4 }), prop({ id: 'free', rooms: 3, price: 0 })]);
    expect(ranked.map(p => p.id)).toEqual(['four', 'free']);
    expect(ranked[0]!.match_mismatches).toEqual([]);
  });
});
