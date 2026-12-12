import { expect, it } from 'vitest';
import data from './emojiData.json';
it('contains complete Unicode categories and skin variants instead of a short preset', () => {
  expect(data.length).toBe(1923);
  expect(data.find(entry => entry.emoji === '😀')?.order).toBe(1);
  expect(data.some(entry => entry.emoji === '🇮🇱' && entry.group === 9)).toBe(true);
  expect(data.find(entry => entry.emoji === '👍')?.skins).toContain('👍🏽');
  expect(new Set(data.map(entry => entry.group))).toEqual(new Set([0, 1, 3, 4, 5, 6, 7, 8, 9]));
});