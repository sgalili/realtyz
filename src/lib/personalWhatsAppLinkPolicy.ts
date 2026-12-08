export const GREEN_PROVISION_POLL_MS = 5000;
export const GREEN_PROVISION_TIMEOUT_MS = 5 * 60 * 1000;

export type PersonalWaLinkResult = {
  kind: 'code' | 'duplicate' | 'provisioning' | 'linked' | 'expired' | 'verify' | 'unavailable' | 'payment_required';
  value: string;
};

export function personalWaPollDelay(_kind: PersonalWaLinkResult['kind']) {
  return GREEN_PROVISION_POLL_MS;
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
