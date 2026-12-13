import { describe, expect, it } from 'vitest';
import { hasActiveMonitoring, hasSavedMonitoring, monitoringKeywords, shouldAutoResumeMonitoring } from './monitoringPresentation';
describe('monitor presentation rules', () => {
  it('hides the stop control without an active monitor', () => {
    expect(hasActiveMonitoring(false, [], [])).toBe(false);
    expect(hasActiveMonitoring(false, [{ enabled: false, event_activation_at: '2026-12-08' }], [{ enabled: false }])).toBe(false);
    expect(hasActiveMonitoring(false, [{ enabled: true, event_activation_at: null }], [])).toBe(false);
  });
  it('shows stop for at least one enabled monitor unless activity is paused', () => {
    expect(hasActiveMonitoring(false, [{ enabled: true, event_activation_at: '2026-12-08' }], [])).toBe(true);
    expect(hasActiveMonitoring(false, [], [{ enabled: true }])).toBe(true);
    expect(hasActiveMonitoring(true, [], [{ enabled: true }])).toBe(false);
  });
  it('adds multiple expressions without empty or duplicate keywords', () => {
    expect(monitoringKeywords(['דירה'], 'דירה, הרצליה\n4 חדרים')).toEqual(['דירה', 'הרצליה', '4 חדרים']);
  });
});
describe('automatic monitoring activity', () => {
  it('resumes quietly only when paused and a saved search is on', () => {
    expect(hasSavedMonitoring([], [{ enabled: true }])).toBe(true);
    expect(hasSavedMonitoring([{ enabled: true, event_activation_at: null }], [])).toBe(false);
    expect(shouldAutoResumeMonitoring(true, true)).toBe(true);
    expect(shouldAutoResumeMonitoring(true, false)).toBe(false);
    expect(shouldAutoResumeMonitoring(false, true)).toBe(false);
  });
});
