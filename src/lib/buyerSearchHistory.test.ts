import { describe, expect, it } from 'vitest';
import type { BuyerProperty } from './buyerMatching';
import { mergeBuyerSearchHistory } from './buyerSearchHistory';

function property(id: string, title: string): BuyerProperty {
  return { id, source: 'crm', title } as BuyerProperty;
}

describe('saved buyer search history', () => {
  it('keeps every distinct result with the latest search first', () => {
    const latest = [property('new', 'הנכס מהאיתור האחרון')];
    const earlier = [[property('old', 'נכס קודם')]];
    expect(mergeBuyerSearchHistory(latest, earlier).map(item => item.id)).toEqual(['new', 'old']);
  });

  it('deduplicates a property reappearing in a later search without moving it backwards', () => {
    const latest = [property('shared', 'נכס שחזר'), property('new', 'נכס חדש')];
    const earlier = [[property('shared', 'גרסה ישנה'), property('old', 'נכס קודם')]];
    const merged = mergeBuyerSearchHistory(latest, earlier);
    expect(merged.map(item => item.id)).toEqual(['shared', 'new', 'old']);
    expect(merged[0]?.title).toBe('נכס שחזר');
  });
});
