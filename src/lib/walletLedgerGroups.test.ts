import { describe, expect, it } from 'vitest';
import { groupLedgerRows } from './walletLedgerGroups';

const row = (id: string, note: string, ref: string | null, at: string, amount = -1) => ({ id, amount_ils: amount, type: 'action_charge', note, created_at: at, reference_id: ref });

describe('groupLedgerRows', () => {
  it('folds repeated charges of one conversation and keeps other actions apart', () => {
    const groups = groupLedgerRows([
      row('a', 'rita_chat|1|שיחה עם ריטה', 'c1', '2026-12-17T10:03:00Z'),
      row('b', 'rita_chat|1|שיחה עם ריטה', 'c1', '2026-12-17T10:02:00Z'),
      row('c', 'ai_call_minute|3|שיחה קולית', 'v1', '2026-12-17T10:01:00Z'),
      row('d', 'rita_chat|1|שיחה עם ריטה', 'c1', '2026-12-17T10:00:00Z'),
    ]);
    expect(groups.map(g => g.rows.map(r => r.id))).toEqual([['a', 'b'], ['c'], ['d']]);
    expect(groups[0].total).toBe(-2);
  });
  it('folds same day repeats without a reference, not across days', () => {
    const groups = groupLedgerRows([
      row('a', 'social_post|1|פוסט', null, '2026-12-17T12:00:00Z'),
      row('b', 'social_post|1|פוסט', null, '2026-12-17T08:00:00Z'),
      row('c', 'social_post|1|פוסט', null, '2026-12-16T08:00:00Z'),
    ]);
    expect(groups.map(g => g.rows.length)).toEqual([2, 1]);
  });
});
