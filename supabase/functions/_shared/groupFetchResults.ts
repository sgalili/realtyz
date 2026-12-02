export type FetchedGroup = {
  group_id?: unknown;
  group_name?: unknown;
  is_member?: unknown;
  [key: string]: unknown;
};

/** Keep one stable copy of each group across incremental worker callbacks. */
export function mergeFetchedGroups(existing: unknown, incoming: unknown, limit = 500): FetchedGroup[] {
  const merged: FetchedGroup[] = [];
  const seen = new Set<string>();
  for (const list of [existing, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const group of list as FetchedGroup[]) {
      const id = String(group?.group_id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      merged.push(group);
      if (merged.length >= limit) return merged;
    }
  }
  return merged;
}

export function validJoinedGroup(group: FetchedGroup): { id: string; name: string; groupId: string } | null {
  const id = String(group?.group_id ?? "");
  const name = String(group?.group_name ?? "").trim().slice(0, 200);
  if (!/^[A-Za-z0-9._-]+$/.test(id) || !name || group?.is_member !== true) return null;
  return { id, name, groupId: `fb:${id}` };
}
