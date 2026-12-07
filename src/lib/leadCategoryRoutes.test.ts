import { describe, expect, it } from 'vitest';
import { leadCategoryRoute } from './leadCategoryRoutes';

describe('lead category routes', () => {
  it.each([
    ['seller', '/clients/sellers'],
    ['buyer', '/clients/buyers'],
    ['landlord', '/clients/landlords'],
    ['renter', '/clients/renters'],
  ])('routes %s only to its isolated page', (kind, expected) => {
    expect(leadCategoryRoute(kind)).toBe(expected);
  });

  it('never routes unknown legacy categories to the removed combined list', () => {
    expect(leadCategoryRoute('broker')).toBe('/clients/buyers');
    expect(leadCategoryRoute(null)).toBe('/clients/buyers');
  });
});
