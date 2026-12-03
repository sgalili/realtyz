import { describe, expect, it } from 'vitest';
import { accountIdentity, genderedAccountRole, isAffiliateOnlyAccount } from './accountMode';
import type { AppRole } from '@/hooks/useUserRole';
import { readAppMode, writeAppMode } from '@/hooks/useAppMode';

describe('universal account identity', () => {
  it('contractors share developer tools without acquiring broker identity', () => {
    expect(accountIdentity(['developer'], 'contractor')).toEqual({ label: 'קבלן', home: '/developer-dashboard', canSwitch: true });
    expect(accountIdentity(['developer', 'affiliate'], 'contractor')).toEqual(accountIdentity(['developer'], 'contractor'));
    expect(accountIdentity(['property_seeker'], 'contractor').label).toBe('פרטי');
  });
  it.each([
    ['developer', 'יזם', '/developer-dashboard'],
    ['agent', 'מתווך', '/'],
    ['managing_broker', 'מתווך', '/'],
    ['property_owner', 'מפרסם', '/my-ads'],
    ['property_seeker', 'פרטי', '/public-listings'],
  ] as const)('retains %s identity with additive partner membership', (role, label, home) => {
    const before = accountIdentity([role]);
    const after = accountIdentity([role, 'affiliate']);
    expect(before).toEqual({ label, home, canSwitch: true });
    expect(after).toEqual(before);
    expect(isAffiliateOnlyAccount([role, 'affiliate'])).toBe(false);
  });
  it('never offers broker/developer identity to an affiliate-only account', () => {
    expect(accountIdentity(['affiliate'])).toEqual({ label: 'שותף', home: '/affiliate-network', canSwitch: false });
    expect(isAffiliateOnlyAccount(['affiliate'])).toBe(true);
    expect(isAffiliateOnlyAccount(['user', 'affiliate'])).toBe(true);
    expect(accountIdentity([] as AppRole[]).canSwitch).toBe(false);
  });
  it('uses the saved gender for the configured role and defaults unknown gender to masculine', () => {
    expect(genderedAccountRole('מתווך', 'female')).toBe('מתווכת');
    expect(genderedAccountRole('יזם', 'female')).toBe('יזמית');
    expect(genderedAccountRole('קבלן', 'female')).toBe('קבלנית');
    expect(genderedAccountRole('מתווך', null)).toBe('מתווך');
    expect(genderedAccountRole('חברת שיווק', 'female')).toBe('חברת שיווק');
  });
  it('keeps an unclassified user private until a primary type is chosen', () => {
    expect(accountIdentity(['user'])).toEqual({ label: 'פרטי', home: '/public-listings', canSwitch: true });
  });
  it('retains developer identity even with legacy broker and partner roles', () => {
    expect(accountIdentity(['agent', 'developer', 'affiliate'])).toEqual({ label: 'יזם', home: '/developer-dashboard', canSwitch: true });
  });
  it('isolates preferences by account and ignores the legacy global key', () => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('realtyz-app-mode', 'partner');
    expect(readAppMode('first')).toBe('broker');
    writeAppMode('partner', 'first');
    expect(readAppMode('first')).toBe('partner');
    expect(readAppMode('second')).toBe('broker');
    expect(readAppMode()).toBe('broker');
    writeAppMode('broker', 'first');
    expect(readAppMode('first')).toBe('broker');
  });
  it('defaults to the primary type in a new session even with a previously saved partner preference', () => {
    sessionStorage.clear();
    localStorage.setItem('realtyz-app-mode:first', 'partner');
    expect(readAppMode('first')).toBe('broker');
    writeAppMode('partner', 'first');
    expect(readAppMode('first')).toBe('partner');
    sessionStorage.clear();
    expect(readAppMode('first')).toBe('broker');
  });
});