import { describe, expect, it } from 'vitest';
import { emptyWaAudienceFilters, filterWaAudience, waAudienceFacetCounts, type WaAudienceLead } from './waAudience';
const rows: WaAudienceLead[] = [
  { id: '1', full_name: 'אחד', phone_number: null, city: 'חיפה', lead_category: 'buyer', status: 'active', loyalty_tier: null },
  { id: '2', full_name: 'שניים', phone_number: null, city: 'חיפה', lead_category: 'seller', status: 'active', loyalty_tier: null },
  { id: '3', full_name: 'שלוש', phone_number: null, city: 'תל אביב', lead_category: 'buyer', status: 'inactive', loyalty_tier: null },
];
describe('full WhatsApp audiences', () => {
  it('retains every system recipient with no audience filter', () => {
    expect(filterWaAudience(rows, emptyWaAudienceFilters).map(row => row.id)).toEqual(['1', '2', '3']);
  });
  it('counts each audience exactly while retaining the selected city', () => {
    expect(waAudienceFacetCounts(rows, { ...emptyWaAudienceFilters, city: 'חיפה' }, 'lead_category')).toEqual({ total: 2, options: [['buyer', 1], ['seller', 1]] });
    expect(filterWaAudience(rows, { ...emptyWaAudienceFilters, city: 'חיפה', lead_category: 'buyer' }).map(row => row.id)).toEqual(['1']);
  });
});