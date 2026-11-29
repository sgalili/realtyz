import { describe, expect, it } from 'vitest';
import {
  BROKER_INVITATION_TEMPLATE,
  brokerInvitation,
  firstBrokerDestination,
  renderBrokerInvitation,
} from './brokerInvitation';
import { recipientIsSilent } from '../../supabase/functions/_shared/adminOnboarding';

describe('admin broker onboarding', () => {
  it('first invitation targets the broker account without credentials or session tokens', () => {
    const invitation = brokerInvitation({ id: 'broker-id', full_name: 'דולי אידלסון' });
    expect(invitation.link).toBe('https://toraff.co.il/auth?broker=broker-id');
    expect(new URL(invitation.link).searchParams.has('token')).toBe(false);
  });
  it('keeps the personal login link out of the initial invitation copy', () => {
    expect(BROKER_INVITATION_TEMPLATE).toContain('{brokerName}');
    expect(BROKER_INVITATION_TEMPLATE).not.toContain('{authLink}');
    const invitation = brokerInvitation({ id: 'broker-id', full_name: 'דולי אידלסון' });
    expect(invitation.message).not.toContain(invitation.link);
    expect(invitation.message).not.toContain('{');
  });
  it('invitation greeting stays clean without a broker name or premature login link', () => {
    const message = renderBrokerInvitation(BROKER_INVITATION_TEMPLATE, { brokerName: '  ', authLink: 'https://toraff.co.il/auth?broker=x' });
    expect(message).not.toContain('{brokerName}');
    expect(message).not.toContain('https://toraff.co.il/auth?broker=x');
  });
  it('only server first-login destination changes normal homepage routing', () => {
    expect(firstBrokerDestination('/properties')).toBe('/properties');
    expect(firstBrokerDestination('/')).toBe('/');
    expect(firstBrokerDestination('https://attacker.example')).toBe('/');
  });
  it('suppresses broker messages before first login', async () => {
    expect(await recipientIsSilent({ rpc: async () => ({ data: true }) }, '0522973500')).toBe(true);
  });
  it('allows normal notification handling after first login', async () => {
    expect(await recipientIsSilent({ rpc: async () => ({ data: false }) }, '0522973500')).toBe(false);
  });
  it('fails closed if silence state is unavailable', async () => {
    await expect(recipientIsSilent({ rpc: async () => ({ error: new Error('offline') }) }, '0522973500')).rejects.toThrow('onboarding_delivery_guard_unavailable');
  });
});