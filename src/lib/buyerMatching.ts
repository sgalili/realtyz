import { normalizePropertyAttributes } from './propertyAttributes';
import { parseBuyerBudget } from './buyerBudget';
export type BuyerCriteria = Record<string, unknown>;
export type BuyerProperty = {
  id: string; source: string; title: string; address: string; city: string;
  neighborhood: string; price: number | null; rooms: number | null; sqm: number | null;
  property_type: string; deal_type: string; photos: string[]; url: string | null;
  attributes: Record<string, unknown>; description: string; last_seen_at: string | null;
  match_reasons?: string[];
};
const number = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(/[,₪\s]/g, '') : v); return Number.isFinite(n) ? n : null;
};
const text = (v: unknown) => String(v ?? '').trim().replace(/[״׳"'.,]/g, '').replace(/\s+/g, ' ').toLowerCase();
const list = (v: unknown) => Array.isArray(v) ? v.map(text).filter(Boolean) : text(v) ? [text(v)] : [];
/** Area alternatives are split before punctuation normalization so commas remain separators. */
export const splitAreas = (values: unknown[]) => values.flatMap(v => String(v ?? '').split(/\s*(?:\/|,|;|\|| או )\s*/)).map(text).filter(Boolean);
const types: Record<string,string> = { 'דירה':'apartment','בית פרטי':'house','וילה':'house','פנטהאוז':'penthouse','דופלקס':'duplex','מגרש':'land','משרד':'office','דירת גן':'garden_apartment','מיני פנטהאוז':'mini_penthouse','סטודיו':'studio','חנות':'shop','מחסן':'warehouse' };

export type BuyerMatchScore = { matches: boolean; exact: boolean; score: number };
/** Core facts stay mandatory; sparse optional metadata affects rank instead of causing false zero results. */
export function buyerPropertyScore(criteria: BuyerCriteria, property: BuyerProperty): BuyerMatchScore {
  const cities = list(criteria['cities']).length ? list(criteria['cities']) : list(criteria['city']);
  if (cities.length && !cities.some(city => text(property.city) === city)) return { matches:false, exact:false, score:0 };
  if (criteria['deal_type'] && property.deal_type !== criteria['deal_type']) return { matches:false, exact:false, score:0 };
  const type = text(criteria['property_type']);
  const actualType = types[text(property.property_type)] ?? text(property.property_type);
  if (type && actualType && actualType !== (types[type] ?? type)) return { matches:false, exact:false, score:0 };
  const budgetRange = parseBuyerBudget(criteria['budget_range']);
  const minPrice = number(criteria['budget_min']) ?? budgetRange?.budget_min ?? null;
  const maxPrice = number(criteria['budget_max']) ?? budgetRange?.budget_max ?? null;
  const ranges: [number | null, number | null, number | null][] = [
    [property.price,minPrice,maxPrice],
    [property.rooms,number(criteria['rooms_min']) ?? number(criteria['rooms']),number(criteria['rooms_max'])],
    [property.sqm,number(criteria['sqm_min']) ?? number(criteria['sqm']),number(criteria['sqm_max'])],
  ];
  for (const [value,min,max] of ranges) {
    if ((min !== null || max !== null) && value === null) return { matches:false, exact:false, score:0 };
    if (value !== null && ((min !== null && value < min) || (max !== null && value > max))) return { matches:false, exact:false, score:0 };
  }

  let possible = 0, earned = 0;
  const preference = (satisfied: boolean, weight = 1) => { possible += weight; if (satisfied) earned += weight; };
  if (type) preference(actualType === (types[type] ?? type), 2);
  const rawNeighborhoods = criteria['neighborhoods'] ?? criteria['neighborhood'];
  const neighborhoods = splitAreas(Array.isArray(rawNeighborhoods) ? rawNeighborhoods : rawNeighborhoods ? [rawNeighborhoods] : []);
  const place = text([property.neighborhood,property.address].join(' '));
  if (neighborhoods.length) {
    const areaMatch = neighborhoods.some(hood => place.includes(hood) || (!!text(property.neighborhood) && hood.includes(text(property.neighborhood))));
    // A positively different neighborhood is outside the requested area. A missing tag remains eligible as a close match.
    if (text(property.neighborhood) && !areaMatch) return { matches:false, exact:false, score:0 };
    preference(areaMatch, 4);
  }
  if (criteria['address']) preference(text(property.address).includes(text(criteria['address'])), 3);

  for (const key of ['parking','elevator','balcony','mamad','storage','bicycle_storage','accessibility','pets','furnished']) {
    if (typeof criteria[key] !== 'boolean') continue;
    const observed = property.attributes[key];
    if (typeof observed === 'boolean' && observed !== criteria[key]) return { matches:false, exact:false, score:0 };
    preference(observed === criteria[key]);
  }
  const proximity = list(criteria['proximity']);
  const surroundings = text([property.description,JSON.stringify(property.attributes['proximity'] ?? '')].join(' '));
  for (const requirement of proximity) preference(surroundings.includes(requirement));
  const view = text(criteria['view_type']);
  if (view) preference(text([property.attributes['view_type'],property.description].join(' ')).includes(view));
  const balconyTypes = list(criteria['balcony_types']);
  for (const balconyType of balconyTypes) preference(text([property.attributes['balcony_types'],property.description].join(' ')).includes(balconyType));
  const haystack = text([property.description,property.address,JSON.stringify(property.attributes)].join(' '));
  for (const requirement of list(criteria['requirements'])) preference(haystack.includes(requirement));
  if (criteria['preferred_area']) preference(text([property.city,property.neighborhood,property.address].join(' ')).includes(text(criteria['preferred_area'])), 2);

  const floor = number(property.attributes['floor']);
  const floorMin = number(criteria['floor_min']) ?? number(criteria['floor']);
  const floorMax = number(criteria['floor_max']);
  if (floorMin !== null || floorMax !== null) preference(floor !== null && (floorMin === null || floor >= floorMin) && (floorMax === null || floor <= floorMax));
  if (criteria['move_in_date'] && criteria['move_in_date'] !== 'מיידית') {
    const availability = Date.parse(String(property.attributes['available_from'] ?? property.attributes['move_in_date'] ?? ''));
    const requested = Date.parse(String(criteria['move_in_date']));
    preference(Number.isFinite(availability) && Number.isFinite(requested) && availability <= requested);
  }
  return { matches:true, exact:earned === possible, score:earned };
}

export function buyerPropertyMatches(criteria: BuyerCriteria, property: BuyerProperty): boolean {
  return buyerPropertyScore(criteria,property).matches;
}

export function rankBuyerProperties(criteria: BuyerCriteria, properties: BuyerProperty[]): BuyerProperty[] {
  return properties.map((property,index) => ({ property,index,match:buyerPropertyScore(criteria,property) }))
    .filter(item => item.match.matches)
    .sort((a,b) => Number(b.match.exact) - Number(a.match.exact) || b.match.score - a.match.score || a.index - b.index)
    .map(item => item.property);
}

export function normalizeBuyerProperty(row: Record<string, unknown>, source: string): BuyerProperty {
  const rawFeatures = row['features'];
  const features = Array.isArray(rawFeatures) ? Object.assign({},...rawFeatures.filter(v => v && typeof v === 'object')) as Record<string,unknown> : rawFeatures && typeof rawFeatures === 'object' ? rawFeatures as Record<string,unknown> : {};
  const attributes = normalizePropertyAttributes({ ...features,...(row['attributes'] && typeof row['attributes'] === 'object' && !Array.isArray(row['attributes']) ? row['attributes'] as Record<string,unknown> : {}) });
  for (const key of ['floor','parking','elevator','available_from']) if (row[key] !== null && row[key] !== undefined) attributes[key] = row[key];
  const raw = row['raw'] && typeof row['raw'] === 'object' && !Array.isArray(row['raw']) ? row['raw'] as Record<string,unknown> : {};
  if (attributes['available_from'] == null && raw['available_from'] != null) attributes['available_from'] = raw['available_from'];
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

export type StrictMatch = { matches: boolean; reasons: string[] };
const fmt = (n: number) => `₪${n.toLocaleString('he-IL')}`;
/**
 * Exact-only matching for client/property buttons: core facts must be present on both sides.
 * A requested type or area that the property does not state is a non-match, never a guess.
 */
export function strictPropertyMatch(criteria: BuyerCriteria, property: BuyerProperty): StrictMatch {
  const base = buyerPropertyScore(criteria, property);
  if (!base.matches) return { matches:false, reasons:[] };
  const reasons: string[] = [];
  const cities = list(criteria['cities']).length ? list(criteria['cities']) : list(criteria['city']);
  if (cities.length) reasons.push(`עיר: ${property.city}`);
  if (criteria['deal_type']) reasons.push(property.deal_type === 'rent' ? 'עסקה: שכירות' : 'עסקה: מכירה');
  const type = text(criteria['property_type']);
  if (type) {
    if (!text(property.property_type)) return { matches:false, reasons:[] };
    reasons.push(`סוג נכס: ${property.property_type}`);
  }
  const rawHoods = criteria['neighborhoods'] ?? criteria['neighborhood'];
  const hoods = splitAreas(Array.isArray(rawHoods) ? rawHoods : rawHoods ? [rawHoods] : []);
  if (hoods.length) {
    const place = text([property.neighborhood, property.address].join(' '));
    if (!hoods.some(h => place.includes(h))) return { matches:false, reasons:[] };
    reasons.push(`שכונה: ${property.neighborhood || property.address}`);
  }
  const range = parseBuyerBudget(criteria['budget_range']);
  const min = number(criteria['budget_min']) ?? range?.budget_min ?? null;
  const max = number(criteria['budget_max']) ?? range?.budget_max ?? null;
  if ((min !== null || max !== null) && property.price !== null) reasons.push(`מחיר ${fmt(property.price)} בתוך התקציב${max !== null ? ` (עד ${fmt(max)})` : ''}`);
  const roomsMin = number(criteria['rooms_min']) ?? number(criteria['rooms']);
  if (roomsMin !== null && property.rooms !== null) reasons.push(`${property.rooms} חדרים`);
  return { matches:true, reasons };
}

/** Critical facts a client card must state before any exact search runs. */
export function missingCriticalCriteria(criteria: BuyerCriteria): string[] {
  const missing: string[] = [];
  const hasArea = list(criteria['cities']).length > 0 || list(criteria['city']).length > 0;
  if (!hasArea) missing.push('עיר או אזור');
  const range = parseBuyerBudget(criteria['budget_range']);
  if (number(criteria['budget_max']) === null && number(criteria['budget_min']) === null && range?.budget_min == null && range?.budget_max == null) missing.push('תקציב');
  if (!criteria['deal_type']) missing.push('סוג עסקה');
  return missing;
}
