export type WaAudienceLead = {
  id: string;
  full_name: string | null;
  phone_number: string | null;
  city: string | null;
  lead_category: string | null;
  status: string | null;
  loyalty_tier: string | null;
};
export type WaAudienceFilters = { city: string; lead_category: string; status: string; loyalty_tier: string };
export const emptyWaAudienceFilters: WaAudienceFilters = { city: 'all', lead_category: 'all', status: 'all', loyalty_tier: 'all' };
export function filterWaAudience(rows: WaAudienceLead[], filters: WaAudienceFilters, search = '') {
  const needle = search.trim().toLocaleLowerCase('he');
  return rows.filter(row => Object.entries(filters).every(([field, value]) => value === 'all' || row[field as keyof WaAudienceFilters] === value)
    && (!needle || `${row.full_name ?? ''} ${row.phone_number ?? ''}`.toLocaleLowerCase('he').includes(needle)));
}
/** Counts for each facet retain the other selected audience filters. */
export function waAudienceFacetCounts(rows: WaAudienceLead[], filters: WaAudienceFilters, field: keyof WaAudienceFilters) {
  const matching = filterWaAudience(rows, { ...filters, [field]: 'all' });
  const counts = new Map<string, number>();
  for (const row of matching) {
    const value = row[field];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return { total: matching.length, options: [...counts].sort(([a], [b]) => a.localeCompare(b, 'he')) };
}