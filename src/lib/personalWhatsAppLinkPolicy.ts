export const GREEN_PROVISION_POLL_MS = 5000;
export const GREEN_QR_POLL_MS = 2000;
export const GREEN_PROVISION_TIMEOUT_MS = 5 * 60 * 1000;

export type PersonalWaLinkMethod = 'code' | 'qr';
export type PersonalWaLinkResult = {
  kind: 'code' | 'qr' | 'provisioning' | 'linked' | 'expired' | 'verify' | 'unavailable' | 'payment_required';
  value: string;
};

export function personalWaPollDelay(kind: PersonalWaLinkResult['kind']) {
  return kind === 'qr' ? GREEN_QR_POLL_MS : GREEN_PROVISION_POLL_MS;
}

export function personalWaProvisioningExpired(startedAt: string | null | undefined, now = Date.now()) {
  if (!startedAt) return false;
  const started = Date.parse(startedAt);
  return Number.isFinite(started) && now - started >= GREEN_PROVISION_TIMEOUT_MS;
}
