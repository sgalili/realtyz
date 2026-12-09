import { describe, expect, it } from 'vitest';
import { detectActionSuggestion } from '@/lib/actionSuggestions';

const now = new Date(2026, 11, 9, 14, 0);

describe('detectActionSuggestion', () => {
  it('turns "call in the evening" into a call task tonight', () => {
    expect(detectActionSuggestion('אני אתקשר אליך בערב', now)).toMatchObject({ actionType: 'call', when: '2026-12-09T19:00' });
  });
  it('checking deal details tomorrow becomes a check task tomorrow morning', () => {
    expect(detectActionSuggestion('צריך לבדוק את פרטי העסקה מחר בבוקר', now)).toMatchObject({ actionType: 'status_check', when: '2026-12-10T09:00' });
  });
  it('a past hour today moves to tomorrow', () => {
    expect(detectActionSuggestion('תזכיר לי בשעה 9', now)?.when).toBe('2026-12-10T09:00');
  });
  it('ignores messages without an action', () => {
    expect(detectActionSuggestion('תודה רבה, הדירה יפה', now)).toBeNull();
  });
});
