import { expect, it } from 'vitest';
import { discoverySearchQuota } from '../../supabase/functions/_shared/waGroupDiscovery';

it('allows exactly five regular searches and decreases the remaining count', () => {
  for (let used = 0; used <= 5; used++) {
    expect(discoverySearchQuota(false, used, null).remaining).toBe(5 - used);
  }
  expect(discoverySearchQuota(false, 7, null).remaining).toBe(0);
});
it('removes the search limit only for a verified Super Admin', () => {
  expect(discoverySearchQuota(true, 100, null)).toEqual({ limit: null, remaining: null, availableAt: null });
  expect(discoverySearchQuota(false, 100, null).remaining).toBe(0);
});
it('restores capacity 24 hours after the oldest counted search', () => {
  expect(discoverySearchQuota(false, 5, '2026-12-20T07:00:00Z').availableAt).toBe('2026-12-21T07:00:00.000Z');
  expect(discoverySearchQuota(false, 4, '2026-12-20T07:00:00Z').availableAt).toBeNull();
});