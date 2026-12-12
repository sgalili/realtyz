import { expect, it } from 'vitest';
import { personalWaAvatar } from './personalWaAvatar';

it('accepts the connected WhatsApp photo as base64 or HTTPS', () => {
  expect(personalWaAvatar('/9j/AAAA')).toBe('data:image/jpeg;base64,/9j/AAAA');
  expect(personalWaAvatar('data:image/png;base64,iVBORw0KGgoAAAA')).toBe('data:image/png;base64,iVBORw0KGgoAAAA');
  expect(personalWaAvatar('https://example.com/photo.jpg')).toBe('https://example.com/photo.jpg');
});

it('rejects active content, invalid and oversized provider photos', () => {
  expect(personalWaAvatar('data:image/svg+xml;base64,AAAA')).toBeNull();
  expect(personalWaAvatar('javascript:alert(1)')).toBeNull();
  expect(personalWaAvatar('not a photo')).toBeNull();
  expect(personalWaAvatar('/9j/' + 'A'.repeat(2_000_000))).toBeNull();
});