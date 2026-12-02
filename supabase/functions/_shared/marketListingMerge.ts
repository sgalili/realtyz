/** Sparse feed refreshes never erase previously observed listing facts. */
export function mergeScannedMarketListing(previous: Record<string,unknown>, incoming: Record<string,unknown>): Record<string,unknown> {
  const present = (value:unknown) => value !== null && value !== undefined && value !== '' && (!Array.isArray(value) || value.length > 0);
  const result = { ...previous };
  for (const [key,value] of Object.entries(incoming)) {
    if (!present(value)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const before = previous[key];
      result[key] = mergeScannedMarketListing(before && typeof before === 'object' && !Array.isArray(before) ? before as Record<string,unknown> : {}, value as Record<string,unknown>);
    } else result[key] = value;
  }
  return result;
}