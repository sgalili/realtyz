import { describe, expect, it } from 'vitest';
import { extractRitaActionLinks } from './ritaChatPresentation';

describe('extractRitaActionLinks', () => {
  it('turns in-app links into buttons and keeps the question text', () => {
    const r = extractRitaActionLinks('לשלוח הסכם?\n[הכנת הסכם סיור לחתימה](/signatures?lead=1&tour=2)');
    expect(r.text).toBe('לשלוח הסכם?');
    expect(r.links).toEqual([{ label: 'הכנת הסכם סיור לחתימה', href: '/signatures?lead=1&tour=2' }]);
  });
  it('ignores external and protocol-relative links', () => {
    const r = extractRitaActionLinks('[x](https://evil.com) [y](//evil.com)');
    expect(r.links).toEqual([]);
  });
});
