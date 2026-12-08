export const PERSONAL_WA_TRIAL_DAYS = 3;
export const PERSONAL_WA_TRIAL_MESSAGES = 25;
export const PERSONAL_WA_MONTHLY_ILS = 59;
export function personalWaTrialDaysLeft(expires: string, now = Date.now()) {
  const timestamp = Date.parse(expires);
  return Number.isFinite(timestamp) ? Math.max(0, Math.min(PERSONAL_WA_TRIAL_DAYS, Math.ceil((timestamp-now)/86400000))) : 0;
}

export function showPersonalWaSubscriptionOffer(paid: boolean, trialActive: boolean, connected = false): boolean {
  return !paid && trialActive && connected;
}

export function personalWaTrialSecondsLeft(activatedAt: string | null | undefined, now = Date.now()): number {
  const start = activatedAt ? Date.parse(activatedAt) : NaN;
  return Number.isFinite(start) ? Math.max(0, Math.min(72 * 3600, Math.ceil((start + 72 * 3600_000 - now) / 1000))) : 0;
}

export function isPersonalWaTrialPeriod(trial: { active: boolean; activatedAt: string | null } | null | undefined, now = Date.now()): boolean {
  return trial?.active === true && personalWaTrialSecondsLeft(trial.activatedAt, now) > 0;
}
