import { expect, it, vi } from 'vitest';
import { isCurrentBrokerRun, scopeBrokerRun } from './brokerJourneyRun';

it('excludes old-run events while retaining the legacy flow when no restart was requested', () => {
  const query = { gte: vi.fn() };
  query.gte.mockReturnValue(query);
  expect(scopeBrokerRun(query, null)).toBe(query);
  expect(query.gte).not.toHaveBeenCalled();
  scopeBrokerRun(query, '2026-12-02T17:07:00Z');
  expect(query.gte).toHaveBeenCalledWith('created_at', '2026-12-02T17:07:00Z');
});
it('rejects an old call or missing call timestamp after restart', () => {
  expect(isCurrentBrokerRun('2026-12-02T17:07:00Z', '2026-12-01T17:07:00Z')).toBe(false);
  expect(isCurrentBrokerRun('2026-12-02T17:07:00Z', undefined)).toBe(false);
  expect(isCurrentBrokerRun('2026-12-02T17:07:00Z', '2026-12-02T17:08:00Z')).toBe(true);
  expect(isCurrentBrokerRun(null, undefined)).toBe(true);
});