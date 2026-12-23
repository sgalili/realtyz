import type { LeadContactOptions } from '@/lib/leadTiers';

export type PropertyContactKey = 'digital' | 'whatsapp' | 'phone';
export type PropertyAutomation = { mode: 'off' | 'semi' | 'autopilot'; account: 'self' | 'rita'; identity: 'self' | 'rita' };
export const PROPERTY_CONTACT_KEYS: PropertyContactKey[] = ['digital', 'whatsapp', 'phone'];
/** Opens the property's Rita panel from the card's head button. */
export const PROPERTY_RITA_EVENT = 'toraff:property-rita';

/** Each button's saved choice, or the default: semi automatic, from my WhatsApp, in my name. */
export function propertyAutomation(options: LeadContactOptions | null | undefined, key: PropertyContactKey, fallback?: Partial<PropertyAutomation>): PropertyAutomation {
  const saved = options?.automation?.[key];
  return { mode: saved?.mode ?? fallback?.mode ?? 'semi', account: saved?.account ?? fallback?.account ?? 'self', identity: saved?.identity ?? fallback?.identity ?? 'self' };
}

export const automationKey = (a: PropertyAutomation) => `${a.mode}|${a.account}|${a.identity}`;

/** How many different settings the three buttons have (1 when they all match). */
export function propertyAutomationVariants(options: LeadContactOptions | null | undefined, fallback?: Partial<PropertyAutomation>) {
  const all = PROPERTY_CONTACT_KEYS.map(key => propertyAutomation(options, key, fallback));
  return { first: all[0]!, count: new Set(all.map(automationKey)).size };
}
