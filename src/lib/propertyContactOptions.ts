import type { LeadContactOptions } from './leadTiers';

export const PROPERTY_CONTACT_OPTIONS_EVENT = 'toraff:property-contact-options';

export function propertyContactOptionsEvent(listingId: string, options: LeadContactOptions) {
  return new CustomEvent(PROPERTY_CONTACT_OPTIONS_EVENT, { detail: { listingId, options } });
}
