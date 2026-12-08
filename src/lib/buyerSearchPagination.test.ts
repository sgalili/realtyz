import { describe, expect, it } from 'vitest';
import { buyerMatchPage } from './buyerSearchPagination';
import { normalizeBuyerProperty } from './buyerMatching';

const matches = Array.from({ length:23 },(_,index) => normalizeBuyerProperty({ id:String(index + 1),city:'הרצליה',deal_type:'sale',price:3_000_000 },'yad2'));

describe('buyer match pagination', () => {
  it('returns only ten ranked results at each requested offset', () => {
    expect(buyerMatchPage(matches,0).matches.map(row => row.id)).toEqual(['1','2','3','4','5','6','7','8','9','10']);
    expect(buyerMatchPage(matches,10).matches.map(row => row.id)).toEqual(['11','12','13','14','15','16','17','18','19','20']);
    expect(buyerMatchPage(matches,20).matches.map(row => row.id)).toEqual(['21','22','23']);
  });

  it('reports whether another page exists without returning the remaining results', () => {
    expect(buyerMatchPage(matches,0)).toMatchObject({ total:23,hasMore:true });
    expect(buyerMatchPage(matches,20)).toMatchObject({ total:23,hasMore:false });
    expect(buyerMatchPage(matches,0).matches).toHaveLength(10);
  });
});
