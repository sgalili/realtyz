import { expect, it } from 'vitest';
import { BUYER_FEED_BUDGET_MS, shouldEnrichSearchGallery } from '../../supabase/functions/_shared/buyerSearchPolicy';
it('buyer feeds return before the caller deadline without optional gallery requests', () => {
  expect(BUYER_FEED_BUDGET_MS).toBe(80000);
  expect(shouldEnrichSearchGallery(false,true)).toBe(false);
});
it('ordinary property imports retain gallery enrichment', () => expect(shouldEnrichSearchGallery(false,false)).toBe(true));