export const FACEBOOK_MANUAL_TEST_SOURCE = 'manual_test';

export type FacebookTestGroupRow = {
  id: string;
  group_name: string | null;
  group_icon?: string | null;
  group_url: string | null;
  page_id: string | null;
  join_status: string | null;
  pool_status: string | null;
  is_selected: boolean | null;
  is_blocked: boolean | null;
  source?: string | null;
};

/**
 * Test mode accepts confirmed personal memberships and groups imported for the
 * selected Page. Older Graph imports predate join_status/pool_status, so empty
 * metadata must not hide them; pending, reserve and other-Page rows stay out.
 */
export function isFacebookTestGroupVisible(group: FacebookTestGroupRow, selectedPageId: string | null): boolean {
  if (group.is_blocked || group.is_selected === false) return false;
  // A pasted test link is an explicit single-target request. The cloud runner
  // still verifies access when it executes; no membership is claimed here.
  if (group.source !== FACEBOOK_MANUAL_TEST_SOURCE) {
    if (group.join_status != null && group.join_status !== 'joined') return false;
    if (group.pool_status != null && group.pool_status !== 'active') return false;
  }
  if (group.page_id) return !!selectedPageId && String(group.page_id) === selectedPageId;
  return true;
}
