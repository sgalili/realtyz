import { describe, expect, it } from 'vitest';
import { personalWaSettingsDiffer, resolvePersonalWaStage } from './personalWhatsAppSetup.server';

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

describe('saved-number connection readback', () => {
  async function readFixture(activatedAt: string | null, connected = true) {
    const { readPersonalWaSetup } = await import('./personalWhatsAppSetup.server');
    const tables: Record<string, { data: unknown; error: null }> = {
      grow_subscription_entitlements: { data: [], error: null },
      profiles: { data: { phone: '0546811841' }, error: null },
      workspace_whatsapp_settings: { data: { green_api_instance_id: '123456', connection_type: 'qr_session', qr_status: connected ? 'connected' : 'pending', qr_phone: '972546811841' }, error: null },
      personal_whatsapp_requests: { data: null, error: null },
      personal_whatsapp_trials: { data: { status: 'active', activated_at: activatedAt, expires_at: '2099-01-01T00:00:00Z', phone: '972546811841', instance_id: '123456', messages_used: 0 }, error: null },
    };
    const admin = { from: (table: string) => {
      const result = Promise.resolve(tables[table] ?? { data: null, error: null });
      const chain = { select: () => chain, eq: () => chain, neq: () => chain, gt: () => chain, is: () => chain, order: () => chain, limit: () => chain, maybeSingle: () => result, then: result.then.bind(result) };
      return chain;
    } } as unknown as Parameters<typeof readPersonalWaSetup>[0];
    return readPersonalWaSetup(admin, 'owner', 'owner');
  }
  it('does not unlock sending from an unactivated trial even when cached settings say connected', async () => {
    const setup = await readFixture(null);
    expect(setup.stage).toBe('link');
    expect(setup.instanceId).toBeNull();
  });
  it('unlocks sending only after the exact trial instance and phone were activated', async () => {
    const setup = await readFixture('2026-12-06T03:01:00Z');
    expect(setup.stage).toBe('connected');
    expect(setup.instanceId).toBe('123456');
  });
  it('retains the saved personal number while pairing is pending', async () => {
    const setup = await readFixture(null, false);
    expect(setup.phone).toBe('972546811841');
    expect(setup.stage).toBe('link');
  });
});

describe('personal WhatsApp settings before a linking code', () => {
  const wanted = { webhookUrl: 'https://x/hook', webhookUrlToken: 'abc', stateWebhook: 'yes' };
  it('skips the restarting settings call when the instance already has the same settings', () => {
    expect(personalWaSettingsDiffer({ webhookUrl: 'https://x/hook', webhookUrlToken: 'abc', stateWebhook: 'yes', extra: 1 }, wanted)).toBe(false);
  });
  it('ignores settings the provider does not report back', () => {
    expect(personalWaSettingsDiffer({ webhookUrl: 'https://x/hook', stateWebhook: 'yes' }, wanted)).toBe(false);
  });
  it('applies settings when they changed or cannot be read', () => {
    expect(personalWaSettingsDiffer({ webhookUrl: 'https://old/hook', webhookUrlToken: 'abc', stateWebhook: 'yes' }, wanted)).toBe(true);
    expect(personalWaSettingsDiffer(null, wanted)).toBe(true);
  });
});
