export const PERSONAL_WA_TRIAL_DAYS = 7;
export const PERSONAL_WA_TRIAL_MESSAGES = 25;
export const PERSONAL_WA_MONTHLY_ILS = 59;
export function personalWaTrialDaysLeft(expires: string, now = Date.now()) {
  const timestamp = Date.parse(expires);
  return Number.isFinite(timestamp) ? Math.max(0, Math.min(90, Math.ceil((timestamp-now)/86400000))) : 0;
}

export function showPersonalWaSubscriptionOffer(paid: boolean, trialActive: boolean, connected = false): boolean {
  return !paid && trialActive && connected;
}

/** Seconds left in an activated trial, read from its saved end time so admin changes to trial length apply. */
export function personalWaTrialSecondsLeft(trial: { activatedAt: string | null; expiresAt?: string | null } | null | undefined, now = Date.now()): number {
  if (!trial?.activatedAt) return 0;
  const end = trial.expiresAt ? Date.parse(trial.expiresAt) : NaN;
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
}
/** Trial countdown text: days counter, then hours, minutes and seconds. */
export function personalWaTrialCountdown(seconds: number): { days: number; clock: string } {
  const days = Math.floor(seconds / 86400);
  const rest = seconds % 86400;
  return { days, clock: [Math.floor(rest / 3600), Math.floor(rest % 3600 / 60), rest % 60].map(n => String(n).padStart(2, '0')).join(':') };
}

export function isPersonalWaTrialPeriod(trial: { active: boolean; activatedAt: string | null; expiresAt?: string | null } | null | undefined, now = Date.now()): boolean {
  return trial?.active === true && personalWaTrialSecondsLeft(trial, now) > 0;
}
