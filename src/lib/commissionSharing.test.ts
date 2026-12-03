import { describe, expect, it } from 'vitest';
import { buildCommissionSharingTerms } from '../../supabase/functions/_shared/commissionSharing';

describe('commission-sharing document', () => {
  it('writes the exact 50% share and actual-receipt payment condition', () => {
    const terms = buildCommissionSharingTerms(50, '2% ממחיר העסקה');
    expect(terms.feeText).toBe('50% מדמי התיווך שיתקבלו בפועל');
    expect(terms.clauses[2]).toContain('50% מדמי התיווך נטו שהתקבלו');
    expect(terms.clauses[3]).toContain('שבעה ימי עסקים');
  });

  it('keeps fractional shares and rejects an invalid split', () => {
    expect(buildCommissionSharingTerms(25.5, '2%').feeText).toContain('25.5%');
    expect(() => buildCommissionSharingTerms(0, '2%')).toThrow('בין 0 ל־100');
    expect(() => buildCommissionSharingTerms(101, '2%')).toThrow('בין 0 ל־100');
  });
});
