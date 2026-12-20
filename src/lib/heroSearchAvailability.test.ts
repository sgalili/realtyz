import { describe, expect, it } from 'vitest';
import { isHeroSearchEmpty, setHeroSearchEmpty } from './heroSearchAvailability';

describe('heroSearchAvailability', () => {
  it('tracks the empty state per key', () => {
    expect(isHeroSearchEmpty('a')).toBe(false);
    setHeroSearchEmpty('a', true);
    expect(isHeroSearchEmpty('a')).toBe(true);
    expect(isHeroSearchEmpty('b')).toBe(false);
    setHeroSearchEmpty('a', false);
    expect(isHeroSearchEmpty('a')).toBe(false);
  });
});
