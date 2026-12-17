import { describe, expect, it } from 'vitest';
import { chatDayKey, formatChatDayLabel, formatChatTime, shouldShowChatDateDivider } from './chatDateDividers';

describe('chat date dividers', () => {
  it('groups by the calendar day in Israel rather than UTC', () => {
    expect(chatDayKey('2026-12-02T23:30:00.000Z')).toBe('2026-12-03');
    expect(shouldShowChatDateDivider('2026-12-02T23:30:00.000Z', '2026-12-02T10:00:00.000Z')).toBe(true);
    expect(shouldShowChatDateDivider('2026-12-03T08:00:00.000Z', '2026-12-02T23:30:00.000Z')).toBe(false);
  });

  it('renders a natural Hebrew day label and an in-bubble time', () => {
    expect(formatChatDayLabel('2026-12-02T10:00:00.000Z', new Date('2026-12-17T10:00:00.000Z'))).toBe("יום ד׳, 2 בדצמבר 26");
    const now = new Date('2026-12-17T10:00:00.000Z');
    expect(formatChatDayLabel('2026-12-17T22:30:00.000Z', now)).toBe('מחר');
    expect(formatChatDayLabel('2026-12-17T05:00:00.000Z', now)).toBe('היום');
    expect(formatChatDayLabel('2026-12-16T10:00:00.000Z', now)).toBe('אתמול');
    expect(formatChatDayLabel('2026-12-15T10:00:00.000Z', now)).toBe('שלשום');
    expect(formatChatDayLabel('2026-12-19T10:00:00.000Z', now)).toBe('מחרתיים');
    expect(formatChatTime('2026-12-02T10:05:00.000Z')).toBe('12:05');
  });
});
