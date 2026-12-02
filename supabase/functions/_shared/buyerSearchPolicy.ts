/** Buyer matching returns usable feed rows before optional per-item photo calls. */
export const BUYER_FEED_BUDGET_MS = 80_000;
export function shouldEnrichSearchGallery(previewOnly: boolean, buyerLive: boolean) {
  return !previewOnly && !buyerLive;
}