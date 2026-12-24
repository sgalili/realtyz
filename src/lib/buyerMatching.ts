import { normalizePropertyAttributes } from './propertyAttributes';
import { parseBuyerBudget } from './buyerBudget';
import { normalizeBuyerCriteria } from './buyerCriteriaText';
export type BuyerCriteria = Record<string, unknown>;
export type BuyerProperty = {
  id: string; source: string; title: string; address: string; city: string;
  neighborhood: string; price: number | null; rooms: number | null; sqm: number | null;
  property_type: string; deal_type: string; photos: string[]; url: string | null;
  attributes: Record<string, unknown>; description: string; last_seen_at: string | null;
  match_reasons?: string[];
  match_mismatches?: string[];
  match_exact?: boolean;
};
const number = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(/[,₪\s]/g, '') : v); return Number.isFinite(n) ? n : null;
};
const text = (v: unknown) => String(v ?? '').trim().replace(/[״׳"'.,]/g, '').replace(/\s+/g, ' ').toLowerCase();
const list = (v: unknown) => Array.isArray(v) ? v.map(text).filter(Boolean) : text(v) ? [text(v)] : [];
/** Area alternatives are split before punctuation normalization so commas remain separators. */
export const splitAreas = (values: unknown[]) => values.flatMap(v => String(v ?? '').split(/\s*(?:\/|,|;|\|| או )\s*/)).map(text).filter(Boolean);
/** Neighborhood names as brokers and Yad2 write them: without the city, "שכונת", "העיר" or dashes ("מרכז העיר" = "מרכז"). */
const hoodKey = (value: unknown, cities: string[]) => {
  let v = ` ${text(value).replace(/[-–]/g, ' ')} `;
  for (const city of cities) v = v.split(` ${city} `).join(' ');
  return v.replace(/\s(?:שכונת|שכ|העיר|רובע)\s/g, ' ').replace(/\s+/g, ' ').trim();
};
export function neighborhoodMatches(wanted: string[], property: Pick<BuyerProperty, 'neighborhood' | 'address' | 'city'>, cities: string[] = []) {
  const known = [...cities, text(property.city)].filter(Boolean);
  const actual = hoodKey(property.neighborhood, known);
  const place = text([property.neighborhood, property.address].join(' '));
  return wanted.some(raw => {
    const hood = hoodKey(raw, known);
    if (!hood) return true;
    return actual ? actual === hood || actual.includes(hood) || hood.includes(actual) : place.includes(hood);
  });
}
const types: Record<string,string> = { 'דירה':'apartment','בית פרטי':'house','וילה':'house','פנטהאוז':'penthouse','דופלקס':'duplex','מגרש':'land','משרד':'office','דירת גן':'garden_apartment','מיני פנטהאוז':'mini_penthouse','סטודיו':'studio','חנות':'shop','מחסן':'warehouse' };
const fmt = (n: number) => `₪${n.toLocaleString('he-IL')}`;
const rangeText = (min: number | null, max: number | null) => min !== null && max !== null ? `${min}–${max}` : min !== null ? `מינימום ${min}` : `מקסימום ${max}`;
const amenityLabels: Record<string, string> = { parking:'חניה',elevator:'מעלית',balcony:'מרפסת',mamad:'ממ״ד',storage:'מחסן',bicycle_storage:'אחסון אופניים',accessibility:'נגישות',pets:'חיות מחמד',furnished:'ריהוט' };

/** Land, plots and purchase rights: never a home, so they show only when the client asked for land. */
const LAND_TYPE = /מגרש|קרקע|חלקה|נחלה|משק חקלאי|זכות לנכס|זכויות|קב רכישה|קבוצת רכישה|\bland\b|\bplot\b|\blot\b/;
export const isLandListing = (property: Pick<BuyerProperty, 'property_type' | 'title'>) =>
  LAND_TYPE.test(text(property.property_type)) || /קב רכישה|קבוצת רכישה|זכות לנכס/.test(text(property.title));
const wantsLand = (criteria: BuyerCriteria) =>
  /מגרש|קרקע|שטחים|חלקה|נחלה|זכות לנכס|קבוצת רכישה|land|plot/.test(text([criteria['property_type'], criteria['requirements'], criteria['notes'], criteria['keywords']].flat().join(' ')));
/** A safe room is a safe room: a shelter down the street or in the building does not count. */
const hasSafeRoomText = (property: BuyerProperty) => {
  const t = text(property.description);
  return /ממד|מרחב מוגן/.test(t) && !/(אין|ללא|בלי) (ממד|מרחב מוגן)/.test(t);
};

// An ad that says it has no safe room, or names only a shelter (that is what it has instead), is a no.
const hasNoSafeRoomText = (property: BuyerProperty) => /(אין|ללא|בלי) (ממד|מרחב מוגן)|מקלט/.test(text(property.description));

export type BuyerMatchScore = { matches: boolean; eligible: boolean; exact: boolean; score: number; mismatches: string[] };
/**
 * `matches` preserves the original strict core-fact predicate. `eligible` only
 * requires the same explicitly requested city and deal type, allowing the
 * client-card search to present ranked similar properties with every gap shown.
 */
export function buyerPropertyScore(rawCriteria: BuyerCriteria, rawProperty: BuyerProperty): BuyerMatchScore {
  const criteria = normalizeBuyerCriteria(rawCriteria);
  // A zero price is a missing price, never a bargain inside the budget.
  const property = rawProperty.price === 0 ? { ...rawProperty, price: null } : rawProperty;
  const mismatches: string[] = [];
  let matches = true;
  let eligible = true;
  let possible = 0, earned = 0;
  const preference = (satisfied: boolean, weight = 1) => { possible += weight; if (satisfied) earned += weight; };
  const reject = (reason: string, hard = false) => { matches = false; if (hard) eligible = false; mismatches.push(reason); };

  const cities = list(criteria['cities']).length ? list(criteria['cities']) : list(criteria['city']);
  if (cities.length && (!text(property.city) || !cities.some(city => text(property.city) === city))) {
    reject(text(property.city) ? `עיר: ${property.city} במקום ${cities.join(' / ')}` : 'עיר הנכס לא צוינה', true);
  }
  if (criteria['deal_type'] && property.deal_type !== criteria['deal_type']) {
    reject('סוג העסקה אינו תואם', true);
  }
  if (!eligible) return { matches:false, eligible:false, exact:false, score:0, mismatches };

  if (isLandListing(property) && !wantsLand(criteria)) reject(`סוג נכס: ${property.property_type || 'קרקע'}, הלקוח לא חיפש קרקע`, true);
  const type = text(criteria['property_type']);
  const actualType = types[text(property.property_type)] ?? text(property.property_type);
  if (type && actualType && actualType !== (types[type] ?? type)) reject(`סוג נכס: ${property.property_type} במקום ${String(criteria['property_type'])}`);
  else if (type && !actualType) mismatches.push('סוג הנכס לא צוין');

  const budgetRange = parseBuyerBudget(criteria['budget_range']);
  const minPrice = number(criteria['budget_min']) ?? budgetRange?.budget_min ?? null;
  const maxPrice = number(criteria['budget_max']) ?? budgetRange?.budget_max ?? null;
  if (minPrice !== null || maxPrice !== null) {
    // Like Yad2's own price filter: a listing without a price is not in the results.
    if (property.price === null) reject('מחיר הנכס לא צוין', true);
    else if (maxPrice !== null && property.price > maxPrice) reject(`חריגת מחיר: ${fmt(property.price)} מעל התקציב ${fmt(maxPrice)}`, true);
    else if (minPrice !== null && property.price < minPrice) reject(`מחיר ${fmt(property.price)} מתחת לטווח המבוקש ${fmt(minPrice)}`, true);
  }
  const numericRanges: { value:number | null; min:number | null; max:number | null; label:string; unit?:string }[] = [
    { value:property.rooms,min:number(criteria['rooms_min']) ?? number(criteria['rooms']),max:number(criteria['rooms_max']),label:'חדרים' },
    { value:property.sqm,min:number(criteria['sqm_min']) ?? number(criteria['sqm']),max:number(criteria['sqm_max']),label:'שטח',unit:' מ״ר' },
  ];
  for (const { value,min,max,label,unit = '' } of numericRanges) {
    if (min === null && max === null) continue;
    if (value === null) reject(`${label} לא צוינו בנכס`, true);
    // Rooms and size outside the requested range are a different property, not a partial match.
    else if ((min !== null && value < min) || (max !== null && value > max)) reject(`${label}: ${value}${unit} במקום ${rangeText(min,max)}${unit}`, true);
  }

  if (type) preference(actualType === (types[type] ?? type), 2);
  const rawNeighborhoods = criteria['neighborhoods'] ?? criteria['neighborhood'];
  const neighborhoods = splitAreas(Array.isArray(rawNeighborhoods) ? rawNeighborhoods : rawNeighborhoods ? [rawNeighborhoods] : []);
  const place = text([property.neighborhood,property.address].join(' '));
  if (neighborhoods.length) {
    const areaMatch = neighborhoodMatches(neighborhoods, property, cities);
    if (!areaMatch) {
      const reason = text(property.neighborhood) ? `שכונה: ${property.neighborhood} במקום ${neighborhoods.join(' / ')}` : 'השכונה לא צוינה בנכס';
      // A different known neighborhood is a different search on Yad2, so it never shows as a partial match.
      reject(reason, !!text(property.neighborhood));
      // Missing neighborhood metadata used to remain strict-eligible. Keep that
      // compatibility while still surfacing the unknown fact in the result.
      if (!text(property.neighborhood)) matches = true;
    }
    preference(areaMatch, 4);
  }
  if (criteria['address']) {
    const satisfied = text(property.address).includes(text(criteria['address']));
    preference(satisfied, 3);
    if (!satisfied) mismatches.push(`הכתובת אינה תואמת את ${String(criteria['address'])}`);
  }

  for (const key of Object.keys(amenityLabels)) {
    if (typeof criteria[key] !== 'boolean') continue;
    const observed = property.attributes[key];
    const requested = criteria[key] as boolean;
    const label = amenityLabels[key]!;
    if (key === 'mamad' && requested && observed !== true) {
      // Asked for a safe room: a listing that says it has none is not shown; one that does not say (most Yad2 ads)
      // is shown last, flagged for the broker to check (Shay, 2026-12-24). A shelter alone is not a safe room.
      if (!hasSafeRoomText(property)) {
        if (observed === false || hasNoSafeRoomText(property)) { reject(`אין ${label}`, true); preference(false); continue; }
        mismatches.push(`${label} לא צוין, כדאי לברר`); preference(false, 3); continue;
      }
    } else if (typeof observed === 'boolean' && observed !== requested) {
      reject(requested ? `אין ${label}` : `יש ${label} בניגוד לדרישה`, true);
    } else if (typeof observed !== 'boolean') {
      mismatches.push(requested ? `${label} לא צוינה בנכס` : `לא צוין אם יש ${label}`);
    }
    preference(observed === requested);
  }
  const proximity = list(criteria['proximity']);
  const surroundings = text([property.description,JSON.stringify(property.attributes['proximity'] ?? '')].join(' '));
  for (const requirement of proximity) {
    const satisfied = surroundings.includes(requirement);
    preference(satisfied);
    if (!satisfied) mismatches.push(`לא נמצא אזכור לקרבה אל ${requirement}`);
  }
  const view = text(criteria['view_type']);
  if (view) {
    const satisfied = text([property.attributes['view_type'],property.description].join(' ')).includes(view);
    preference(satisfied);
    if (!satisfied) mismatches.push(`נוף מסוג ${view} לא צוין בנכס`);
  }
  const balconyTypes = list(criteria['balcony_types']);
  for (const balconyType of balconyTypes) {
    const satisfied = text([property.attributes['balcony_types'],property.description].join(' ')).includes(balconyType);
    preference(satisfied);
    if (!satisfied) mismatches.push(`מרפסת מסוג ${balconyType} לא צוינה`);
  }
  const haystack = text([property.description,property.address,JSON.stringify(property.attributes)].join(' '));
  for (const requirement of list(criteria['requirements'])) {
    const satisfied = haystack.includes(requirement);
    preference(satisfied);
    if (satisfied) continue;
    const negative = requirement.match(/^(?:לא|ללא)\s+(.+)$/);
    if (negative?.[1] && (haystack.includes(negative[1]) || /תמ.?א/.test(negative[1]) && /תמ.?א/.test(haystack))) {
      mismatches.push(/תמ.?א/.test(negative[1]) ? 'הנכס כולל תמ״א בניגוד לדרישה' : `הנכס כולל ${negative[1]} בניגוד לדרישה`);
    } else if (/תמ.?א/.test(requirement)) {
      mismatches.push('דרישת תמ״א לא אושרה בנתוני הנכס');
    } else {
      mismatches.push(`לא נמצא אזכור לדרישה: ${requirement}`);
    }
  }
  if (criteria['preferred_area']) {
    const satisfied = text([property.city,property.neighborhood,property.address].join(' ')).includes(text(criteria['preferred_area']));
    preference(satisfied, 2);
    if (!satisfied) mismatches.push(`האזור אינו תואם את ${String(criteria['preferred_area'])}`);
  }

  const floor = number(property.attributes['floor']);
  const floorMin = number(criteria['floor_min']) ?? number(criteria['floor']);
  const floorMax = number(criteria['floor_max']);
  if (floorMin !== null || floorMax !== null) {
    const satisfied = floor !== null && (floorMin === null || floor >= floorMin) && (floorMax === null || floor <= floorMax);
    preference(satisfied);
    if (!satisfied) mismatches.push(floor === null ? 'קומת הנכס לא צוינה' : `קומה ${floor} במקום ${rangeText(floorMin,floorMax)}`);
  }
  if (criteria['move_in_date'] && criteria['move_in_date'] !== 'מיידית') {
    const availability = Date.parse(String(property.attributes['available_from'] ?? property.attributes['move_in_date'] ?? ''));
    const requested = Date.parse(String(criteria['move_in_date']));
    const satisfied = Number.isFinite(availability) && Number.isFinite(requested) && availability <= requested;
    preference(satisfied);
    if (!satisfied) mismatches.push(Number.isFinite(availability) ? `תאריך הכניסה ${String(property.attributes['available_from'] ?? property.attributes['move_in_date'])} מאוחר מהמבוקש` : 'תאריך הכניסה לא צוין');
  }
  return { matches, eligible, exact:eligible && mismatches.length === 0 && earned === possible, score:earned, mismatches:[...new Set(mismatches)] };
}

export function buyerPropertyMatches(criteria: BuyerCriteria, property: BuyerProperty): boolean {
  return buyerPropertyScore(criteria,property).matches;
}

export function rankBuyerProperties(rawCriteria: BuyerCriteria, properties: BuyerProperty[]): BuyerProperty[] {
  const criteria = normalizeBuyerCriteria(rawCriteria);
  return properties.map((property,index) => ({ property,index,match:buyerPropertyScore(criteria,property) }))
    .filter(item => item.match.eligible)
    .sort((a,b) => Number(b.match.exact) - Number(a.match.exact) || a.match.mismatches.length - b.match.mismatches.length || b.match.score - a.match.score || a.index - b.index)
    .map(item => {
      const exact = strictPropertyMatch(criteria,item.property);
      return { ...item.property, match_reasons:exact.reasons.length ? exact.reasons : matchedPropertyReasons(criteria,item.property), match_mismatches:item.match.mismatches, match_exact:item.match.exact };
    });
}

function matchedPropertyReasons(criteria: BuyerCriteria, property: BuyerProperty): string[] {
  const reasons: string[] = [];
  if (property.city) reasons.push(`עיר: ${property.city}`);
  if (criteria['deal_type']) reasons.push(property.deal_type === 'rent' ? 'עסקה: שכירות' : 'עסקה: מכירה');
  if (property.rooms !== null) reasons.push(`${property.rooms} חדרים`);
  return reasons;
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
/** Exact-only matching for client/property buttons: core facts must be present on both sides. */
export function strictPropertyMatch(rawCriteria: BuyerCriteria, property: BuyerProperty): StrictMatch {
  const criteria = normalizeBuyerCriteria(rawCriteria);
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
    if (!neighborhoodMatches(hoods, property, list(criteria['cities']).length ? list(criteria['cities']) : list(criteria['city']))) return { matches:false, reasons:[] };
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

/** Critical facts a client card must state before any search runs. */
export function missingCriticalCriteria(rawCriteria: BuyerCriteria): string[] {
  const criteria = normalizeBuyerCriteria(rawCriteria);
  const missing: string[] = [];
  const hasArea = list(criteria['cities']).length > 0 || list(criteria['city']).length > 0;
  if (!hasArea) missing.push('עיר או אזור');
  const range = parseBuyerBudget(criteria['budget_range']);
  if (number(criteria['budget_max']) === null && number(criteria['budget_min']) === null && range?.budget_min == null && range?.budget_max == null) missing.push('תקציב');
  if (!criteria['deal_type']) missing.push('סוג עסקה');
  return missing;
}
