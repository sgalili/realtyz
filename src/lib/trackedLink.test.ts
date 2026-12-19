import { describe, expect, it } from 'vitest';
import { createTrackedLink, loginLinkLines, shortLinkUrl, trackedTarget } from '../../supabase/functions/_shared/trackedLink';

describe('tracked links', () => {
  it('tags the target with the message source and stays on toraff.co.il', () => {
    expect(trackedTarget('/auth', 'nudge_login')).toBe('https://toraff.co.il/auth?utm_source=whatsapp&utm_medium=nudge_login');
    expect(() => trackedTarget('//evil.com/x', 'a')).toThrow();
  });

  it('returns the short link, or the plain target when the link cannot be made', async () => {
    const ok = { rpc: async () => ({ data: 'ab12cd34', error: null }) };
    const bad = { rpc: async () => ({ data: null, error: new Error('forbidden') }) };
    expect(await createTrackedLink(ok, { path: '/auth', source: 's' })).toBe(shortLinkUrl('ab12cd34'));
    expect(await createTrackedLink(bad, { path: '/auth', source: 's' })).toBe('https://toraff.co.il/auth?utm_source=whatsapp&utm_medium=s');
  });

  it('puts the login link on its own full https line', () => {
    expect(loginLinkLines('https://toraff.co.il/l/ab12cd34')).toBe('כניסה למערכת 👈\nhttps://toraff.co.il/l/ab12cd34');
  });
});
