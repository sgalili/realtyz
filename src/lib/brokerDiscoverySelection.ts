export type DiscoverySelection = { selected: string[]; seen: string[] };

/** Refresh eligibility without selecting previously deselected records again. */
export function mergeDiscoverySelection(previous: DiscoverySelection | undefined, eligible: readonly string[]): DiscoverySelection {
  const allowed = new Set(eligible);
  const seen = new Set(previous?.seen ?? []);
  const selected = new Set((previous?.selected ?? []).filter(id => allowed.has(id)));
  for (const id of eligible) {
    if (!seen.has(id)) selected.add(id);
    seen.add(id);
  }
  return { selected: [...selected], seen: [...seen] };
}