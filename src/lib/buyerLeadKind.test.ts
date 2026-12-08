import { describe, expect, it } from 'vitest';
import { resolveBuyerLeadKind } from './buyerLeadKind';

describe('buyer and renter card identity', () => {
  it.each(['buyer','renter'] as const)('accepts a saved %s kind', kind => {
    expect(resolveBuyerLeadKind(kind,null)).toBe(kind);
  });

  it('uses the generated card category when preferences are incomplete', () => {
    expect(resolveBuyerLeadKind(undefined,'buyer')).toBe('buyer');
  });

  it('uses the active locked client page for a legacy card with no saved kind', () => {
    expect(resolveBuyerLeadKind(undefined,null,'renter')).toBe('renter');
  });

  it('never turns a seller or landlord into a property seeker', () => {
    expect(resolveBuyerLeadKind('seller','seller','buyer')).toBeNull();
    expect(resolveBuyerLeadKind(undefined,'landlord','renter')).toBeNull();
  });
});
