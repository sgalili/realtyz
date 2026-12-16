import { expect, test } from 'vitest';
import { formatPhoneAsTyped as f } from './formatPhone';
test('formats', () => {
  expect(f('+972 53-775-9408')).toBe('053-7759408');
  expect(f('972537759408')).toBe('053-7759408');
  expect(f('00972537759408')).toBe('053-7759408');
  expect(f('+9720537759408')).toBe('053-7759408');
  expect(f('0537759408')).toBe('053-7759408');
  expect(f('537759408')).toBe('053-7759408');
  expect(f('9')).toBe('9'); expect(f('97')).toBe('97'); expect(f('9725')).toBe('05');
  expect(f('+1 415 555 1234')).toBe('+1 415 555 1234');
  expect(f('03-1234567')).toBe('03-1234567');
});
