export const PERSONAL_WA_TRIAL_DAYS = 3;
export const PERSONAL_WA_TRIAL_MESSAGES = 25;
export const PERSONAL_WA_MONTHLY_ILS = 59;
export function personalWaTrialDaysLeft(expires: string, now = Date.now()) { return Math.max(0, Math.ceil((Date.parse(expires)-now)/86400000)); }
