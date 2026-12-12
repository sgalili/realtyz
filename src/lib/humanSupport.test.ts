import { expect, it } from 'vitest';
import { humanSupportLink } from './humanSupport';

it('opens human support at the requested international number with a prepared message', () => {
  const url = new URL(humanSupportLink());
  expect(url.origin).toBe('https://wa.me');
  expect(url.pathname).toBe('/972546811841');
  expect(url.searchParams.get('text')).toBe('פנייה לנציג אנושי מתוך מערכת TORAFF');
});