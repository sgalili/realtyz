/**
 * The city a client most likely means when the card names none: the broker's own service area.
 * Service areas are stored as "<עיר>" or "<עיר> - <שכונה>"; the first one wins, then the office city.
 */
export function officeServiceCity(serviceAreas: unknown, officeCity: unknown): string | null {
  const areas = Array.isArray(serviceAreas) ? serviceAreas : [];
  for (const area of areas) {
    const city = String(area ?? '').split(' - ')[0].trim();
    if (city) return city;
  }
  const office = String(officeCity ?? '').trim();
  return office || null;
}

/** True when the client card or its requirements already name a city or area. */
export function hasClientCity(preferences: Record<string, unknown>, leadCity?: string | null): boolean {
  const filled = (v: unknown) => Array.isArray(v) ? v.some(x => String(x ?? '').trim()) : !!String(v ?? '').trim();
  return filled(leadCity) || filled(preferences['cities']) || filled(preferences['city']);
}
