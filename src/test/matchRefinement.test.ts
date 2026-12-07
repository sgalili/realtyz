import { describe, it, expect } from 'vitest';
import { refineMatches } from '@/lib/matchRefinement';
const items = [{ title: 'דירה עם מרפסת וחניה' }, { title: 'דירה עם חניה' }, { title: 'פנטהאוז' }];
describe('refineMatches', () => {
  it('keeps everything without keywords', () => expect(refineMatches(items, ' ')).toHaveLength(3));
  it('requires every keyword and keeps rank order', () => expect(refineMatches(items, 'חניה, מרפסת').map(i => i.title)).toEqual(['דירה עם מרפסת וחניה']));
});
