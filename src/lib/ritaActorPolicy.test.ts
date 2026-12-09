import { describe, expect, it } from 'vitest';
import { resolveRitaActorPolicy } from '../../supabase/functions/_shared/ritaActorPolicy';

describe('Rita cross-channel actor policy', () => {
  it('does not infer workspace access from an authenticated roleless user', () => {
    expect(resolveRitaActorPolicy({ actorUserId: 'user', workspaceOwnerId: 'owner', roles: [] }).audience).toBe('external');
  });
  it('allows an explicitly proved workspace owner to use CRM actions', () => {
    const result = resolveRitaActorPolicy({ actorUserId: 'owner', workspaceOwnerId: 'owner', roles: [] });
    expect(result).toMatchObject({ audience: 'internal', canAccessCrm: true, canUseActions: true, canManageWorkspace: true });
  });
  it('keeps a lead-facing thread external even for an internal account', () => {
    expect(resolveRitaActorPolicy({ actorUserId: 'owner', workspaceOwnerId: 'owner', roles: ['owner'], leadFacing: true })).toMatchObject({ audience: 'client', canAccessCrm: false, canUseActions: false });
  });
  it('requires a user identity in addition to an internal role', () => {
    expect(resolveRitaActorPolicy({ actorUserId: null, roles: ['super_admin'] }).audience).toBe('external');
  });
});
