/** Full CRM rows must come from an authenticated, RLS-scoped workspace read. */
export function isClientManagementPath(pathname: string): boolean {
  return ['/clients/all', '/clients/sellers', '/clients/buyers', '/clients/landlords', '/clients/renters'].includes(pathname)
    || /^\/lead-crm\/[^/]+$/.test(pathname);
}

export function showFullClientCard(
  userId: string | null | undefined,
  workspaceId: string | null | undefined,
  lead: { id: string; workspace_owner_id?: string | null } | null | undefined,
  selectedId: string | null,
): boolean {
  return Boolean(userId && workspaceId && selectedId && lead?.id === selectedId && lead.workspace_owner_id === workspaceId);
}