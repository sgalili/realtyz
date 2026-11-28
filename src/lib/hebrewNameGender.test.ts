import { expect, it } from 'vitest';
import { classifyHebrewName } from './hebrewNameGender';
it('classifies clear names', () => { expect(classifyHebrewName('משה כהן').gender).toBe('male'); expect(classifyHebrewName('עו״ד יעל לוי').gender).toBe('female'); });
it('keeps unisex names unknown', () => { for (const n of ['עדי','נועם','אור','טל','אביב','אריאל','דניאל','שחר','ים','גלי','אופיר']) expect(classifyHebrewName(`${n} לוי`).gender).toBe('unknown'); });
it('extracts personal names after office prefixes', () => {
  expect(classifyHebrewName('משרד תיווך דוד לוי').gender).toBe('male');
  expect(classifyHebrewName('נכסי יעל כהן').gender).toBe('female');
});
it('recognizes common transliterations and nicknames', () => {
  expect(classifyHebrewName('Real Estate Natalie Cohen').gender).toBe('female');
  expect(classifyHebrewName('Doli Idelson').gender).toBe('female');
  expect(classifyHebrewName('אודי ויטמן').gender).toBe('male');
});
it('never guesses gender from a business suffix', () => {
  expect(classifyHebrewName('משרד נכסים').gender).toBe('unknown');
  expect(classifyHebrewName('הבית שלי').gender).toBe('unknown');
});
