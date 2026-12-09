import { describe, expect, it } from 'vitest';
import { buildDualSearchBlock, dualMatches, parseDualFilters } from '../../supabase/functions/_shared/dualPropertySearch';

describe('Rita dual property search', () => {
  const f = parseDualFilters('תמצאי לי 5 דירות 4 חדרים בהרצליה עד 3 מיליון', {}, ['הרצליה']);
  it('parses city, rooms and budget', () => {
    expect(f).toMatchObject({ city: 'הרצליה', rooms: 4, budgetMax: 3_000_000 });
  });
  it('keeps inactive and unpublished workspace properties', () => {
    const rows = [{ id: 'a', city: 'הרצליה', rooms: 4, asking_price: 2_800_000, status: 'inactive', is_published: false }, { id: 'b', city: 'רעננה', rooms: 4, asking_price: 2_000_000 }];
    expect(dualMatches(rows, f).map((r) => r.id)).toEqual(['a']);
  });
  it('reports both sources with counts even when empty', () => {
    const block = buildDualSearchBlock([], [{ id: 'a', city: 'הרצליה', rooms: 4, asking_price: 2_800_000 }], f, 5);
    expect(block).toContain('יד 2: נמצאו 0 התאמות');
    expect(block).toContain('מאגר המערכת (כל הנכסים של כל הלקוחות, פעילים ולא פעילים): נמצאו 1 התאמות');
  });
});
