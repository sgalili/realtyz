export type LeadKind = 'buyer' | 'seller' | 'renter' | 'landlord' | 'broker' | 'affiliate';

export const LEAD_KINDS: LeadKind[] = ['buyer', 'seller', 'renter', 'landlord', 'broker', 'affiliate'];

/**
 * Filters on the server-resolved `leads.lead_category` (generated from the explicit
 * lead_kind, then interest_tag, then deal_type) so every lead belongs to one category.
 * No selection means unrestricted; any selection matches only the chosen categories (OR).
 */
export function leadCategoryOrFilter(selected: LeadKind[], available: LeadKind[], withExtraKinds = false): string | undefined {
  const active = [...new Set(selected)].filter((kind) => available.includes(kind));
  if (!active.length) return undefined;
  const base = `lead_category.in.(${active.join(',')})`;
  // A client can hold more than one type (preferences.lead_kinds), and then shows in each of its lists.
  return withExtraKinds ? [base, ...active.map((kind) => `preferences->lead_kinds.cs.["${kind}"]`)].join(',') : base;
}

/** Client fallback mirroring the server column for rows fetched before it existed. */
export function resolveLeadKind(lead: { lead_category?: string | null; preferences?: any } | null | undefined): LeadKind | null {
  const value = String(lead?.lead_category ?? lead?.preferences?.lead_kind ?? '');
  return (LEAD_KINDS as string[]).includes(value) ? (value as LeadKind) : null;
}

export function visibleLeadKinds(options: {
  ownerOnly: boolean;
  developer: boolean;
  broker: boolean;
  affiliateConsented: boolean;
}): LeadKind[] {
  const kinds: LeadKind[] = options.ownerOnly ? ['buyer', 'renter']
    : options.developer ? ['buyer', 'broker']
    : ['buyer', 'seller', 'renter', 'landlord', 'broker'];
  const visible = options.broker ? kinds.filter((kind) => kind !== 'broker') : kinds;
  return options.affiliateConsented ? [...visible, 'affiliate'] : visible;
}

/** Broker workflow sides; granular categories stay independently selectable. */
export type LeadSide = 'supply' | 'demand';
export const LEAD_SIDE_KINDS: Record<LeadSide, LeadKind[]> = {
  supply: ['seller', 'landlord'],
  demand: ['buyer', 'renter'],
};
export function parseLeadSide(value: string | null | undefined): LeadSide | null {
  return value === 'supply' || value === 'demand' ? value : null;
}
/** Selecting a side narrows to its categories that the viewer can see. */
export function leadKindsForSide(side: LeadSide, available: LeadKind[]): LeadKind[] {
  return LEAD_SIDE_KINDS[side].filter((kind) => available.includes(kind));
}
/** The active side, only when the selection is exactly that side's visible categories. */
export function activeLeadSide(selected: LeadKind[], available: LeadKind[]): LeadSide | null {
  const key = [...new Set(selected)].sort().join(',');
  for (const side of ['supply', 'demand'] as LeadSide[]) {
    const kinds = leadKindsForSide(side, available);
    if (kinds.length && [...kinds].sort().join(',') === key) return side;
  }
  return null;
}
