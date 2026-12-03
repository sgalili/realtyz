import { describe, expect, it } from 'vitest';
import { canContinueBrokerInvitation, canReplyToSilentVisitor } from '../../supabase/functions/_shared/officialReplyPolicy';
import { hasPropertyIdentity, isVisitorIntroduction } from '../../supabase/functions/_shared/visitorWhatsAppPolicy';

const now = Date.parse('2026-11-28T23:11:00Z');
const record = { message_id: 'inbound-1', phone: '972537983832', state: 'claimed', created_at: new Date(now - 1000).toISOString() };
const input = { serviceCaller: true, forceOfficial: true, phone: record.phone, messageId: record.message_id, record, now };
describe('official visitor reply permissions', () => {
  it('recognizes the actual invitation greeting without routing unrelated chat as visitors', () => {
    expect(isVisitorIntroduction('היי, כאן שי. אשמח לשמוע עוד על TORAFF')).toBe(true);
    expect(isVisitorIntroduction('היי, כאן שי. אשמח לקנות דירה')).toBe(false);
    expect(hasPropertyIdentity('היי, כאן שי. אשמח לשמוע עוד על TORAFF 12345678-1234-1234-1234-123456789abc')).toBe(true);
  });
  it('allows a service reply to its claimed inbound message', () => expect(canReplyToSilentVisitor(input)).toBe(true));
  it('never allows a browser to bypass silent onboarding', () => expect(canReplyToSilentVisitor({ ...input, serviceCaller: false })).toBe(false));
  it('never switches the reply to a personal Green number', () => expect(canReplyToSilentVisitor({ ...input, forceOfficial: false })).toBe(false));
  it('requires the exact persisted sender and inbound id', () => {
    expect(canReplyToSilentVisitor({ ...input, phone: '972500000000' })).toBe(false);
    expect(canReplyToSilentVisitor({ ...input, messageId: 'forged-id' })).toBe(false);
    expect(canReplyToSilentVisitor({ ...input, record: null })).toBe(false);
  });
  it('does not authorize completed messages or messages outside the 24-hour window', () => {
    expect(canReplyToSilentVisitor({ ...input, record: { ...record, state: 'sent' } })).toBe(false);
    expect(canReplyToSilentVisitor({ ...input, record: { ...record, created_at: new Date(now - 86400000).toISOString() } })).toBe(false);
    expect(canReplyToSilentVisitor({ ...input, record: { ...record, created_at: new Date(now + 1).toISOString() } })).toBe(false);
  });
});

describe('official broker invitation continuation permissions', () => {
  const journey: NonNullable<Parameters<typeof canContinueBrokerInvitation>[0]['journey']> = { broker_id: 'broker', outreach_message_id: 'invitation', outreach_channel: 'whatsapp', enabled: true, interested_at: new Date(now - 1000).toISOString(), opted_out_at: null };
  const base: Parameters<typeof canContinueBrokerInvitation>[0] = {
    serviceCaller: true, forceOfficial: true, phone: '972522973500', brokerId: 'broker', outreachId: 'invitation', now,
    contact: { broker_id: 'broker', workspace_owner_id: 'broker', whatsapp_phone: '972522973500' },
    journey,
  };
  it('allows only the exact consented broker journey, phone and official service caller', () => {
    expect(canContinueBrokerInvitation(base)).toBe(true);
    expect(canContinueBrokerInvitation({ ...base, serviceCaller: false })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, forceOfficial: false })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, phone: '972500000000' })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, outreachId: 'other-invitation' })).toBe(false);
  });
  it('rejects missing consent, opt-out, disabled and expired journeys', () => {
    expect(canContinueBrokerInvitation({ ...base, journey: null })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, journey: { ...journey, interested_at: null } })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, journey: { ...journey, enabled: false } })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, journey: { ...journey, opted_out_at: new Date(now).toISOString() } })).toBe(false);
    expect(canContinueBrokerInvitation({ ...base, journey: { ...journey, interested_at: new Date(now - 86400000).toISOString() } })).toBe(false);
  });
});