import { describe, it, expect } from 'vitest';
import { yad2LiveQueries } from './buyerSearch.server';
describe('yad2LiveQueries', () => {
  it('passes buyer filters into the live Yad2 search', () => {
    const [q] = yad2LiveQueries({ city:'הרצליה', budget_max:3500000, rooms_min:4.5, sqm_min:105, neighborhood:'נוף ים', deal_type:'sale' });
    expect(q).toMatchObject({ city:'הרצליה', max_price:3500000, rooms_min:4.5, sqm_min:105, preferred_neighborhood:'נוף ים', listing_type:'sale' });
    expect(q?.neighborhood).toBeUndefined();
    expect(q?.ai_search).toBe(true);
    expect(q?.query).toContain('הרצליה');
    expect(q?.query).toContain('לפחות 4.5 חדרים');
  });
  it('limits live searches to three cities', () => {
    expect(yad2LiveQueries({ cities:['א','ב','ג','ד'] })).toHaveLength(3);
  });
  it('passes comma-formatted buyer ranges without dropping either bound', () => {
    expect(yad2LiveQueries({ city:'הרצליה',budget_range:'3,000,000-4,000,000' })[0]).toMatchObject({min_price:3000000,max_price:4000000});
  });
});
