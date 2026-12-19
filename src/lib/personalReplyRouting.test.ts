import { describe, expect, it } from 'vitest';
import { decidePersonalReply, phoneLast9, phoneLast9Pattern, userIsChatting } from './personalReplyRouting';

const lead = (rita_mode: string | null, ai_autopilot: boolean | null = null, wa_opt_out = false) => ({ id: 'L1', rita_mode, ai_autopilot, wa_opt_out });
const settings = (rita_mode: string | null, identity?: 'self' | 'rita', more: Record<string, unknown> = {}) => ({ rita_mode, ai_paused: false, extra: identity ? { rita_identities: { workspace: identity, ...more } } : {} });

describe('decidePersonalReply', () => {
  it('a reminder or single send to a client card follows the card mode and identity on the same line', () => {
    expect(decidePersonalReply({ campaign: null, lead: lead('autopilot'), settings: settings('semi', 'self', { 'lead:L1': 'rita' }) }))
      .toEqual({ act: true, mode: 'autopilot', identity: 'rita', batch: 'lead:L1', source: 'lead' });
  });
  it('a card without its own mode follows the workspace mode and identity, as the badge shows', () => {
    expect(decidePersonalReply({ campaign: null, lead: lead(null), settings: settings('semi', 'self') }))
      .toMatchObject({ act: true, mode: 'semi', identity: 'self', source: 'lead' });
    expect(decidePersonalReply({ campaign: null, lead: lead(null), settings: settings('off', 'self') })).toEqual({ act: false, reason: 'workspace_off' });
  });
  it('notify only on the card never answers, even after a campaign with auto follow-up', () => {
    expect(decidePersonalReply({ campaign: { batch: 'b1', mode: 'autopilot', identity: 'rita' }, lead: lead('off'), settings: settings('autopilot') })).toEqual({ act: false, reason: 'lead_off' });
    expect(decidePersonalReply({ campaign: null, lead: lead(null, false), settings: settings('autopilot') })).toEqual({ act: false, reason: 'lead_off' });
  });
  it('the follow-up chosen at send time decides when the card is not notify only', () => {
    expect(decidePersonalReply({ campaign: { batch: 'b1', mode: 'semi', identity: 'self' }, lead: lead('autopilot'), settings: settings('autopilot', 'rita') }))
      .toEqual({ act: true, mode: 'semi', identity: 'self', batch: 'b1', source: 'campaign' });
    expect(decidePersonalReply({ campaign: { batch: 'b1', mode: 'off', identity: 'self' }, lead: lead('autopilot'), settings: null })).toEqual({ act: false, reason: 'campaign_off' });
  });
  it('a platform user without a card and without a saved choice gets nothing invented', () => {
    expect(decidePersonalReply({ campaign: null, lead: null, settings: settings('autopilot', 'rita') })).toEqual({ act: false, reason: 'no_choice' });
  });
  it('Rita paused and an opted out client stop every answer', () => {
    expect(decidePersonalReply({ campaign: { batch: 'b1', mode: 'autopilot', identity: 'rita' }, lead: null, settings: { ...settings('autopilot'), ai_paused: true } })).toEqual({ act: false, reason: 'paused' });
    expect(decidePersonalReply({ campaign: null, lead: lead('autopilot', true, true), settings: null })).toEqual({ act: false, reason: 'opted_out' });
  });
});

describe('phone matching', () => {
  it('uses the last 9 digits whatever the format', () => {
    expect(phoneLast9('972501234567@c.us')).toBe('501234567');
    expect(phoneLast9('050-123-4567')).toBe('501234567');
    expect(phoneLast9('+972 50 123 4567')).toBe('501234567');
    expect(phoneLast9('1234')).toBe('');
    expect(phoneLast9Pattern('501234567')).toBe('%5%0%1%2%3%4%5%6%7');
  });
});

describe('userIsChatting', () => {
  const at = '2026-12-19T10:00:00.000Z';
  it('a reminder typed on the phone before the first reply does not hold the automatic answer', () => {
    expect(userIsChatting([{ direction: 'out', event_type: 'outgoingMessageReceived', created_at: '2026-12-19T09:00:00.000Z' }], at)).toBe(false);
  });
  it('typing back after the contact wrote means the user is in the chat himself', () => {
    expect(userIsChatting([
      { direction: 'in', event_type: 'incomingMessageReceived', created_at: '2026-12-19T09:00:00.000Z' },
      { direction: 'out', event_type: 'outgoingMessageReceived', created_at: '2026-12-19T09:10:00.000Z' },
    ], at)).toBe(true);
  });
  it('answers sent by the system and old messages do not count', () => {
    expect(userIsChatting([
      { direction: 'in', event_type: 'incomingMessageReceived', created_at: '2026-12-19T09:00:00.000Z' },
      { direction: 'out', event_type: 'outgoingAPIMessageReceived', created_at: '2026-12-19T09:10:00.000Z' },
      { direction: 'in', event_type: 'incomingMessageReceived', created_at: '2026-12-18T08:00:00.000Z' },
      { direction: 'out', event_type: 'outgoingMessageReceived', created_at: '2026-12-18T08:10:00.000Z' },
    ], at)).toBe(false);
  });
});
