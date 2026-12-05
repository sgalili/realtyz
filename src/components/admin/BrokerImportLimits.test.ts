import { describe, expect, it } from 'vitest';
import { validImportParameters } from '../../../supabase/functions/_shared/brokerImportQueue';

describe('broker import limits', () => {
  it('keeps 100 as a valid default', () => {
    expect(validImportParameters(100, 1, 5)).toBe(true);
  });
  it('accepts 1000 brokers', () => {
    expect(validImportParameters(1000, 1, 5)).toBe(true);
  });
  it('rejects 1001 brokers', () => {
    expect(validImportParameters(1001, 1, 5)).toBe(false);
  });
});
