import { PROPERTY_TYPE_OPTIONS } from './propertyFormOptions';
import { leadWhatsAppNumber } from '../../supabase/functions/_shared/leadWhatsApp';

export const PROPERTY_PROXIMITY_OPTIONS = ['גן ילדים', 'בית ספר יסודי', 'בית ספר תיכון', 'תחנת רכבת', 'תחנת אוטובוס', 'פארק', 'מרכז קניות', 'בית כנסת', 'ים'];
export const PROPERTY_BOOLEAN_ATTRIBUTES = [
  ['mamad', 'ממ״ד'], ['storage', 'מחסן'], ['bicycle_storage', 'אחסון אופניים'],
  ['pets', 'חיות מחמד'], ['accessibility', 'נגישות'], ['furnished', 'ריהוט'],
] as const;
export const propertyTypeOptions = PROPERTY_TYPE_OPTIONS.map(label => ({
  label, value: ({ 'דירה':'apartment', 'דירת גן':'garden_apartment', 'בית פרטי':'house', 'פנטהאוז':'penthouse', 'דופלקס':'duplex', 'מיני פנטהאוז':'mini_penthouse', 'סטודיו':'studio', 'מגרש':'land', 'משרד':'office', 'חנות':'shop', 'מחסן':'warehouse' } as Record<string,string>)[label] ?? label,
}));
export function formattedNumber(value: unknown): string {
  if (value == null || value === '') return '';
  return String(value).replace(/\d[\d,]*(?:\.\d+)?/g, token => {
    const [integer, fraction] = token.replace(/,/g,'').split('.');
    return (integer ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === undefined ? '' : `.${fraction}`);
  });
}
export function effectiveWhatsApp(lead: { phone_number?: string | null; preferences?: Record<string, unknown> | null }): string {
  return leadWhatsAppNumber(lead);
}
/** Canonical keys are used by both listing features and client preferences. */
export function normalizePropertyAttributes(value: Record<string,unknown>): Record<string,unknown> {
  const extras = value['extras'];
  const result = { ...(extras && typeof extras === 'object' && !Array.isArray(extras) ? extras as Record<string,unknown> : {}), ...value };
  const aliases: Record<string,string[]> = { mamad:['includeSecurityRoom','safe_room','safeRoom','mamad','shelter','ממ״ד','ממ"ד'], accessibility:['accessible','handicapped'], balcony_types:['balconyTypes'], view_type:['viewType'], parking_count:['parkingCount','parkingSpacesCount'], elevator_count:['elevatorCount'], pets:['pets_allowed'], available_from:['entry_date','entryDate','entranceDate'], storage:['מחסן','warehouse'] };
  for (const [key,keys] of Object.entries(aliases)) {
    for (const alias of keys) if (result[key] == null && result[alias] != null) result[key] = result[alias];
  }
  for (const key of ['parking','elevator','balcony','mamad','storage','bicycle_storage','pets','accessibility','furnished']) {
    const raw = result[key];
    if (raw === 'true' || raw === 'כן' || raw === 1) result[key] = true;
    if (raw === 'false' || raw === 'לא' || raw === 0) result[key] = false;
  }
  const tags = [...(Array.isArray(result['tags']) ? result['tags'] : []),...(Array.isArray(result['in_property']) ? result['in_property'] : [])];
  const tagKeys: Record<string,string[]> = {mamad:['ממ״ד','ממ"ד','mamad','safe_room'],parking:['חניה','parking'],elevator:['מעלית','elevator'],balcony:['מרפסת','balcony'],storage:['מחסן','storage'],pets:['חיות מחמד','pets']};
  for (const [key,labels] of Object.entries(tagKeys)) if (result[key] == null && tags.some(tag => labels.includes(String(tag)))) result[key] = true;
  for (const key of ['parking','elevator']) {
    const count = result[`${key}_count`];
    if (count != null && count !== '' && Number.isFinite(Number(count))) result[key] = Number(count) > 0;
    if (result[`${key}_count`] == null && typeof result[key] === 'boolean') result[`${key}_count`] = result[key] ? '1' : '0';
  }
  if (result['balcony'] == null && result['balconiesCount'] != null) result['balcony'] = Number(result['balconiesCount']) > 0;
  return result;
}