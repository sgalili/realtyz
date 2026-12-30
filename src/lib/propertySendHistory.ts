import type { BuyerProperty } from '@/lib/buyerMatching';

/** One property sent to a client (table lead_property_sends). */
export type PropertySend = {
  id: string; lead_id: string; listing_id: string | null; source: string; external_id: string | null; url: string | null;
  fingerprint: string | null; snapshot: { price?: number | null; rooms?: number | null; sqm?: number | null; title?: string; address?: string; city?: string; photo?: string | null };
  sent_at: string; response: 'none' | 'interested' | 'rejected'; response_note: string | null; responded_at: string | null;
};

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/[״׳"'.,()\-–]/g, ' ').replace(/\s+/g, ' ').trim();
const cleanUrl = (u: string | null | undefined) => (u ? u.split('?')[0].replace(/\/+$/, '').toLowerCase() : '');

/**
 * The property itself, apart from the ad: city, street, house number, rooms and size (rounded), so a property
 * published again under a new ad is still recognized. Without a street or without rooms and size there is no fingerprint.
 */
export function propertyFingerprint(p: Pick<BuyerProperty, 'city' | 'address' | 'rooms' | 'sqm' | 'attributes'>): string | null {
  const address = norm(p.address);
  const street = address.replace(/\d+[א-ת]?/g, ' ').replace(/\s+/g, ' ').trim();
  const house = (address.match(/\d+/) ?? [String((p.attributes ?? {})['house_number'] ?? '')])[0];
  if (!street || (p.rooms == null && p.sqm == null)) return null;
  const sqm = p.sqm != null ? Math.round(Number(p.sqm) / 5) * 5 : '';
  return [norm(p.city), street, house, p.rooms ?? '', sqm].join('|');
}

/** The earlier send of this property to this client: same ad (id, link) or the same property details. */
export function findSend(p: BuyerProperty, sends: PropertySend[], listingId?: string | null): PropertySend | null {
  const url = cleanUrl(p.url);
  const fp = propertyFingerprint(p);
  return sends.find(s =>
    (listingId && s.listing_id === listingId)
    || (p.source === 'crm' && s.listing_id === p.id)
    || (s.source === p.source && s.external_id === p.id)
    || (!!url && cleanUrl(s.url) === url)
    || (!!fp && s.fingerprint === fp)) ?? null;
}

/** What changed since the send that is worth showing it again: a price drop of 2% or more. */
export function significantChange(p: BuyerProperty, send: PropertySend): string | null {
  const before = Number(send.snapshot?.price ?? 0);
  const now = Number(p.price ?? 0);
  if (before > 0 && now > 0 && now <= before * 0.98) return `המחיר ירד מ־₪${before.toLocaleString('he-IL')} ל־₪${now.toLocaleString('he-IL')}`;
  return null;
}

export const sendRecord = (p: BuyerProperty, listingId: string | null) => ({
  listing_id: listingId ?? (p.source === 'crm' ? p.id : null),
  source: p.source, external_id: p.source === 'crm' ? null : p.id, url: p.url, fingerprint: propertyFingerprint(p),
  snapshot: { price: p.price, rooms: p.rooms, sqm: p.sqm, title: p.title, address: p.address, city: p.city, photo: p.photos?.[0] ?? null },
});
