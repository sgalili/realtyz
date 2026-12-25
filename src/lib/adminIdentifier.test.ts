import { expect, it } from 'vitest';
import { shortAdminIdentifier } from './adminIdentifier';

it.each([undefined, null, '', 123, {}, []])('keeps missing or malformed identifiers blank: %s', (value) => {
  expect(shortAdminIdentifier(value)).toBe('');
});

it('preserves the first eight characters of a saved identifier', () => {
  expect(shortAdminIdentifier('12345678-1234-1234-1234-123456789012')).toBe('12345678');
  expect(shortAdminIdentifier('abc')).toBe('abc');
});