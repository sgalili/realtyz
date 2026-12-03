import { describe, expect, it } from 'vitest';
import { activeLeadSide, leadKindsForSide, parseLeadSide } from './leadCategoryFilters';

const broker = ['buyer', 'seller', 'renter', 'landlord'] as const;
describe('broker supply/demand sides', () => {
  it('supply groups sellers and landlords', () => {
    expect(leadKindsForSide('supply', [...broker])).toEqual(['seller', 'landlord']);
  });
  it('demand groups buyers and renters, keeping renters selectable', () => {
    expect(leadKindsForSide('demand', [...broker])).toEqual(['buyer', 'renter']);
  });
  it('a side is active only for its exact categories', () => {
    expect(activeLeadSide(['landlord', 'seller'], [...broker])).toBe('supply');
    expect(activeLeadSide(['seller'], [...broker])).toBeNull();
  });
  it('ignores unknown URL values', () => {
    expect(parseLeadSide('trader')).toBeNull();
    expect(parseLeadSide('demand')).toBe('demand');
  });
});
