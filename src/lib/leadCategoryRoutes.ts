import type { LeadKind } from './leadCategoryFilters';

export const LEAD_CATEGORY_ROUTES: Partial<Record<LeadKind, string>> = {
  seller: '/clients/sellers',
  buyer: '/clients/buyers',
  landlord: '/clients/landlords',
  renter: '/clients/renters',
};

/** Legacy combined-list destinations always resolve to one of the four isolated pages. */
export function leadCategoryRoute(kind?: string | null): string {
  return LEAD_CATEGORY_ROUTES[kind as LeadKind] ?? '/clients/buyers';
}
