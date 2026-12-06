import { fbGroupId, fbGroupUrlFrom } from './fbGroupUrl';
import { cleanGroupName } from './fbGroupText';

export type GroupInventoryRow = { group_id: string; group_name?: string | null; group_icon?: string | null; group_url?: string | null; member_count?: number | null; page_id?: string | null; is_selected?: boolean | null; is_blocked?: boolean | null; pool_status?: string | null };
export type InventoryGroup = { group_id: string; group_name: string; group_icon: string | null; group_url: string | null; member_count: number | null; connected: boolean; identityLabel: string };
export function buildFacebookGroupInventory(rows: GroupInventoryRow[], pages: { id: string; name: string | null }[]) {
  const pageNames = new Map(pages.map(page => [page.id, page.name || `עמוד ${page.id}`]));
  const byId = new Map<string, InventoryGroup>();
  let filteredCount = 0;
  for (const row of rows) {
    const id = fbGroupId(row.group_url) || fbGroupId(row.group_id.replace(/^(fb:|ext:|manual:)/, ''));
    if (!id || (row.page_id && !pageNames.has(row.page_id)) || row.is_selected === false || row.is_blocked || (row.pool_status && row.pool_status !== 'active')) { filteredCount++; continue; }
    const identity = row.page_id ? pageNames.get(row.page_id) || `עמוד ${row.page_id}` : 'פרופיל אישי';
    const existing = byId.get(id);
    if (existing) {
      if (!existing.identityLabel.split(' · ').includes(identity)) existing.identityLabel += ` · ${identity}`;
      if (!existing.group_icon && row.group_icon) existing.group_icon = row.group_icon;
      continue;
    }
    byId.set(id, { group_id: row.group_id, group_name: cleanGroupName(row.group_name) || 'קבוצה', group_icon: row.group_icon || null, group_url: fbGroupUrlFrom(row.group_url, id), member_count: row.member_count ?? null, connected: true, identityLabel: identity });
  }
  return { groups: [...byId.values()].sort((a, b) => a.identityLabel.localeCompare(b.identityLabel, 'he') || a.group_name.localeCompare(b.group_name, 'he')), filteredCount };
}