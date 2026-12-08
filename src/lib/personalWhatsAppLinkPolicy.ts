export const GREEN_PROVISION_POLL_MS = 5000;
export const GREEN_PROVISION_TIMEOUT_MS = 5 * 60 * 1000;

export type PersonalWaLinkResult = {
  kind: 'code' | 'duplicate' | 'provisioning' | 'linked' | 'expired' | 'verify' | 'unavailable' | 'payment_required';
  value: string;
};

export function personalWaPollDelay(_kind: PersonalWaLinkResult['kind']) {
  return GREEN_PROVISION_POLL_MS;
}

export function personalWaProvisioningExpired(startedAt: string | null | undefined, now = Date.now()) {
  if (!startedAt) return false;
  const started = Date.parse(startedAt);
  return Number.isFinite(started) && now - started >= GREEN_PROVISION_TIMEOUT_MS;
}
