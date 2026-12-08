import { describe, expect, it } from 'vitest';
import { handoffSummary, isHumanHandoffRequest } from './humanHandoff';

describe('human handoff detection', () => {
  it('detects explicit requests for a human representative', () => {
    for (const t of ['אפשר נציג?', 'אני רוצה לדבר עם בן אדם', 'תעבירי אותי למתווך', 'אדם אמיתי בבקשה', 'I want a human']) expect(isHumanHandoffRequest(t)).toBe(true);
  });
  it('ignores ordinary property questions', () => {
    for (const t of ['כמה עולה הדירה?', 'יש חניה?', 'אפשר לתאם סיור מחר']) expect(isHumanHandoffRequest(t)).toBe(false);
  });
  it('summarizes the latest turns by speaker', () => {
    expect(handoffSummary([{ role: 'user', content: 'שלום' }, { role: 'assistant', content: 'היי' }])).toBe('לקוח: שלום | ריטה: היי');
  });
});
