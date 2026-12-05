export const PERSONAL_WA_TRIAL_DAYS = 3;
export const PERSONAL_WA_TRIAL_MESSAGES = 25;
export const PERSONAL_WA_MONTHLY_ILS = 59;
export function personalWaTrialDaysLeft(expires: string, now = Date.now()) {
  const timestamp = Date.parse(expires);
  return Number.isFinite(timestamp) ? Math.max(0, Math.min(PERSONAL_WA_TRIAL_DAYS, Math.ceil((timestamp-now)/86400000))) : 0;
}

export function showPersonalWaSubscriptionOffer(paid: boolean, trialActive: boolean): boolean {
  return !paid && trialActive;
}
