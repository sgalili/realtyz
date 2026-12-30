import { parseBuyerBudget } from './buyerBudget';

const text = (value: unknown) => String(value ?? '').trim();
const number = (value: unknown) => {
  const parsed = Number(typeof value === 'string' ? value.replace(/[,₪\s]/g, '') : value);
  return value !== null && value !== '' && Number.isFinite(parsed) ? parsed : null;
};
const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} ₪`;

/** A short Hebrew prompt for Yad2's native free-text AI search, without contact details or CRM notes. */
export function buildYad2AiQuery(criteria: Record<string, unknown>, originalText = ''): string {
  if (!Object.keys(criteria).length && originalText.trim()) return originalText.trim().slice(0, 1200);
  const parts: string[] = [];
  const city = text(criteria['city'] ?? (Array.isArray(criteria['cities']) ? criteria['cities'][0] : ''));
  const area = text(criteria['neighborhood'] ?? criteria['preferred_area']);
  const street = text(criteria['address'] ?? criteria['street']);
  const deal = criteria['deal_type'] === 'rent' || criteria['listing_type'] === 'rent' ? 'להשכרה' : 'למכירה';
  parts.push([text(criteria['property_type']) || 'דירה', deal, city, area, street].filter(Boolean).join(' '));

  const range = parseBuyerBudget(criteria['budget_range']);
  const minPrice = number(criteria['budget_min']) ?? range?.budget_min ?? null;
  const maxPrice = number(criteria['budget_max']) ?? range?.budget_max ?? null;
  if (minPrice !== null && maxPrice !== null) parts.push(`תקציב ${money(minPrice)} עד ${money(maxPrice)}`);
  else if (maxPrice !== null) parts.push(`תקציב עד ${money(maxPrice)}`);
  else if (minPrice !== null) parts.push(`תקציב החל מ${money(minPrice)}`);

  const rooms = number(criteria['rooms_min']) ?? number(criteria['rooms']);
  const roomsMax = number(criteria['rooms_max']);
  if (rooms !== null) parts.push(roomsMax !== null && roomsMax !== rooms ? `${rooms} עד ${roomsMax} חדרים` : `לפחות ${rooms} חדרים`);
  const sqm = number(criteria['sqm_min']) ?? number(criteria['sqm']);
  if (sqm !== null) parts.push(`לפחות ${sqm} מ״ר`);
  const floor = number(criteria['floor_min']) ?? number(criteria['floor']);
  const floorMax = number(criteria['floor_max']);
  if (floor !== null) parts.push(floorMax !== null && floorMax !== floor ? `קומות ${floor} עד ${floorMax}` : `קומה ${floor} ומעלה`);

  const amenities: Record<string, string> = {
    parking: 'חניה', elevator: 'מעלית', balcony: 'מרפסת', mamad: 'ממ״ד', storage: 'מחסן',
    bicycle_storage: 'אחסון אופניים', accessibility: 'נגישות', pets: 'חיות מחמד', furnished: 'ריהוט',
  };
  for (const [key, label] of Object.entries(amenities)) {
    if (criteria[key] === true) parts.push(label);
    if (criteria[key] === false) parts.push(`ללא ${label}`);
  }
  if (text(criteria['view_type'])) parts.push(`נוף ${text(criteria['view_type'])}`);
  if (text(criteria['move_in_date'])) parts.push(`כניסה ${text(criteria['move_in_date'])}`);
  // Why the client turned down properties sent before, so the next search avoids the same misses.
  if (text(criteria['client_feedback'])) parts.push(`הלקוח פסל בעבר: ${text(criteria['client_feedback']).slice(0, 300)}`);
  const proximity = Array.isArray(criteria['proximity']) ? criteria['proximity'].map(text).filter(Boolean) : [];
  if (proximity.length) parts.push(`קרוב ל${proximity.join(', ')}`);
  const requirements = Array.isArray(criteria['requirements']) ? criteria['requirements'].map(text).filter(Boolean) : [text(criteria['requirements'])].filter(Boolean);
  parts.push(...requirements);
  if (!parts.length && originalText.trim()) parts.push(originalText.trim());
  return [...new Set(parts.filter(Boolean))].join(', ').slice(0, 1200);
}
