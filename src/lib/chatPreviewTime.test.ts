import { describe, expect, it } from 'vitest';
import { chatPreviewTime } from './chatPreviewTime';
const now = Date.parse('2026-12-12T03:43:00Z');
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
describe('chat preview time boundary', () => {
  it('uses seconds, minutes and hours below one day', () => {
    expect(chatPreviewTime(ago(20), now)).toBe('לפני 20 שניות');
    expect(chatPreviewTime(ago(60), now)).toBe('לפני דקה');
    expect(chatPreviewTime(ago(120), now)).toBe('לפני 2 דקות');
    expect(chatPreviewTime(ago(3600), now)).toBe('לפני שעה');
    expect(chatPreviewTime(ago(7200), now)).toBe('לפני שעתיים');
  });
  it('keeps a relative day through exactly 48 hours', () => {
    expect(chatPreviewTime(ago(86400), now)).toBe('לפני יום');
    expect(chatPreviewTime(ago(172800), now)).toBe('לפני יומיים');
  });
  it('shows the actual date after 48 hours including three days', () => {
    expect(chatPreviewTime(ago(172801), now)).toBe(new Date(ago(172801)).toLocaleDateString('he-IL'));
    expect(chatPreviewTime(ago(259200), now)).toBe(new Date(ago(259200)).toLocaleDateString('he-IL'));
  });
  it('handles missing and invalid times', () => {
    expect(chatPreviewTime(null, now)).toBe('');
    expect(chatPreviewTime('invalid', now)).toBe('');
  });
});