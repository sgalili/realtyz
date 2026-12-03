import { describe, expect, it } from 'vitest';
import { chatDayKey, formatChatDayLabel, formatChatTime, shouldShowChatDateDivider } from './chatDateDividers';

describe('chat date dividers', () => {
  it('groups by the calendar day in Israel rather than UTC', () => {
    expect(chatDayKey('2026-12-02T23:30:00.000Z')).toBe('2026-12-03');
    expect(shouldShowChatDateDivider('2026-12-02T23:30:00.000Z', '2026-12-02T10:00:00.000Z')).toBe(true);
    expect(shouldShowChatDateDivider('2026-12-03T08:00:00.000Z', '2026-12-02T23:30:00.000Z')).toBe(false);
  });

  it('renders a natural Hebrew day label and an in-bubble time', () => {
    expect(formatChatDayLabel('2026-12-02T10:00:00.000Z')).toBe("יום ד׳, ה־2 בדצמבר 26");
    expect(formatChatTime('2026-12-02T10:05:00.000Z')).toBe('12:05');
  });
});
