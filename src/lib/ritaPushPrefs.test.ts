import { describe, expect, it } from 'vitest';
import { consentQuestion, inSendingHours, officialSendFrom, pushPrefsReply } from '../../supabase/functions/_shared/ritaPushPrefs';

const at = (iso: string) => Date.parse(iso);
const now = at('2026-12-21T10:00:00+02:00');
const asked = { status: 'asked' as const, asked_at: new Date(now - 3600_000).toISOString() };

describe('Rita follow-up preferences', () => {
  it('agrees on a short yes after the permission question', () => {
    expect(pushPrefsReply(asked, 'כן בטח, תודה!', false, now)?.patch.status).toBe('ok');
    expect(pushPrefsReply(asked, 'כן', false, now)?.patch.status).toBe('ok');
  });
  it('turns a stop into choosing what to get, and never hijacks a normal sentence with "לא"', () => {
    const stop = pushPrefsReply(asked, 'הפסק', true, now);
    expect(stop?.patch.status).toBe('choosing');
    expect(stop?.reply).toContain('1.');
    expect(stop?.reply).toContain('בואי');
    expect(pushPrefsReply({ status: 'ok', asked_at: null }, 'לא הבנתי איך מפרסמים', false, now)).toBeNull();
  });
  it('saves the chosen topics and time, and 0 stops everything', () => {
    const choosing = { status: 'choosing' as const, asked_at: new Date(now).toISOString() };
    expect(pushPrefsReply(choosing, '1 3 בבוקר', false, now)?.patch).toEqual({ status: 'custom', topics: ['open', 'leads'], preferred_window: 'morning' });
    expect(pushPrefsReply(choosing, '0', false, now)?.patch.status).toBe('stopped');
  });
  it('"הגדרות" opens the menu at any time', () => {
    expect(pushPrefsReply({ status: 'unknown', asked_at: null }, 'הגדרות', false, now)?.patch.status).toBe('choosing');
  });
  it('asks permission in a separate message with the gendered wording', () => {
    expect(consentQuestion('דנה', true)).toContain('תעני "הפסק"');
  });
  it('sends only in our hours, and before a night closing it moves to the last evening hour', () => {
    expect(inSendingHours(at('2026-12-21T10:00:00+02:00'))).toBe(true);
    expect(inSendingHours(at('2026-12-21T22:00:00+02:00'))).toBe(false);
    expect(inSendingHours(at('2026-12-26T11:00:00+02:00'))).toBe(false); // Saturday
    expect(inSendingHours(at('2026-12-25T15:00:00+02:00'))).toBe(false); // Friday afternoon
    const last = at('2026-12-21T03:00:00+02:00'); // window closes at 03:00 the next night
    expect(officialSendFrom(last, 4)).toBe(at('2026-12-21T19:15:00+02:00'));
  });
});
