export const BUYER_MATCH_PAGE_SIZE = 10;

export function buyerMatchPage<T>(matches: T[], offset: number, limit = BUYER_MATCH_PAGE_SIZE) {
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.min(BUYER_MATCH_PAGE_SIZE, Math.max(1, Math.floor(limit)));
  return {
    matches: matches.slice(safeOffset, safeOffset + safeLimit),
    total: matches.length,
    offset: safeOffset,
    hasMore: safeOffset + safeLimit < matches.length,
  };
}
