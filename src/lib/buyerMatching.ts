import { normalizePropertyAttributes } from './propertyAttributes';
import { parseBuyerBudget } from './buyerBudget';
export type BuyerCriteria = Record<string, unknown>;
export type BuyerProperty = {
  id: string; source: string; title: string; address: string; city: string;
  neighborhood: string; price: number | null; rooms: number | null; sqm: number | null;
  property_type: string; deal_type: string; photos: string[]; url: string | null;
  attributes: Record<string, unknown>; description: string; last_seen_at: string | null;
};
const number = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(/[,₪\s]/g, '') : v); return Number.isFinite(n) ? n : null;
};
const text = (v: unknown) => String(v ?? '').trim().replace(/[״׳"'.,]/g, '').replace(/\s+/g, ' ').toLowerCase();
const list = (v: unknown) => Array.isArray(v) ? v.map(text).filter(Boolean) : text(v) ? [text(v)] : [];
/** "הרצליה הירוקה / נווה עובד" means either neighborhood. */
export const splitAreas = (values: string[]) => values.flatMap(v => v.split(/\s*(?:\/|,|;|\|| או )\s*/)).map(v => v.trim()).filter(Boolean);
const types: Record<string,string> = { 'דירה':'apartment','בית פרטי':'house','וילה':'house','פנטהאוז':'penthouse','דופלקס':'duplex','מגרש':'land','משרד':'office','דירת גן':'garden_apartment','מיני פנטהאוז':'mini_penthouse','סטודיו':'studio','חנות':'shop','מחסן':'warehouse' };
/** Unknown facts never satisfy a hard constraint. No silent budget/location widening. */
export function buyerPropertyMatches(criteria: BuyerCriteria, property: BuyerProperty): boolean {
  const cities = list(criteria['cities']).length ? list(criteria['cities']) : list(criteria['city']);
  if (cities.length && !cities.some(city => text(property.city) === city)) return false;
  const neighborhoods = splitAreas(list(criteria['neighborhoods']).length ? list(criteria['neighborhoods']) : list(criteria['neighborhood']));
  const place = text([property.neighborhood,property.address].join(' '));
  if (neighborhoods.length && !neighborhoods.some(hood => place.includes(hood) || (!!text(property.neighborhood) && hood.includes(text(property.neighborhood))))) return false;
  if (criteria['address'] && !text(property.address).includes(text(criteria['address']))) return false;
  if (criteria['deal_type'] && property.deal_type !== criteria['deal_type']) return false;
  const type = text(criteria['property_type']);
  if (type && (types[text(property.property_type)] ?? text(property.property_type)) !== (types[type] ?? type)) return false;
  const budgetRange = parseBuyerBudget(criteria['budget_range']);
  const minPrice = number(criteria['budget_min']) ?? budgetRange?.budget_min ?? null;
  const maxPrice = number(criteria['budget_max']) ?? budgetRange?.budget_max ?? null;
  const ranges: [number | null, number | null, number | null][] = [
    [property.price,minPrice,maxPrice],
    [property.rooms,number(criteria['rooms_min']) ?? number(criteria['rooms']),number(criteria['rooms_max'])],
    [property.sqm,number(criteria['sqm_min']) ?? number(criteria['sqm']),number(criteria['sqm_max'])],
    [number(property.attributes['floor']),number(criteria['floor_min']) ?? number(criteria['floor']),number(criteria['floor_max'])],
  ];
  for (const [value,min,max] of ranges) {
    if ((min !== null || max !== null) && value === null) return false;
    if (value !== null && ((min !== null && value < min) || (max !== null && value > max))) return false;
  }
  for (const key of ['parking','elevator','balcony','mamad','storage','bicycle_storage','accessibility','pets','furnished']) {
    if (typeof criteria[key] === 'boolean' && property.attributes[key] !== criteria[key]) return false;
  }
  const proximity = list(criteria['proximity']);
  const surroundings = text([property.description,JSON.stringify(property.attributes['proximity'] ?? '')].join(' '));
  if (proximity.some(requirement => !surroundings.includes(requirement))) return false;
  const view = text(criteria['view_type']);
  if (view && !text([property.attributes['view_type'],property.description].join(' ')).includes(view)) return false;
  const balconyTypes = list(criteria['balcony_types']);
  if (balconyTypes.some(type => !text([property.attributes['balcony_types'],property.description].join(' ')).includes(type))) return false;
  const haystack = text([property.description,property.address,JSON.stringify(property.attributes)].join(' '));
  for (const requirement of list(criteria['requirements'])) if (!haystack.includes(requirement)) return false;
  if (criteria['preferred_area'] && !text([property.city,property.neighborhood,property.address].join(' ')).includes(text(criteria['preferred_area']))) return false;
  if (criteria['move_in_date'] && criteria['move_in_date'] !== 'מיידית') {
    const availability = Date.parse(String(property.attributes['available_from'] ?? property.attributes['move_in_date'] ?? ''));
    const requested = Date.parse(String(criteria['move_in_date']));
    if (!Number.isFinite(availability) || !Number.isFinite(requested) || availability > requested) return false;
  }
  return true;
}
export function normalizeBuyerProperty(row: Record<string, unknown>, source: string): BuyerProperty {
  const rawFeatures = row['features'];
  const features = Array.isArray(rawFeatures) ? Object.assign({},...rawFeatures.filter(v => v && typeof v === 'object')) as Record<string,unknown> : rawFeatures && typeof rawFeatures === 'object' ? rawFeatures as Record<string,unknown> : {};
  const attributes = normalizePropertyAttributes({ ...features,...(row['attributes'] && typeof row['attributes'] === 'object' && !Array.isArray(row['attributes']) ? row['attributes'] as Record<string,unknown> : {}) });
  for (const key of ['floor','parking','elevator','available_from']) if (row[key] !== null && row[key] !== undefined) attributes[key] = row[key];
  const normalized = normalizePropertyAttributes(attributes);
  const photos = row['photos'] ?? row['media_photos'];
  return {
    id:String(row['id'] ?? row['external_id']),source,title:String(row['title'] ?? row['property_title'] ?? row['address'] ?? ''),
    address:String(row['address'] ?? ''),city:String(row['city'] ?? ''),neighborhood:String(row['neighborhood'] ?? ''),
    price:number(row['price'] ?? row['asking_price']),rooms:number(row['rooms']),sqm:number(row['sqm'] ?? row['size_sqm']),
    property_type:String(row['property_type'] ?? attributes['property_type'] ?? attributes['propertyType'] ?? attributes['subcategory'] ?? ''),deal_type:String(row['deal_type'] ?? ''),
    photos:Array.isArray(photos) ? photos.filter((p): p is string => typeof p === 'string' && /^https:\/\//.test(p)) : [],
    url: typeof row['source_url'] === 'string' && /^https:\/\//.test(row['source_url']) ? row['source_url'] : null,
    attributes:normalized,description:String(row['description'] ?? ''),last_seen_at:typeof row['last_seen_at'] === 'string' ? row['last_seen_at'] : null,
  };
}