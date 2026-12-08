export type BuyerLeadKind = 'buyer' | 'renter';

const isBuyerLeadKind = (value: unknown): value is BuyerLeadKind => value === 'buyer' || value === 'renter';

/** Card data wins; the locked client page is a fallback for legacy rows with no saved kind. */
export function resolveBuyerLeadKind(savedKind: unknown, category: unknown, pageKind?: unknown): BuyerLeadKind | null {
  if (isBuyerLeadKind(savedKind)) return savedKind;
  if (savedKind !== null && savedKind !== undefined && savedKind !== '') return null;
  if (isBuyerLeadKind(category)) return category;
  if (category !== null && category !== undefined && category !== '') return null;
  return isBuyerLeadKind(pageKind) ? pageKind : null;
}
