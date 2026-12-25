import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import { formatAdminDateTime } from './adminDateTime';

describe('admin activity timestamps', () => {
  it.each([undefined, null, '', 'not-a-date', 'infinity', '-infinity', new Date(NaN), NaN, Infinity, {}, []])('keeps an invalid timestamp blank without crashing: %s', (value) => {
    expect(formatAdminDateTime(value)).toBe('');
  });

  it('preserves the existing date and time display for valid records', () => {
    const date = new Date('2026-12-25T04:57:00Z');
    const expected = format(date, 'dd/MM HH:mm');
    expect(formatAdminDateTime(date.toISOString())).toBe(expected);
    expect(formatAdminDateTime(date)).toBe(expected);
    expect(formatAdminDateTime(date.getTime())).toBe(expected);
  });
});