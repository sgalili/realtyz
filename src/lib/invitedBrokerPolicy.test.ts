import { describe, expect, it } from 'vitest';
import { acceptsInvitedBrokerCall, invitedBrokerCallStage } from './invitedBrokerPolicy';

describe('invited broker call selection', () => {
  it('does not interpret first interest as permission to dial', () => {
    expect(acceptsInvitedBrokerCall('כן', false)).toBe(false);
  });
  it('accepts a yes only after a voice offer', () => {
    expect(acceptsInvitedBrokerCall('כן', true)).toBe(true);
  });
  it.each(['כן','תתקשרי','יאללה','בטח'])('requires the voice offer before dialing for %s', text => {
    expect(acceptsInvitedBrokerCall(text,true)).toBe(true);
    expect(acceptsInvitedBrokerCall(text,false)).toBe(false);
  });
  it('does not treat a request for information or refusal as phone consent', () => {
    expect(acceptsInvitedBrokerCall('שלחי פרטים', true)).toBe(false);
    expect(acceptsInvitedBrokerCall('לא מעוניין', true)).toBe(false);
  });
  it('selects the dedicated invited stage before login', () => {
    expect(invitedBrokerCallStage(null)).toBe('invited');
  });
  it('keeps the existing welcome for a completed first login', () => {
    expect(invitedBrokerCallStage('2026-11-29T00:00:00Z')).toBe('onboarded_welcome');
  });
});