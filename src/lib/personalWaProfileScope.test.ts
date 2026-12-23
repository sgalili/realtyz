import { describe, expect, it } from 'vitest';
import { personalWaLookupAllowed } from './personalWaProfileScope';

describe('personalWaLookupAllowed', () => {
  it('allows the caller\'s own saved number in either format', () => {
    expect(personalWaLookupAllowed('0521234567', ['972521234567'], false)).toBe(true);
    expect(personalWaLookupAllowed('0521234567', [null, '052-123-4567'], false)).toBe(true);
  });
  it('allows a client saved in the caller\'s workspace', () => {
    expect(personalWaLookupAllowed('0521234567', [], true)).toBe(true);
  });
  it('refuses any other number', () => {
    expect(personalWaLookupAllowed('0529999999', ['972521234567', null], false)).toBe(false);
    expect(personalWaLookupAllowed('0529999999', [], false)).toBe(false);
  });
});
