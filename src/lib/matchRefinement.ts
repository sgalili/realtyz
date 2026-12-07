/** Keyword refinement over already-ranked matches: keeps rank order, keeps only items containing every keyword. */
export function refineMatches<T extends { title?: string; address?: string; neighborhood?: string; city?: string; description?: string; match_reasons?: string[] }>(matches: T[], keywords: string): T[] {
  const terms = keywords.split(/[\s,،]+/).map(t => t.trim().toLowerCase()).filter(t => t.length > 1);
  if (!terms.length) return matches;
  return matches.filter(m => {
    const hay = [m.title, m.address, m.neighborhood, m.city, m.description, ...(m.match_reasons ?? [])].filter(Boolean).join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  });
}
