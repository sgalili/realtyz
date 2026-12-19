export const GREEN_PROVISION_POLL_MS = 5000;
export const GREEN_PROVISION_TIMEOUT_MS = 5 * 60 * 1000;

export type PersonalWaLinkResult = {
  kind: 'code' | 'duplicate' | 'provisioning' | 'linked' | 'expired' | 'verify' | 'unavailable' | 'payment_required';
  value: string;
};

// While a code is on screen, check every 10 seconds: denser state checks hit provider limits (429) during pairing.
export function personalWaPollDelay(kind: PersonalWaLinkResult['kind']) {
  return kind === 'code' || kind === 'expired' ? 10000 : GREEN_PROVISION_POLL_MS;
}

/** Background retry delays (ms) for starting the link: about 90 seconds in all before a calm manual retry is offered. */
export const PERSONAL_WA_START_RETRY_DELAYS = [3000, 5000, 8000, 12000, 15000, 20000, 25000];
/** Failed background checks in a row before the calm manual retry appears (about two minutes of quiet retries). */
export const PERSONAL_WA_POLL_MAX_FAILURES = 12;
export const PERSONAL_WA_STILL_PREPARING_TEXT = 'החיבור עדיין בהכנה. אפשר לנסות שוב בעוד רגע';

/**
 * Errors the link step retries quietly in the background: temporary slowness, plus a rejected (400) or rate limited (429)
 * state check, which is expected right after a new instance is created and only means it is still preparing.
 */
export function isPersonalWaRetryableLinkError(error: unknown) {
  if (isPersonalWaTemporaryStateError(error)) return true;
  const m = error instanceof Error ? error.message : String(error);
  return /green_http_(400|429)|קוד (400|429)|הבקשה נדחתה|יותר מדי בקשות|הכנת החיבור לא הושלמה/.test(m);
}

/** Temporary provider slowness or overload must keep the saved pairing flow alive and retry quietly. */
export function isPersonalWaTemporaryStateError(error: unknown) {
  if (!(error instanceof Error)) return true;
  return error.name === 'TimeoutError' || error.name === 'AbortError'
    || /green_http_(500|502|503|504)|timeout|timed out|fetch|network|abort|השהיה|לא הגיב|שרת Green API לא זמין|תקלה בשרת Green API|השרת חווה|תקלה זמנית בשרת|שגיאת תקשורת זמנית/i.test(error.message);
}

export function personalWaProvisioningExpired(startedAt: string | null | undefined, now = Date.now()) {
  if (!startedAt) return false;
  const started = Date.parse(startedAt);
  return Number.isFinite(started) && now - started >= GREEN_PROVISION_TIMEOUT_MS;
}

/**
 * What the link step shows after a page load or refresh: only a still-valid code already issued resumes on screen.
 * A pending connection or a verified number never starts provisioning or a code request on its own.
 */
export function personalWaResumeResult(progress: { pairingCode: string | null } | null): PersonalWaLinkResult | null {
  return progress?.pairingCode ? { kind: 'code', value: progress.pairingCode } : null;
}

/** A background check never swaps a code already on screen; an empty answer with no code on screen means it expired. */
export function personalWaNextCode(current: PersonalWaLinkResult | null, polled: string): PersonalWaLinkResult | null {
  if (current?.kind === 'code' && current.value) return current;
  return polled ? { kind: 'code', value: polled } : { kind: 'expired', value: '' };
}

/** How long the screen waits for the provider to report the device as linked after the user says they confirmed it. */
export const PERSONAL_WA_CONFIRM_TIMEOUT_MS = 120_000;

export type PersonalWaFailureReason = 'expired' | 'network' | 'replaced' | 'permission' | 'blocked' | 'unconfirmed' | 'unknown';

/** Names the exact cause of a linking failure, for the screen and for the console. */
export function classifyPersonalWaFailure(message: string, state?: string | null): { reason: PersonalWaFailureReason; text: string } {
  const m = message || '';
  if (state === 'blocked' || state === 'suspended' || state === 'yellowCard' || /אינו זמין לחיבור/.test(m)) return { reason: 'blocked', text: 'וואטסאפ חסם זמנית את המופע לחיבור. המתינו מעט והפיקו קוד חדש' };
  if (/פג|expired|תוקף/i.test(m)) return { reason: 'expired', text: 'תוקף הקוד או הסשן פג לפני שהחיבור אושר. הפיקו קוד חדש והקלידו אותו מיד' };
  if (/שונה מהמספר|ייחודי|מחובר במקום אחר|conflict|replaced/i.test(m)) return { reason: 'replaced', text: 'הסשן הוחלף: חובר מספר אחר או שהמספר כבר מקושר בחשבון אחר. החיבור בוטל, אפשר להפיק קוד חדש' };
  if (/הרשא|מנוי|הניסיון הסתיים|401|403|unauthori[sz]ed|forbidden|רק את המספר/i.test(m)) return { reason: 'permission', text: `שגיאת הרשאה או משתמש: ${/[\u0590-\u05FF]/.test(m) ? m : 'אין הרשאה לחבר את המספר הזה'}` };
  if (/timeout|timed out|fetch|network|abort|green_http_5|השהיה|לא הגיב|תקשורת|קוד (500|502|503|504)/i.test(m)) return { reason: 'network', text: 'ניתוק או שגיאת רשת מול שרת החיבור. ההתקדמות נשמרה, אפשר לבדוק שוב או להפיק קוד חדש' };
  if (/לא אושר|unconfirmed/.test(m) || state === 'notAuthorized') return { reason: 'unconfirmed', text: 'וואטסאפ עדיין לא דיווח על אישור המכשיר. ודאו שהקלדתם את הקוד במכשירים מקושרים ואישרתם, או הפיקו קוד חדש' };
  return { reason: 'unknown', text: /[\u0590-\u05FF]/.test(m) ? m : 'החיבור לא הושלם מסיבה לא מזוהה. הפיקו קוד חדש' };
}

/**
 * A saved "not connected" row is checked live against the provider on every setup read, so a device that finished linking
 * (after the code expired on screen, or while the screen was closed) opens as connected. Never while a code is still valid:
 * the code step already checks on its own, and extra provider calls during pairing make WhatsApp reject the code.
 */
export function personalWaShouldVerifyLive(input: { status: string | null | undefined; hasInstance: boolean; hasPhone: boolean; entitled: boolean; codeLive: boolean }) {
  return input.hasInstance && input.hasPhone && input.entitled && !input.codeLive && (input.status === 'pending' || input.status === 'error');
}
