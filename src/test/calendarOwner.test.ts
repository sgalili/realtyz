import { describe, it, expect } from 'vitest';
import { calendarCandidateIds } from '../../supabase/functions/_shared/calendarOwner';
describe('calendarCandidateIds', () => {
  it('personal calendar first, office as fallback', () => expect(calendarCandidateIds('agent', 'office')).toEqual(['agent', 'office']));
  it('owner acting alone uses one calendar', () => expect(calendarCandidateIds('office', 'office')).toEqual(['office']));
  it('no actor uses the office', () => expect(calendarCandidateIds(null, 'office')).toEqual(['office']));
});
