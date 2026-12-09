import { describe, expect, it } from 'vitest';
import { israelDateAndTime, israelDateTimeToISO } from './tourDateTime';

describe('Israel tour date and time', () => {
  it('keeps 13:24 in Israel at 13:24 during winter', () => {
    expect(israelDateTimeToISO('2026-12-10', '13:24')).toBe('2026-12-10T11:24:00.000Z');
  });

  it('keeps 13:24 in Israel at 13:24 during summer', () => {
    expect(israelDateTimeToISO('2026-07-10', '13:24')).toBe('2026-07-10T10:24:00.000Z');
  });

  it('shows the original Israel date and time when editing a saved tour', () => {
    expect(israelDateAndTime('2026-12-10T11:24:00.000Z')).toEqual({ date: '2026-12-10', time: '13:24' });
  });

  it('rejects an incomplete tour time', () => {
    expect(() => israelDateTimeToISO('2026-12-10', '')).toThrow('מועד הסיור אינו תקין');
  });
});
