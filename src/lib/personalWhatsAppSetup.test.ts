import { describe, expect, it } from 'vitest';
import { resolvePersonalWaStage } from './personalWhatsAppSetup.server';

describe('personal WhatsApp setup order', () => {
  it('never offers number entry before payment is confirmed', () => {
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: false, connected: true })).toBe('unpaid');
    expect(resolvePersonalWaStage({ paid: false, pendingPayment: true, connected: false })).toBe('payment_pending');
  });
  it('offers number/OTP/QR linking only after payment, then reports connected', () => {
    expect(resolvePersonalWaStage({ paid: true, pendingPayment: false, connected: false })).toBe('link');
    expect(resolvePersonalWaStage({ paid: true, pendingPayment: false, connected: true })).toBe('connected');
  });
});
