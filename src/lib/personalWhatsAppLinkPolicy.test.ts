import { describe, expect, it } from 'vitest';
import { GREEN_PROVISION_TIMEOUT_MS, isPersonalWaRetryableLinkError, isPersonalWaTemporaryStateError, personalWaNextCode, personalWaPollDelay, personalWaProvisioningExpired, personalWaResumeResult } from './personalWhatsAppLinkPolicy';

describe('Green API partner pairing cadence', () => {
  it('polls provisioning every five seconds and QR every two seconds', () => {
    expect(personalWaPollDelay('provisioning')).toBe(5000);
    expect(personalWaPollDelay('code')).toBe(10000);
    
  });

  it('stops treating provisioning as current after five minutes', () => {
    const started = '2026-12-08T00:00:00.000Z';
    const start = Date.parse(started);
    expect(personalWaProvisioningExpired(started, start + GREEN_PROVISION_TIMEOUT_MS - 1)).toBe(false);
    expect(personalWaProvisioningExpired(started, start + GREEN_PROVISION_TIMEOUT_MS)).toBe(true);
  });
});

describe('temporary Green API state failures', () => {
  it('retries provider delays, 502 and temporary overload without treating them as link failures', () => {
    expect(isPersonalWaTemporaryStateError(new Error('green_http_502'))).toBe(true);
    expect(isPersonalWaTemporaryStateError(new Error('בדיקת מצב המופע נכשל: שרת Green API לא זמין (קוד 502)'))).toBe(true);
    expect(isPersonalWaTemporaryStateError(Object.assign(new Error('request timeout'), { name: 'TimeoutError' }))).toBe(true);
    expect(isPersonalWaTemporaryStateError(new Error('green_http_503'))).toBe(true);
  });

  it('treats a 400 state check right after creating the instance as still preparing', () => {
    expect(isPersonalWaRetryableLinkError(new Error('בדיקת מצב המופע נכשל: הבקשה נדחתה (קוד 400)'))).toBe(true);
    expect(isPersonalWaRetryableLinkError(new Error('green_http_400'))).toBe(true);
    expect(isPersonalWaRetryableLinkError(new Error('יש לחבר רק את המספר שנרשם לניסיון'))).toBe(false);
  });

  it('does not hide a genuinely missing instance as a temporary delay', () => {
    expect(isPersonalWaTemporaryStateError(new Error('green_http_404'))).toBe(false);
  });
});

describe('link step resume and code stability', () => {
  it('never jumps to linking on load unless a live code was already issued', () => {
    expect(personalWaResumeResult(null)).toBeNull();
    expect(personalWaResumeResult({ pairingCode: null })).toBeNull();
    expect(personalWaResumeResult({ pairingCode: 'ABCD1234' })).toEqual({ kind: 'code', value: 'ABCD1234' });
  });

  it('keeps the code on screen and never replaces it with a different one', () => {
    const shown = { kind: 'code' as const, value: 'ABCD1234' };
    expect(personalWaNextCode(shown, 'ZZZZ9999')).toBe(shown);
    expect(personalWaNextCode(shown, '')).toBe(shown);
    expect(personalWaNextCode({ kind: 'provisioning', value: '' }, 'NEW12345')).toEqual({ kind: 'code', value: 'NEW12345' });
    expect(personalWaNextCode({ kind: 'code', value: '' }, '')).toEqual({ kind: 'expired', value: '' });
  });
});

describe('live connection check on screen entry', () => {
  const base = { hasInstance: true, hasPhone: true, entitled: true, codeLive: false };
  it('checks the provider when the saved status is pending or failed', async () => {
    const { personalWaShouldVerifyLive } = await import('./personalWhatsAppLinkPolicy');
    expect(personalWaShouldVerifyLive({ ...base, status: 'pending' })).toBe(true);
    expect(personalWaShouldVerifyLive({ ...base, status: 'error' })).toBe(true);
  });
  it('never adds provider calls while a linking code is still valid', async () => {
    const { personalWaShouldVerifyLive } = await import('./personalWhatsAppLinkPolicy');
    expect(personalWaShouldVerifyLive({ ...base, status: 'pending', codeLive: true })).toBe(false);
  });
  it('skips accounts without access, without an instance, or already settled', async () => {
    const { personalWaShouldVerifyLive } = await import('./personalWhatsAppLinkPolicy');
    expect(personalWaShouldVerifyLive({ ...base, status: 'pending', entitled: false })).toBe(false);
    expect(personalWaShouldVerifyLive({ ...base, status: 'pending', hasInstance: false })).toBe(false);
    expect(personalWaShouldVerifyLive({ ...base, status: 'connected' })).toBe(false);
    expect(personalWaShouldVerifyLive({ ...base, status: 'disconnected' })).toBe(false);
  });
  it('keeps checking quietly after a code expired on screen', async () => {
    const { personalWaPollDelay } = await import('./personalWhatsAppLinkPolicy');
    expect(personalWaPollDelay('expired')).toBe(10000);
  });
});
