import { describe, expect, it } from 'vitest';
import { personalWaTrialCountdown, PERSONAL_WA_TRIAL_DAYS, PERSONAL_WA_TRIAL_MESSAGES, PERSONAL_WA_MONTHLY_ILS, personalWaTrialDaysLeft, showPersonalWaSubscriptionOffer, personalWaTrialSecondsLeft, isPersonalWaTrialPeriod } from './personalWhatsAppTrialPolicy';
describe('personal WhatsApp trial rules', () => {
  const now = Date.parse('2026-12-05T02:24:00Z');
  it('offers exactly three days', () => {
    expect(PERSONAL_WA_TRIAL_DAYS).toBe(3);
    expect(personalWaTrialDaysLeft('2026-12-08T02:24:00Z', now)).toBe(3);
    expect(personalWaTrialDaysLeft('2026-12-06T02:24:00Z', now)).toBe(1);
  });
  it('recognizes the active three-day period only after activation and before expiry', () => {
    const trial = { active: true, activatedAt: '2026-12-02T02:24:00Z' };
    expect(isPersonalWaTrialPeriod(trial, now - 1)).toBe(true);
    expect(isPersonalWaTrialPeriod(trial, now)).toBe(false);
    expect(isPersonalWaTrialPeriod({ active: true, activatedAt: null }, now)).toBe(false);
    expect(isPersonalWaTrialPeriod({ active: false, activatedAt: '2026-12-05T02:24:00Z' }, now)).toBe(false);
    expect(isPersonalWaTrialPeriod(null, now)).toBe(false);
  });
  it('expires at the three-day boundary', () => {
    expect(personalWaTrialDaysLeft('2026-12-05T02:24:00Z', now)).toBe(0);
    expect(personalWaTrialDaysLeft('2026-12-04T02:24:00Z', now)).toBe(0);
    expect(personalWaTrialDaysLeft('invalid', now)).toBe(0);
  });
  it('defaults to a seven-day trial and counts days in the countdown', () => {
    expect(PERSONAL_WA_TRIAL_DAYS).toBe(7);
    expect(personalWaTrialCountdown(7 * 86400 - 1)).toEqual({ days: 6, clock: '23:59:59' });
  });
  it('uses 59 ILS for the monthly subscription', () => { expect(PERSONAL_WA_MONTHLY_ILS).toBe(59); });
  it('starts exactly 72 hours only after real activation', () => {
    expect(personalWaTrialSecondsLeft(null, now)).toBe(0);
    expect(personalWaTrialSecondsLeft({ activatedAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-05T02:24:00Z' }, now)).toBe(259200);
    expect(personalWaTrialSecondsLeft({ activatedAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-02T02:24:00Z' }, now)).toBe(0);
    expect(showPersonalWaSubscriptionOffer(false, true, false)).toBe(false);
  });
  it('surfaces subscription activation only after the free trial starts', () => {
    expect(showPersonalWaSubscriptionOffer(false, false)).toBe(false);
    expect(showPersonalWaSubscriptionOffer(false, true, true)).toBe(true);
    expect(showPersonalWaSubscriptionOffer(true, true)).toBe(false);
  });
});