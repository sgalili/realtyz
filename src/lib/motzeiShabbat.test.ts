import { describe, expect, it } from 'vitest';
import { inMotzeiShabbatWindow, shabbatEndsAt, sunsetUtc, withNewWeekGreeting } from '../../supabase/functions/_shared/motzeiShabbat';

const il = (s: string) => Date.parse(s);

describe('motzei shabbat window', () => {
  it('works out Jerusalem sunset within a few minutes', () => {
    // Saturday 26 Dec 2026: sunset in Jerusalem about 16:45 local (14:45 UTC).
    const set = sunsetUtc(2026, 12, 26);
    expect(Math.abs(set - il('2026-12-26T14:45:00Z'))).toBeLessThan(6 * 60_000);
    // Saturday 4 Jul 2026: sunset about 19:49 local (16:49 UTC).
    expect(Math.abs(sunsetUtc(2026, 7, 4) - il('2026-07-04T16:49:00Z'))).toBeLessThan(6 * 60_000);
  });
  it('opens one hour after Shabbat ends and closes at midnight', () => {
    const end = shabbatEndsAt(il('2026-12-26T12:00:00Z'))!;
    expect(inMotzeiShabbatWindow(end + 30 * 60_000)).toBe(false);
    expect(inMotzeiShabbatWindow(end + 61 * 60_000)).toBe(true);
    expect(inMotzeiShabbatWindow(il('2026-12-26T21:59:00Z'))).toBe(true);
    expect(inMotzeiShabbatWindow(il('2026-12-26T22:01:00Z'))).toBe(false); // Sunday 00:01 in Israel
    expect(inMotzeiShabbatWindow(il('2026-12-25T18:00:00Z'))).toBe(false); // Friday night
  });
  it('opens Saturday night messages with שבוע טוב and the name, once', () => {
    const at = il('2026-12-26T19:00:00Z');
    const t = withNewWeekGreeting('היי דנה, ראיתי שיש לך שני נכסים חדשים.', 'דנה כהן', at);
    expect(t.startsWith('שבוע טוב דנה!')).toBe(true);
    expect(t).toContain('ראיתי שיש לך');
    expect(t.match(/דנה/g)?.length).toBe(1);
    expect(withNewWeekGreeting('שלום', 'דנה', il('2026-12-27T08:00:00Z'))).toBe('שלום');
  });
});
