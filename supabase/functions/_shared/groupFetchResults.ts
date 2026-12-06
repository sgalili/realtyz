export type FetchedGroup = {
  group_id?: unknown;
  group_name?: unknown;
  is_member?: unknown;
  page_id?: unknown;
  [key: string]: unknown;
};

export function fetchedGroupKey(group: FetchedGroup): string {
  const pageId = group?.page_id === null || group?.page_id === undefined ? "personal" : String(group.page_id);
  return `${pageId}:${String(group?.group_id ?? "")}`;
}

/** Keep each Page's membership distinct across incremental worker callbacks. */
export function mergeFetchedGroups(existing: unknown, incoming: unknown, limit = 5000): FetchedGroup[] {
  const merged: FetchedGroup[] = [];
  const seen = new Set<string>();
  for (const list of [existing, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const group of list as FetchedGroup[]) {
      const key = fetchedGroupKey(group);
      if (!String(group?.group_id ?? "") || seen.has(key)) continue;
      seen.add(key);
      merged.push(group);
      if (merged.length >= limit) return merged;
    }
  }
  return merged;
}

const ACTIVITY_ONLY = /^(?:last\s+active\b|פעילה?\s+לאחרונה)/iu;
const ACTIVITY_SUFFIX = /\s*(?:[·•|]\s*)?(?:last\s+active\b.*|פעילה?\s+לאחרונה.*)$/iu;
const UNSAFE_TITLE_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Defense in depth for older runners: presence metadata is never a group title. */
export function cleanFetchedGroupName(value: unknown): string {
  for (const rawLine of String(value ?? "").split(/\n+/)) {
    const line = rawLine.replace(UNSAFE_TITLE_CONTROLS, "").replace(/\s+/g, " ").trim();
    if (!line || ACTIVITY_ONLY.test(line)) continue;
    const cleaned = line.replace(ACTIVITY_SUFFIX, "").trim();
    if (!cleaned || ACTIVITY_ONLY.test(cleaned)) continue;
    return Array.from(cleaned).slice(0, 200).join("").trim();
  }
  return "";
}

export function cleanFetchedGroupIcon(value: unknown): string | null {
  try {
    const url = new URL(String(value ?? "").trim());
    return url.protocol === "https:" ? url.href.slice(0, 4096) : null;
  } catch {
    return null;
  }
}

export function validJoinedGroup(group: FetchedGroup): { id: string; name: string; groupId: string; pageId: string | null; groupIcon: string | null } | null {
  const id = String(group?.group_id ?? "");
  const name = cleanFetchedGroupName(group?.group_name) || `קבוצה ${id}`;
  const rawPageId = group?.page_id;
  if (rawPageId !== undefined && rawPageId !== null && !/^\d+$/.test(String(rawPageId))) return null;
  const pageId = rawPageId === undefined || rawPageId === null ? null : String(rawPageId);
  if (!/^[A-Za-z0-9._-]+$/.test(id) || group?.is_member !== true) return null;
  return { id, name, groupId: `fb:${id}`, pageId, groupIcon: cleanFetchedGroupIcon(group?.group_icon) };
}
