import { afterEach, describe, expect, it, vi } from 'vitest';

const continueLogin = vi.hoisted(() => vi.fn());
const sendVoice = vi.hoisted(() => vi.fn());
const updateRecovery = vi.hoisted(() => vi.fn(async () => undefined));
const readPermission = vi.hoisted(() => vi.fn());
vi.mock('./brokerOutreach.server', () => ({
  sendBrokerPostCall: vi.fn(), continueBrokerLoginSequence: continueLogin,
  sendBrokerVoice: sendVoice, updateBrokerLoginRecovery: updateRecovery,
}));
vi.mock('./brokerLinkPermission.server', () => ({ readBrokerLinkPermission: readPermission }));
vi.mock('./brokerJourneyRun', () => ({ scopeBrokerRun: (query: unknown) => query }));
import { runBrokerOutreachRecovery } from './brokerOutreachRecovery.server';

afterEach(() => { vi.clearAllMocks(); });

function setup(channel = 'whatsapp') {
  const updates: Record<string, unknown>[] = [];
  const job = {
    job_key: 'login-sequence:broker:invitation', kind: 'login_sequence', context_id: null,
    workspace_owner_id: 'broker', sender_owner_id: 'sender', source_message_id: 'invitation',
    phone: channel === 'whatsapp' ? '972522854638' : null, attempts: 1,
  };
  const journey = {
    broker_id: 'broker', created_by: 'sender', enabled: true, opted_out_at: null,
    outreach_message_id: 'invitation', outreach_channel: channel, run_started_at: '2026-12-05T20:00:00Z',
    voice_status: 'pending',
  };
  const admin = {
    rpc: async (name: string) => ({ data: name === 'claim_broker_outreach_recovery_jobs' ? [job] : null, error: null }),
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'limit']) q[method] = () => q;
      q['update'] = (values: Record<string, unknown>) => { updates.push(values); return q; };
      q['single'] = async () => ({ data: table === 'broker_outreach_journeys' ? journey : { whatsapp_phone: '972522854638' }, error: null });
      q['maybeSingle'] = async () => ({ data: null, error: null });
      q['then'] = (resolve: (value: unknown) => void) => resolve({ data: null, error: null });
      return q;
    },
  };
  readPermission.mockResolvedValue({ allowed: true, decision: { detail: { inbound_message_id: 'separate-yes' } } });
  return { admin: admin as never, updates, job, journey };
}

describe('confirmed broker login-sequence recovery', () => {
  it('cancels instead of sending when separate link permission is absent', async () => {
    const { admin, updates } = setup();
    readPermission.mockResolvedValue({ allowed: false, decision: null });
    await runBrokerOutreachRecovery(admin);
    expect(continueLogin).not.toHaveBeenCalled();
    expect(sendVoice).not.toHaveBeenCalled();
    expect(updates[0]).toMatchObject({ status: 'cancelled' });
  });

  it('resumes WhatsApp with the saved recipient and stored permission message', async () => {
    const { admin } = setup();
    continueLogin.mockResolvedValue({ status: 'accepted' });
    await runBrokerOutreachRecovery(admin);
    expect(continueLogin).toHaveBeenCalledWith(admin, expect.objectContaining({ broker_id: 'broker' }), {
      phone: '972522854638', messageId: 'separate-yes', resumed: true, voiceOnly: false,
    });
  });

  it('backs off a transient WhatsApp failure', async () => {
    const { admin, updates } = setup();
    continueLogin.mockRejectedValue(new Error('temporary provider outage'));
    await runBrokerOutreachRecovery(admin);
    expect(updates[0]).toMatchObject({ status: 'pending', last_error: 'temporary provider outage' });
  });

  it('stops an uncertain send for review instead of replaying it', async () => {
    const { admin, updates } = setup();
    continueLogin.mockRejectedValue(new Error('outreach_send_uncertain: missing id'));
    await runBrokerOutreachRecovery(admin);
    expect(updates[0]).toMatchObject({ status: 'needs_review' });
  });

  it('uses the same confirmed recovery for an email invitation', async () => {
    const { admin } = setup('email');
    sendVoice.mockResolvedValue({ status: 'accepted' });
    await runBrokerOutreachRecovery(admin);
    expect(sendVoice).toHaveBeenCalledWith(admin, 'broker');
    expect(updateRecovery).toHaveBeenCalledWith(admin, expect.objectContaining({ outreach_channel: 'email' }), { status: 'accepted' });
    expect(continueLogin).not.toHaveBeenCalled();
  });
});
