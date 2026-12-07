import { describe, expect, it } from 'vitest';
import { curateVoices, hebrewVoiceName } from './curatedVoices';

const v = (id: string, name: string, gender: 'female' | 'male') => ({ id, name, previewUrl: null, gender });
describe('curated voice list', () => {
  it('keeps at most three female and three male voices with Hebrew names', () => {
    const rows = [v('1', 'Sarah', 'female'), v('2', 'Laura', 'female'), v('3', 'Alice', 'female'), v('4', 'Lily', 'female'), v('5', 'Roger', 'male'), v('6', 'Eric', 'male'), v('7', 'Chris', 'male'), v('8', 'Bill', 'male'), v('9', 'Shay Galili', 'male')];
    const out = curateVoices(rows, new Set(['5']));
    expect(out.map(row => row.label)).toEqual(['שרה', 'לורה', 'אליס', 'אריק', 'כריס', 'ביל']);
  });
  it('drops English descriptions and unknown names', () => {
    expect(hebrewVoiceName('Sarah - Mature, Reassuring')).toBe('שרה');
    expect(hebrewVoiceName('Shay Galili')).toBeNull();
  });
});
