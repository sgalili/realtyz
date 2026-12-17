import { describe, expect, it } from 'vitest';
import { signupSourceLabel } from './signupSource';

describe('signupSourceLabel', () => {
  it('names tagged, paid, referred and direct visits', () => {
    expect(signupSourceLabel({ utm_source: 'facebook', utm_medium: 'cpc', utm_campaign: 'סוכנים', at: '' })).toBe('פייסבוק (מודעה) · סוכנים');
    expect(signupSourceLabel({ utm_source: 'whatsapp', at: '' })).toBe('וואטסאפ');
    expect(signupSourceLabel({ click: 'google', at: '' })).toBe('גוגל (מודעה)');
    expect(signupSourceLabel({ referrer: 'google.com', at: '' })).toBe('חיפוש בגוגל');
    expect(signupSourceLabel({ landing: '/p/abc', at: '' })).toBe('כניסה ישירה מקישור לנכס');
    expect(signupSourceLabel({ at: '' })).toBe('כניסה ישירה לאתר');
    expect(signupSourceLabel(null)).toBeNull();
  });
});
