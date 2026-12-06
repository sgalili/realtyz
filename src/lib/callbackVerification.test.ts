import { describe, expect, it } from 'vitest';
import { hasVerifiedCallbackPhone } from '../../supabase/functions/_shared/callbackVerification';

describe('Rita property callback verification', () => {
  const now = Date.parse('2026-12-06T04:00:00Z');
  it('allows a cleared challenge with verified OTP and current clearance', () => {
    expect(hasVerifiedCallbackPhone([{ status: 'cleared', otp_verified_at: '2026-12-06T03:00:00Z', cleared_until: '2026-12-07T03:00:00Z' }], now)).toBe(true);
  });
  it('never dials for pending, expired or unverified challenges', () => {
    expect(hasVerifiedCallbackPhone([{ status: 'pending', otp_verified_at: '2026-12-06T03:00:00Z', cleared_until: '2026-12-07T03:00:00Z' }], now)).toBe(false);
    expect(hasVerifiedCallbackPhone([{ status: 'cleared', otp_verified_at: null, cleared_until: '2026-12-07T03:00:00Z' }], now)).toBe(false);
    expect(hasVerifiedCallbackPhone([{ status: 'cleared', otp_verified_at: '2026-12-05T03:00:00Z', cleared_until: '2026-12-06T03:00:00Z' }], now)).toBe(false);
  });
});
