export const JOINED_GROUPS_URL = 'https://www.facebook.com/groups/joins/';

export function facebookPageGroupsUrl(pageId) {
  const id = String(pageId || '');
  if (!/^\d+$/.test(id)) throw new Error('invalid_facebook_page_id');
  return `https://www.facebook.com/${id}/groups/`;
}

const RESERVED_GROUP_PATHS = new Set(['joins', 'feed', 'discover', 'create', 'search']);
const ACTIVITY_ONLY = /^(?:last\s+active\b|פעילה?\s+לאחרונה)/iu;
const ACTIVITY_SUFFIX = /\s*(?:[·•|]\s*)?(?:last\s+active\b.*|פעילה?\s+לאחרונה.*)$/iu;
const UNSAFE_TITLE_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Remove Facebook presence metadata without confusing it with the group's title. */
export function cleanFacebookGroupTitle(value) {
  for (const rawLine of String(value || '').split(/\n+/)) {
    const line = rawLine.replace(UNSAFE_TITLE_CONTROLS, '').replace(/\s+/g, ' ').trim();
    if (!line || ACTIVITY_ONLY.test(line)) continue;
    const cleaned = line.replace(ACTIVITY_SUFFIX, '').trim();
    if (!cleaned || ACTIVITY_ONLY.test(cleaned)) continue;
    return Array.from(cleaned).slice(0, 200).join('').trim();
  }
  return '';
}

/** Only absolute HTTPS images are persisted; missing or malformed avatars stay null. */
export function cleanFacebookGroupIcon(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' ? url.href.slice(0, 4096) : null;
  } catch {
    return null;
  }
}

/** Prefer the actual heading/link text over ARIA or surrounding presence metadata. */
export function extractFacebookGroupName(link) {
  for (const candidate of [link?.heading, link?.text, link?.label]) {
    const name = cleanFacebookGroupTitle(candidate);
    if (name) return name;
  }
  return '';
}

/** Facebook requires the personal profile for the joined-groups page. */
export function isActingAsFacebookPage(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return false;
  return [
    /switch to your (?:personal )?profile to (?:see|view|use|join)/i,
    /you(?:'re| are) (?:currently )?using facebook as (?:a )?page/i,
    /acting as (?:a )?page/i,
    /עליך לעבור לפרופיל (?:האישי )?כדי/,
    /כדי לראות את הקבוצות.*עבור לפרופיל/,
    /אתה משתמש בפייסבוק בתור עמוד/,
    /את משתמשת בפייסבוק בתור עמוד/,
  ].some((pattern) => pattern.test(value));
}

/** Convert the page's plain link snapshots into deduplicated group records. */
export function extractFacebookGroups(rawLinks, syncing, limit = syncing ? 1200 : 60) {
  const out = [];
  const byId = new Map();
  for (const link of Array.isArray(rawLinks) ? rawLinks : []) {
    const match = String(link?.href || '').match(/facebook\.com\/groups\/([A-Za-z0-9._-]+)/);
    if (!match) continue;
    const id = match[1];
    if (RESERVED_GROUP_PATHS.has(id)) continue;
    const groupIcon = cleanFacebookGroupIcon(link?.image || link?.icon);
    const existing = byId.get(id);
    if (existing) {
      if (!existing.group_icon && groupIcon) existing.group_icon = groupIcon;
      continue;
    }
    if (out.length >= limit) break;
    const name = extractFacebookGroupName(link);
    if (name.length < 2) continue;
    const member = String(link?.cardText || '').match(/([\d.,]+)\s*(K|אלף)?\s*(חברים|members)/i);
    const base = member ? Number.parseFloat(member[1].replace(/,/g, '')) : NaN;
    const group = {
      group_id: id,
      group_name: name,
      group_url: `https://www.facebook.com/groups/${id}`,
      group_icon: groupIcon,
      member_count: Number.isFinite(base) ? Math.round(base * (member[2] ? 1000 : 1)) : null,
      posts_per_day: null,
      privacy: null,
      is_member: syncing,
      activity_text: null,
    };
    byId.set(id, group);
    out.push(group);
  }
  return out;
}

/**
 * Collect with a hard round/time budget. Every new batch is persisted by the
 * caller before scrolling again, so a later navigation or callback failure
 * cannot discard groups that were already discovered.
 */
export async function collectGroupsInBatches({
  readGroups,
  scroll,
  onBatch,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxRounds = 12,
  stableRounds = 2,
  maxDurationMs = 35_000,
  pauseMs = 700,
  maxGroups = 1000,
  now = Date.now,
}) {
  const startedAt = now();
  const all = [];
  const seen = new Set();
  let stable = 0;

  for (let round = 0; round < maxRounds && now() - startedAt < maxDurationMs; round += 1) {
    const found = await readGroups();
    const fresh = [];
    for (const group of found) {
      if (!group?.group_id || seen.has(group.group_id) || all.length >= maxGroups) continue;
      seen.add(group.group_id);
      all.push(group);
      fresh.push(group);
    }
    if (fresh.length) {
      stable = 0;
      await onBatch?.(fresh, all.length);
    } else {
      stable += 1;
    }
    if (stable >= stableRounds || all.length >= maxGroups) break;
    if (round + 1 >= maxRounds || now() - startedAt >= maxDurationMs) break;
    await scroll();
    await pause(pauseMs);
  }
  return all;
}
