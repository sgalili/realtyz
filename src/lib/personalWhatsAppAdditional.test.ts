import { describe, expect, it } from 'vitest';
import { disconnectAdditionalPersonalWa, readAdditionalPersonalWaSetup } from './personalWhatsAppAdditional.server';

function fixture({ paid = false, connected = false, autoRenew = true } = {}) {
  const account = {
    id: 'account-2',
    workspace_owner_id: 'owner',
    green_api_instance_id: connected ? '123456' : null,
    green_api_token: connected ? 'secret' : null,
    qr_status: connected ? 'connected' : 'disconnected',
    qr_phone: connected ? '972501234567' : null,
    link_progress: null,
    billing_cancelled_at: null,
  };
  const entitlement = paid ? { order_id: 'order-1', expires_at: '2099-01-01T00:00:00.000Z', auto_renew: autoRenew, cancelled_at: null } : null;
  const admin = {
    from(table: string) {
      const result = Promise.resolve({
        data: table === 'personal_whatsapp_accounts' ? account : table === 'grow_subscription_entitlements' ? entitlement : null,
        error: null,
      });
      const chain = {
        select: () => chain,
        eq: () => chain,
        neq: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: () => result,
        then: result.then.bind(result),
      };
      return chain;
    },
  } as unknown as Parameters<typeof readAdditionalPersonalWaSetup>[0];
  return admin;
}

describe('additional account setup and billing', () => {
  it('offers no trial and requires payment before linking', async () => {
    const setup = await readAdditionalPersonalWaSetup(fixture(), 'owner', 'account-2');
    expect(setup.stage).toBe('unpaid');
    expect(setup.trial).toBeNull();
    expect(setup.paid).toBe(false);
  });

  it('opens verification only after a paid period is active', async () => {
    const setup = await readAdditionalPersonalWaSetup(fixture({ paid: true }), 'owner', 'account-2');
    expect(setup.stage).toBe('link');
    expect(setup.paid).toBe(true);
    expect(setup.secondary).toBe(true);
  });

  it('does not report disconnection while recurring billing is still active', async () => {
    await expect(disconnectAdditionalPersonalWa(fixture({ paid: true, connected: true }), 'owner', 'account-2')).rejects.toThrow('יש לבטל קודם את החיוב המתחדש');
  });
});
