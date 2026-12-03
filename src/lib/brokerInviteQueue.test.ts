import { describe, expect, it } from 'vitest';
import { batchCandidates, type QueueItem } from './brokerInviteQueue';

const base = { email: null, email_consent_at: null, email_invited_at: null, first_login_at: null, whatsapp_phone: null };
describe('batchCandidates', () => {
  it('WhatsApp needs more than one property and a valid saved number', () => {
    const rows = [{ ...base, user_id: 'a', drafts: 1, whatsapp_phone: '972521234567' }, { ...base, user_id: 'b', drafts: 2, whatsapp_phone: '972521234567' }, { ...base, user_id: 'c', drafts: 5 }];
    expect(batchCandidates(rows, 'whatsapp', []).map(r => r.user_id)).toEqual(['b']);
  });
  it('accepts Ben’s nine-property account using its saved profile phone without a separate WhatsApp', () => {
    const rows = [{ ...base, user_id: 'ben', drafts: 9, phone: '052-7312731' }];
    expect(batchCandidates(rows, 'whatsapp', []).map(r => r.user_id)).toEqual(['ben']);
  });
  it('email needs at least one property and an email address', () => {
    const rows = [{ ...base, user_id: 'a', drafts: 1, email: 'a@x.co', email_consent_at: 't' }, { ...base, user_id: 'b', drafts: 0, email: 'b@x.co', email_consent_at: 't' }, { ...base, user_id: 'c', drafts: 3 }];
    expect(batchCandidates(rows, 'email', []).map(r => r.user_id)).toEqual(['a']);
  });
  it('skips brokers already queued on the same channel', () => {
    const rows = [{ ...base, user_id: 'a', drafts: 2, whatsapp_phone: '972521234567' }, { ...base, user_id: 'b', drafts: 2, whatsapp_phone: '972521234568' }];
    const q = [{ broker_id: 'a', channel: 'whatsapp', status: 'sent' }] as QueueItem[];
    expect(batchCandidates(rows, 'whatsapp', q).map(r => r.user_id)).toEqual(['b']);
  });
});
