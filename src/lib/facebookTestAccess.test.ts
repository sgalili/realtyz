import { describe, expect, it } from 'vitest';
import { canSeeFacebookTestCard } from './facebookTestAccess';

describe('Facebook single-target test card access', () => {
  it('allows an authenticated Super Admin in any workspace', () => {
    expect(canSeeFacebookTestCard({ authenticated: true, simulated: false, rolesResolved: true, isSuperAdmin: true })).toBe(true);
  });

  it('hides the card from ordinary users and workspace-owner-only admin context', () => {
    expect(canSeeFacebookTestCard({ authenticated: true, simulated: false, rolesResolved: true, isSuperAdmin: false })).toBe(false);
  });

  it('fails closed while verified roles are unresolved', () => {
    expect(canSeeFacebookTestCard({ authenticated: true, simulated: false, rolesResolved: false, isSuperAdmin: true })).toBe(false);
  });

  it('never treats a simulated role or user as Super Admin authorization', () => {
    expect(canSeeFacebookTestCard({ authenticated: false, simulated: true, rolesResolved: true, isSuperAdmin: true })).toBe(false);
  });
});
