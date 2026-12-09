export const RITA_INTERNAL_ROLES = new Set([
  'owner', 'admin', 'super_admin', 'manager', 'moderator', 'managing_broker', 'lead_agent',
  'broker', 'agent', 'team_member', 'assistant', 'junior_agent', 'member', 'staff',
]);

export type RitaActorPolicy = {
  audience: 'internal' | 'client' | 'external';
  actorUserId: string | null;
  workspaceOwnerId: string | null;
  canManageWorkspace: boolean;
  canAccessCrm: boolean;
  canUseActions: boolean;
};

/**
 * One authorization decision for every Rita channel. Each channel supplies only
 * facts it proved itself. A service key, phone number or role claim alone never
 * creates workspace access.
 */
export function resolveRitaActorPolicy(input: {
  actorUserId?: string | null;
  workspaceOwnerId?: string | null;
  roles?: string[];
  membershipRole?: string | null;
  whitelistedCompanion?: boolean;
  leadFacing?: boolean;
}): RitaActorPolicy {
  const actorUserId = input.actorUserId ?? null;
  const workspaceOwnerId = input.workspaceOwnerId ?? null;
  if (input.leadFacing) {
    return { audience: 'client', actorUserId, workspaceOwnerId, canManageWorkspace: false, canAccessCrm: false, canUseActions: false };
  }
  const roles = (input.roles ?? []).map(role => role.trim().toLowerCase()).filter(Boolean);
  const membershipRole = String(input.membershipRole ?? '').trim().toLowerCase();
  const ownsWorkspace = !!actorUserId && !!workspaceOwnerId && actorUserId === workspaceOwnerId;
  const hasInternalRole = roles.some(role => RITA_INTERNAL_ROLES.has(role));
  const hasInternalMembership = RITA_INTERNAL_ROLES.has(membershipRole);
  const internal = ownsWorkspace || input.whitelistedCompanion === true || hasInternalRole || hasInternalMembership;
  if (!actorUserId || !internal) {
    return { audience: 'external', actorUserId, workspaceOwnerId: null, canManageWorkspace: false, canAccessCrm: false, canUseActions: false };
  }
  return { audience: 'internal', actorUserId, workspaceOwnerId, canManageWorkspace: ownsWorkspace || membershipRole === 'owner' || roles.includes('owner'), canAccessCrm: true, canUseActions: true };
}
