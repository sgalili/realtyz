import { describe, expect, it } from 'vitest';
import { formatLeadReceivedAt, intakeScheduleAt } from './taskIntakeDates';

describe('intake source dates', () => {
  it('renders unknown source dates blank, not the import time', () => {
    expect(formatLeadReceivedAt(null, false)).toBe('');
    expect(formatLeadReceivedAt(undefined, true)).toBe('');
    expect(formatLeadReceivedAt('bad date', true)).toBe('');
  });
  it('renders date-only sources without invented midnight or timezone day shifts', () => {
    expect(formatLeadReceivedAt('2024-01-02T00:00:00+14:00', false)).toBe('02.01.2024');
  });
  it('renders an absolute source date/time when present', () => {
    expect(formatLeadReceivedAt('2024-01-02T10:30:00Z', true)).toBe(
      new Date('2024-01-02T10:30:00Z').toLocaleString('he-IL', {
        timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      }),
    );
  });
  it('uses received_at for leads and leaves unknown dates undated even with created_at', () => {
    expect(intakeScheduleAt('leads', { received_at: '2020-01-01', created_at: '2026-01-01' })).toBe('2020-01-01');
    expect(intakeScheduleAt('leads', { received_at: null, created_at: '2026-01-01' })).toBeNull();
  });
  it('uses preferred demo date, with creation fallback only when absent', () => {
    expect(intakeScheduleAt('demos', { preferred_at: '2020-01-01', created_at: '2026-01-01' })).toBe('2020-01-01');
    expect(intakeScheduleAt('demos', { preferred_at: null, created_at: '2026-01-01' })).toBe('2026-01-01');
  });
});
