import { describe, expect, it } from 'vitest';
import { resolvePersonalWaStage } from './personalWhatsAppSetup.server';

describe('personal WhatsApp setup order', () => {
  it('requires payment when the account already used its trial', () => {
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: false, connected: true })).toBe('unpaid');
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: true, connected: false })).toBe('payment_pending');
  });
  it('offers a free trial to an unused account before payment', () => {
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: false, connected: false, trialAvailable: true })).toBe('trial_offer');
  });
  it('allows pairing during an active trial and keeps it available during checkout', () => {
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: true, connected: false, trialActive: true })).toBe('link');
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: false, connected: true, trialActive: true })).toBe('connected');
  });
  it('offers number/OTP/QR linking only after payment, then reports connected', () => {
    expect(resolvePersonalWaStage({ paid: true, pendingPayment: false, connected: false })).toBe('link');
    expect(resolvePersonalWaStage({ paid: true, pendingPayment: false, connected: true })).toBe('connected');
  });
});
