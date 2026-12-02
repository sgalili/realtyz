type Candidate = { external_id?: string | null; sqm?: number | null; price?: number | null; rooms?: number | null; attributes?: Record<string,unknown> };
/** Spend detail calls only on plausible candidates whose requested facts are missing. */
export function buyerFactEnrichmentCandidates<T extends Candidate>(rows:T[], filters:Record<string,unknown>):T[] {
  const numeric = (value:unknown) => value == null || value === '' ? null : Number(value);
  return rows.filter(row => {
    for (const [field,minKey,maxKey] of [['price','min_price','max_price'],['rooms','rooms_min','rooms_max']] as const) {
      const value = row[field]; const min = numeric(filters[minKey]); const max = numeric(filters[maxKey]);
      if (value != null && ((min != null && value < min) || (max != null && value > max))) return false;
    }
    const amenities = filters['amenities'];
    const required = amenities && typeof amenities === 'object' && !Array.isArray(amenities) ? amenities as Record<string,unknown> : {};
    return ((filters['sqm_min'] != null || filters['sqm_max'] != null) && row.sqm == null)
      || (filters['property_type'] != null && !row.attributes?.['property_type'])
      || Object.keys(required).some(key => row.attributes?.[key] == null);
  }).slice(0,6);
}