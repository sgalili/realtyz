import { describe, expect, it } from 'vitest';
import { GREEN_PROVISION_TIMEOUT_MS, personalWaPollDelay, personalWaProvisioningExpired } from './personalWhatsAppLinkPolicy';

describe('Green API partner pairing cadence', () => {
  it('polls provisioning every five seconds and QR every two seconds', () => {
    expect(personalWaPollDelay('provisioning')).toBe(5000);
    expect(personalWaPollDelay('code')).toBe(5000);
    expect(personalWaPollDelay('qr')).toBe(2000);
  });

  it('stops treating provisioning as current after five minutes', () => {
    const started = '2026-12-08T00:00:00.000Z';
    const start = Date.parse(started);
    expect(personalWaProvisioningExpired(started, start + GREEN_PROVISION_TIMEOUT_MS - 1)).toBe(false);
    expect(personalWaProvisioningExpired(started, start + GREEN_PROVISION_TIMEOUT_MS)).toBe(true);
  });
});
