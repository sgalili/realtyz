/** Shared, lossless CRM field mapping. Never accepts identity/tenant mutations. */
const present = (v: unknown) => v !== null && v !== undefined && v !== '';
const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const aliases: Record<string, string> = {
  max_price: 'budget_max', min_price: 'budget_min', budget: 'budget_max',
  min_rooms: 'rooms_min', max_rooms: 'rooms_max', size: 'sqm', size_sqm: 'sqm',
  min_sqm: 'sqm_min', max_sqm: 'sqm_max', area: 'preferred_area',
};
const preferenceKeys = new Set(['lead_kind','property_type','rooms','rooms_min','rooms_max','sqm','sqm_min','sqm_max','budget_min','budget_max','monthly_rent_max','budget_range','financing','move_in_date','source','lead_source','preferred_area','cities','neighborhoods','requirements','parking','elevator','balcony','mamad','storage','accessibility','floor','floor_min','floor_max','pets','furnished','entry_date','raw_details']);
const columns = new Set(['full_name','city','neighborhood','address','email','deal_type','lead_stage','interest_tag','status','agency_name','operating_area','birth_date','lease_end_date']);
const reserved = new Set(['kind','lead_id','phone','phone_number','preferences','notes','extra_details','gender','ai_autopilot','workspace_owner_id','assigned_to','id','user_id']);
const labels: Record<string,string> = { property_type:'סוג נכס',rooms:'חדרים',sqm:'שטח',requirements:'דרישות',parking:'חניה',elevator:'מעלית',balcony:'מרפסת',mamad:'ממ״ד',storage:'מחסן',accessibility:'נגישות',raw_details:'פרטים שנמסרו',budget_max:'תקציב מרבי',preferred_area:'אזור מבוקש' };
function lines(value: unknown, label = ''): string[] {
  if (!present(value)) return [];
  if (Array.isArray(value)) return value.flatMap(v => lines(v, label));
  if (typeof value === 'object') return Object.entries(record(value)).flatMap(([k,v]) => lines(v, labels[k] ?? k));
  return [`${label ? `${label}: ` : ''}${value === true ? 'כן' : value === false ? 'לא' : String(value)}`];
}
const kinds: Record<string,string> = { 'קונה':'buyer','רוכש':'buyer','שוכר':'renter','מוכר':'seller','משכיר':'landlord','מתווך':'broker','שותף':'affiliate' };
const types: Record<string,string> = { 'דירה':'apartment','בית פרטי':'house','וילה':'house','פנטהאוז':'penthouse','דופלקס':'duplex','מגרש':'land','משרד':'office' };
export function mapClientCardFields(action: Record<string, unknown>, existing: Record<string, unknown> = {}) {
  const patch: Record<string, unknown> = {};
  const preferences = { ...record(existing['preferences']) };
  const supplied = record(action['preferences']);
  for (const [key,value] of Object.entries(supplied)) if (present(value)) preferences[aliases[key] ?? key] = value;
  const overflow: string[] = [...lines(action['notes']), ...lines(action['extra_details'])];
  for (const [key,value] of Object.entries(action)) {
    if (!present(value)) continue;
    const canonical = aliases[key] ?? key;
    if (columns.has(key)) patch[key] = typeof value === 'string' ? value.trim() : value;
    else if (preferenceKeys.has(canonical)) preferences[canonical] = value;
    else if (!reserved.has(key)) {
      preferences['extra_fields'] = { ...record(preferences['extra_fields']), [key]: value };
      overflow.push(...lines(value, labels[key] ?? key.replaceAll('_',' ')));
    }
  }
  const kind = String(preferences['lead_kind'] ?? '');
  if (kind) preferences['lead_kind'] = kinds[kind] ?? kind;
  const type = String(preferences['property_type'] ?? '');
  if (type) preferences['property_type'] = types[type] ?? type;
  const leadKind = preferences['lead_kind'];
  if (leadKind === 'buyer' || leadKind === 'renter' || leadKind === 'seller' || leadKind === 'landlord') {
    patch['deal_type'] = leadKind === 'renter' || leadKind === 'landlord' ? 'rent' : 'sale';
    preferences['deal_side'] = leadKind === 'seller' || leadKind === 'landlord' ? 'owner' : 'seeker';
  }
  if (patch['deal_type']) preferences['listing_type'] = patch['deal_type'];
  if (patch['deal_type'] === 'rent' && present(preferences['budget_max']) && !present(preferences['monthly_rent_max'])) preferences['monthly_rent_max'] = preferences['budget_max'];
  if (action['source']) preferences['lead_source'] = action['source'];
  if (typeof action['ai_autopilot'] === 'boolean') patch['ai_autopilot'] = action['ai_autopilot'];
  // Saved gender always wins; an omitted gender never erases it.
  if (!existing['gender'] && ['male','female'].includes(String(action['gender']))) patch['gender'] = action['gender'];
  if (Object.keys(preferences).length) patch['preferences'] = preferences;
  const notes = [...new Set([...lines(existing['notes']), ...overflow])].join('\n');
  if (notes) { patch['notes'] = notes; preferences['notes'] = notes; patch['preferences'] = preferences; }
  return patch;
}