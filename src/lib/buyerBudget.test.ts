import { describe, expect, it } from 'vitest';
import { parseBuyerBudget } from './buyerBudget';
import { leadProgressFloor } from './leadProgress';
describe('buyer budget and progress', () => {
  it('accepts a single budget', () => expect(parseBuyerBudget('3,000,000')).toEqual({ budget_min: null, budget_max: 3000000, budget_range: null }));
  it('accepts the requested budget range', () => expect(parseBuyerBudget('3,000,000-4,000,000')).toEqual({ budget_min: 3000000, budget_max: 4000000, budget_range: '3000000-4000000' }));
  it('rejects reversed ranges', () => expect(parseBuyerBudget('4000000-3000000')).toBeNull());
  it('active property tours are warm, not cold', () => expect(leadProgressFloor({ lead_stage: 'touring', status: 'cold' })).toBe(60));
  it('handling activity moves a cold lead forward', () => expect(leadProgressFloor({ status: 'cold', last_interaction_at: '2026-12-02T22:26:00Z' })).toBe(30));
});