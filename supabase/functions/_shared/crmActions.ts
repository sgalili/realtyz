import { cityFromText } from "./israelCities.ts";
/**
 * Deterministic CRM write layer for the internal (dashboard) agent.
 *
 * The model NEVER writes SQL for mutations. Instead it emits a structured
 * action envelope:
 *
 *   {"type":"actions","content":"<Hebrew confirmation>","actions":[{...}]}
 *
 * Every action below is executed server-side with the service role and scoped
 * to the requesting workspace owner, so quick actions created by the AI show up
 * instantly on "משימות היום" exactly like the ones the human creates by hand.
 */

import { mapClientCardFields } from './clientCardFields.ts';
export type CrmAction = Record<string, any>;

/** Enough for a full intake turn (a meeting, a WhatsApp chat or a table), still bounded. */
export const MAX_ACTIONS_PER_TURN = 40;
const LEAD_LINKED_KINDS = new Set(["create_note", "log_call", "create_reminder", "create_task"]);

export const CRM_ACTIONS_CONTRACT = `
[CRM WRITE ACTIONS - MANDATORY PROTOCOL]
You have FULL write access to the CRM (contacts + properties) and to JSON imports.
NEVER say that the CRM, an import, or a data operation is "not supported", "broken",
"unavailable", or that you "cannot change the system". Those statements are false and
forbidden. If the owner asks you to add / update / delete / merge contacts or properties,
or hands you a JSON file, you EXECUTE it through the action envelope and report the result.
The ONLY legitimate reason to not execute is a missing mandatory field (e.g. a phone number
for a brand-new contact) — in that case ask precisely for that one field.
You must never emit INSERT/UPDATE/DELETE SQL. Use this envelope instead:
{"type":"actions","content":"<אישור קצר בעברית של מה שבוצע>","actions":[ ... ]}

Supported actions (use exact "kind" values):
- {"kind":"create_contact","full_name":"...","phone":"05...","email":"...","city":"...","neighborhood":"...","address":"...","lead_kind":"buyer|seller|renter|landlord|broker","property_type":"apartment|house|penthouse|duplex|land|office","budget_max":2500000,"rooms":4,"sqm":100,"requirements":["..."],"preferences":{},"raw_details":"כל פרטי הבקשה המקורית","notes":"..."}
  Map EVERY supplied client detail, including budget, area, rooms, size, amenities, financing, dates, source and notes. Unknown details go to extra_details; preserve the original dictated details in raw_details. Buyer means lead_kind=buyer, renter means renter; never confuse property_type with listing_type.
- {"kind":"update_contact","lead_id":"<uuid>","phone":"05...","full_name":"...","email":"...","city":"...","deal_type":"...","lead_stage":"...","interest_tag":"...","status":"...","ai_autopilot":true}
  (identify the contact by lead_id when you know it, otherwise by phone; if neither exists, use create_contact)
- {"kind":"delete_contact","lead_id":"<uuid>"} or {"kind":"delete_contact","phone":"05..."}
- {"kind":"merge_contacts","primary_lead_id":"<uuid>","duplicate_lead_id":"<uuid>"}
  (keeps the primary card, fills its empty fields from the duplicate, moves the history, deletes the duplicate)
- {"kind":"create_property","property_title":"...","address":"...","city":"...","neighborhood":"...","rooms":3.5,"sqm":90,"floor":2,"asking_price":3500000,"deal_type":"sale|rent","available_from":"YYYY-MM-DD","description":"...","office_notes":"...","extra_details":["מצב הדירה: משופצת","מרחב מוגן: ממ\"ק בקומה","כניסה: מיידית","מיקום: סמוך לסוקולוב"],"owner_name":"...","owner_phone":"05..."}
  (extra_details = כל פרט שאין לו שדה מובנה; הוא נשמר אוטומטית בהערות הנכס. owner_name/owner_phone יוצרים או מאתרים כרטיס איש קשר ומקשרים אותו לנכס. לעולם אין לעצור יצירת נכס בגלל פרט חסר שכבר קיים בטקסט)
- {"kind":"update_property","listing_id":"<uuid>","address":"...","asking_price":123,"status":"live|pending|discarded", ...}
  (identify by listing_id, else by address+city; matching ignores punctuation and spelling variants)
- {"kind":"delete_property","listing_id":"<uuid>"}
- {"kind":"import_json","payload":{ "contacts":[...], "properties":[...] },"dry_run":false}
  (use this for any JSON the owner pasted into the chat; a JSON FILE the owner attached is imported automatically before you answer, and its report is given to you)
- {"kind":"create_note","content":"...","lead_id":"<uuid|null>","listing_id":"<uuid|null>"}
  (create_note, log_call, create_reminder and create_task may name the client with "phone" or "full_name" instead of lead_id; the server links the card)
- {"kind":"log_call","content":"סיכום השיחה...","lead_id":"<uuid|null>","channel":"phone|whatsapp"}
- {"kind":"create_reminder","title":"...","content":"...","due_at":"<ISO 8601>","priority":"high|medium|low","lead_id":"<uuid|null>","listing_id":"<uuid|null>"}
- {"kind":"create_task","title":"...","content":"...","due_at":"<ISO 8601>","priority":"high|medium|low","action_type":"follow_up|call|property_search|status_check","lead_id":"<uuid|null>","listing_id":"<uuid|null>"}
- {"kind":"schedule_tour","lead_id":"<uuid|null>","full_name":"...","phone":"...","addresses":"רבי עקיבא 26; ההסתדרות 77","city":"...","starts_at":"<ISO 8601>","duration_minutes":45,"notes":"..."}
  (ALWAYS use schedule_tour, never update_contact/create_task, when the broker asks to coordinate or book a property tour. It creates the tour, reminders, calendar event and client timeline entry.)
- {"kind":"complete_task","task_id":"<uuid>"}
- {"kind":"delete_task","task_id":"<uuid>"}

Rules:
- Duplicates are MERGED, never rejected: same phone (after normalization) = same person; same address written differently ("ש״י עגנון 72" vs "שי עגנון 72") = same property.
- Israeli phones: keep digits only, normalize to 05XXXXXXXX / 9725XXXXXXXX. A new contact REQUIRES a phone number; if the owner did not give one, ask for it instead of emitting create_contact.
- due_at must be a real absolute ISO timestamp (resolve "מחר בעשר" against the current time), between 09:00 and 21:00 Israel time.
- Only include fields you actually know. Never invent a phone, email or price. Never send null to overwrite an existing value.
- Deletion is allowed only when the owner explicitly asked for it, and you must name what you deleted in the confirmation.
- AUTONOMY: execute immediately. Do not ask for confirmation, do not describe the JSON, do not say "I am about to". Just do it and report.
- ABSOLUTE BAN ON RAW OUTPUT: never write JSON, code fences, field names, UUIDs, SQL or schema fragments into anything the owner reads. The envelope itself is machine-only; the owner sees ONLY polished conversational Hebrew and a short, warm first person sentence of what she did (e.g. "עדכנתי 3 אנשי קשר ומחקתי אחד.").
- "content" of the envelope is what the owner reads: state plainly and accurately what you did (counts included), in Hebrew, without JSON, UUIDs or markdown.
`.trim();


/** Israeli phone normalization: 9725XXXXXXXX for storage. */
export function normalizeIlPhone(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\D+/g, "");
  if (!digits) return null;
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return `972${digits.slice(1)}`;
  if (digits.length === 9) return `972${digits}`;
  return digits;
}

function isoOrNull(v: unknown): string | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Property attributes that have a real column on `listings`. Anything else the
 * model extracted from the free text is not dropped — it overflows into the
 * Hebrew notes block (`office_notes`).
 */
const LISTING_STRUCTURED_KEYS = new Set([
  "kind", "listing_id", "property_title", "address", "city", "neighborhood",
  "description", "long_description", "short_description", "office_notes",
  "project_name", "house_number", "apartment_number", "source_url", "external_id",
  "rooms", "asking_price", "sqm", "floor", "elevator", "parking",
  "is_published", "is_featured", "deal_type", "status", "features",
  "available_from", "entry_date", "owner_name", "owner_phone", "owner_email",
  "extra_details", "notes",
]);

/** Hebrew labels for the common free-text attributes brokers dictate. */
const NOTE_LABELS: Record<string, string> = {
  property_state: "מצב הדירה",
  apartment_state: "מצב הדירה",
  condition: "מצב הדירה",
  building_condition: "מצב הבניין",
  mamad: "מרחב מוגן",
  safe_room: "מרחב מוגן",
  entry: "כניסה",
  entry_date_text: "כניסה",
  location: "מיקום",
  location_context: "מיקום",
  accessibility: "נגישות",
  orientation: "כיווני אוויר",
  air_directions: "כיווני אוויר",
  balcony: "מרפסת",
  storage: "מחסן",
  renovation: "שיפוץ",
  heating: "חימום",
  ac: "מיזוג",
  furniture: "ריהוט",
  taxes: "ארנונה",
  hoa: "ועד בית",
  view: "נוף",
  schools: "מוסדות חינוך",
  transport: "תחבורה",
  parking_details: "חניה",
  owner_notes: "הערות בעל הנכס",
  extra: "נוסף",
};

const noteLine = (label: string, value: unknown) => {
  const v = String(value ?? "").trim();
  if (!v) return "";
  const name = String(label || "").trim();
  return name ? `${name}: ${v}` : v;
};

/**
 * Collect every detail without a dedicated column into clean Hebrew note lines.
 * Accepts `extra_details` (object / array / string), `notes`, and any unknown
 * primitive key the model added to the action.
 */
export function collectOverflowNotes(a: CrmAction): string[] {
  const lines: string[] = [];
  const push = (s: string) => { const t = s.trim(); if (t) lines.push(t); };

  const fromValue = (value: unknown, label = "") => {
    if (value === null || value === undefined || value === "") return;
    if (Array.isArray(value)) { for (const v of value) fromValue(v, label); return; }
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        fromValue(v, NOTE_LABELS[k] ?? k.replace(/_/g, " "));
      }
      return;
    }
    push(noteLine(label, value));
  };

  fromValue(a.extra_details);
  fromValue(a.notes);
  for (const [k, v] of Object.entries(a ?? {})) {
    if (LISTING_STRUCTURED_KEYS.has(k)) continue;
    if (v === null || v === undefined || v === "") continue;
    if (typeof v === "object") { fromValue(v, NOTE_LABELS[k] ?? k.replace(/_/g, " ")); continue; }
    push(noteLine(NOTE_LABELS[k] ?? k.replace(/_/g, " "), v));
  }
  // Dedupe while keeping dictation order.
  return Array.from(new Set(lines));
}

/** Append new note lines to an existing notes block without duplicating them. */
export function mergeNotes(existing: unknown, lines: string[]): string {
  const current = String(existing ?? "").trim();
  const have = new Set(current.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  const added = lines.filter((l) => !have.has(l.trim()));
  if (!added.length) return current;
  return [current, ...added].filter(Boolean).join("\n");
}

const PRIORITIES = new Set(["high", "medium", "low"]);


export type CrmActionResult = {
  kind: string;
  ok: boolean;
  id?: string;
  error?: string;
  report?: unknown;
};

export type PropertySearchArgs = {
  query?: unknown;
  city?: unknown;
  neighborhood?: unknown;
  deal_type?: unknown;
  min_rooms?: unknown;
  max_rooms?: unknown;
  min_price?: unknown;
  max_price?: unknown;
};

/**
 * Workspace-scoped property search with STRICT budget handling.
 *
 * The budget is a hard constraint: a listing priced above the requested maximum
 * is never returned as a match. When fewer than three listings fit, the budget
 * is widened in small deterministic steps (+10%, +20%, +30%) and the extra rows
 * are flagged `over_budget` so the answer can say so honestly. A property that
 * costs roughly double the budget is never surfaced.
 */
export async function searchProperties(
  supabase: any,
  ownerId: string | null,
  args: PropertySearchArgs,
  publicOnly = true,
): Promise<any[]> {
  if (!ownerId) return [];
  const text = String(args.query ?? "").trim().toLowerCase().slice(0, 120);
  const city = String(args.city ?? "").trim().toLowerCase();
  const neighborhood = String(args.neighborhood ?? "").trim().toLowerCase();
  const dealType = args.deal_type === "sale" || args.deal_type === "rent" ? String(args.deal_type) : "";
  const minRooms = Number(args.min_rooms) > 0 ? Number(args.min_rooms) : null;
  const maxRooms = Number(args.max_rooms) > 0 ? Number(args.max_rooms) : null;
  const minPrice = Number(args.min_price) > 0 ? Number(args.min_price) : null;
  const maxPrice = Number(args.max_price) > 0 ? Number(args.max_price) : null;

  let query = supabase.from("listings")
    .select("id, slug, property_title, short_description, description, address, city, neighborhood, rooms, sqm, asking_price, deal_type, features, image_url, media_photos, status, is_published, affiliate_enabled, created_at")
    .eq("workspace_owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (publicOnly) query = query.or("is_published.eq.true,affiliate_enabled.eq.true");
  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []).filter((row: any) => !dealType || row.deal_type === dealType);

  const priceOf = (row: any) => {
    const price = Number(row.asking_price);
    return Number.isFinite(price) && price > 0 ? price : null;
  };
  const roomsFit = (row: any, slack: number) => {
    const rooms = Number(row.rooms);
    if (!Number.isFinite(rooms) || rooms <= 0) return true;
    if (minRooms && rooms < minRooms - slack) return false;
    if (maxRooms && rooms > maxRooms + slack) return false;
    return true;
  };
  const textFit = (row: any) => {
    if (!text && !city && !neighborhood) return true;
    const haystack = [row.property_title, row.address, row.city, row.neighborhood].filter(Boolean).join(" ").toLowerCase();
    if (city && !haystack.includes(city)) return false;
    if (neighborhood && !haystack.includes(neighborhood)) return false;
    if (text && !haystack.includes(text)) return false;
    return true;
  };
  const budgetFit = (row: any, ceilingFactor: number) => {
    const price = priceOf(row);
    if (price === null) return true;
    if (minPrice && price < minPrice * 0.9) return false;
    if (maxPrice && price > maxPrice * ceilingFactor) return false;
    return true;
  };

  // Tiered relaxation: budget first (small steps), then rooms, then free text.
  const tiers: Array<{ ceiling: number; roomSlack: number; requireText: boolean }> = [
    { ceiling: 1.0, roomSlack: 0, requireText: true },
    { ceiling: 1.1, roomSlack: 0.5, requireText: true },
    { ceiling: 1.2, roomSlack: 1, requireText: true },
    { ceiling: 1.3, roomSlack: 1, requireText: false },
  ];

  const picked: any[] = [];
  const seen = new Set<string>();
  for (const tier of tiers) {
    const batch = rows
      .filter((row: any) => !seen.has(row.id))
      .filter((row: any) => budgetFit(row, tier.ceiling) && roomsFit(row, tier.roomSlack) && (!tier.requireText || textFit(row)))
      .sort((a: any, b: any) => (priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity));
    for (const row of batch) {
      const price = priceOf(row);
      picked.push({ ...row, over_budget: Boolean(maxPrice && price !== null && price > maxPrice) });
      seen.add(row.id);
      if (picked.length >= 10) break;
    }
    if (picked.length >= 3) break;
  }

  const ranked = picked.slice(0, 10);

  return await Promise.all(ranked.map(async (row: any) => {
    const longUrl = `https://toraff.co.il/p/${row.slug || row.id}`;
    const { data: existing } = await supabase.from("short_urls")
      .select("slug").eq("property_id", row.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing?.slug) return { ...row, short_url: `https://toraff.co.il/r/${existing.slug}` };
    const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
    for (let attempt = 0; attempt < 5; attempt++) {
      const bytes = new Uint8Array(7);
      crypto.getRandomValues(bytes);
      const slug = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
      const { error: insertError } = await supabase.from("short_urls")
        .insert({ slug, property_id: row.id, long_url: longUrl, created_by: ownerId });
      if (!insertError) return { ...row, short_url: `https://toraff.co.il/r/${slug}` };
    }
    return { ...row, short_url: longUrl };
  }));
}

export type MarketResearchArgs = {
  query?: unknown;
  street?: unknown;
  city?: unknown;
  neighborhood?: unknown;
  deal_type?: unknown;
  min_rooms?: unknown;
  max_rooms?: unknown;
  sqm?: unknown;
  months_back?: unknown;
};

const median = (values: number[]): number | null => {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/**
 * Market research / CMA over HISTORICAL real-estate records, not just the live
 * inventory: the central Yad2 pool (`market_listings`, including ads that have
 * disappeared from the source and therefore represent transactions that most
 * likely closed) plus every listing of the workspace in any status.
 *
 * Comps are widened deterministically — exact street, then neighborhood, then
 * city — so the agent always has material for a professional price range and
 * never has to claim it "cannot access completed deals".
 */
export async function marketResearch(
  supabase: any,
  ownerId: string | null,
  args: MarketResearchArgs,
): Promise<Record<string, any>> {
  const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();
  const street = norm(args.street) || norm(args.query);
  const city = norm(args.city);
  const neighborhood = norm(args.neighborhood);
  const dealType = args.deal_type === "sale" || args.deal_type === "rent" ? String(args.deal_type) : "";
  const minRooms = Number(args.min_rooms) > 0 ? Number(args.min_rooms) : null;
  const maxRooms = Number(args.max_rooms) > 0 ? Number(args.max_rooms) : null;
  const monthsBack = Number(args.months_back) > 0 ? Math.min(Number(args.months_back), 60) : 36;
  const since = new Date(Date.now() - monthsBack * 30 * 24 * 60 * 60 * 1000).toISOString();
  // Street names carry a house number in free text ("מוהליבר 1"); comps are
  // matched on the street name itself, never on the exact apartment.
  const streetName = street.replace(/\d+/g, " ").replace(/\s+/g, " ").trim();

  // 1) Central historical pool (shared across workspaces by design).
  let poolQuery = supabase.from("market_listings")
    .select("id, source, source_url, deal_type, title, address, house_number, city, neighborhood, price, rooms, sqm, floor, property_type, published_at, last_seen_at")
    .order("last_seen_at", { ascending: false })
    .limit(600);
  if (city) poolQuery = poolQuery.ilike("city", `%${city}%`);
  const { data: poolRows, error: poolError } = await poolQuery;
  if (poolError) throw poolError;

  // 2) The workspace's own records, in EVERY status (live, pending, archived).
  let ownRows: any[] = [];
  if (ownerId) {
    const { data } = await supabase.from("listings")
      .select("id, property_title, address, city, neighborhood, rooms, sqm, asking_price, deal_type, status, created_at, updated_at")
      .eq("workspace_owner_id", ownerId)
      .limit(400);
    ownRows = data ?? [];
  }

  const staleDays = 21;
  const staleBefore = Date.now() - staleDays * 24 * 60 * 60 * 1000;

  type Comp = {
    source: string;
    address: string;
    city: string;
    neighborhood: string;
    deal_type: string;
    rooms: number | null;
    sqm: number | null;
    price: number | null;
    price_per_sqm: number | null;
    floor: number | null;
    published_at: string | null;
    last_seen_at: string | null;
    /** The ad is gone from the source: the deal most likely closed. */
    likely_closed: boolean;
    match_level: "street" | "neighborhood" | "city";
  };

  const toComp = (row: any, fromPool: boolean): Comp | null => {
    const price = Number(fromPool ? row.price : row.asking_price);
    const sqm = Number(row.sqm);
    const lastSeen = fromPool ? (row.last_seen_at ?? null) : (row.updated_at ?? row.created_at ?? null);
    const address = [row.address, fromPool ? row.house_number : null].filter(Boolean).join(" ").trim()
      || String(row.property_title ?? row.title ?? "").trim();
    const haystack = [address, row.city, row.neighborhood, row.title, row.property_title].filter(Boolean).join(" ").toLowerCase();
    if (city && !haystack.includes(city)) return null;
    if (dealType && row.deal_type && row.deal_type !== dealType) return null;
    const rooms = Number(row.rooms);
    if (minRooms && Number.isFinite(rooms) && rooms > 0 && rooms < minRooms - 0.5) return null;
    if (maxRooms && Number.isFinite(rooms) && rooms > 0 && rooms > maxRooms + 0.5) return null;
    if (lastSeen && String(lastSeen) < since) return null;
    const matchLevel: Comp["match_level"] = streetName && haystack.includes(streetName)
      ? "street"
      : (neighborhood && haystack.includes(neighborhood) ? "neighborhood" : "city");
    return {
      source: fromPool ? String(row.source ?? "yad2") : "crm",
      address: address || "כתובת לא צוינה",
      city: String(row.city ?? ""),
      neighborhood: String(row.neighborhood ?? ""),
      deal_type: String(row.deal_type ?? ""),
      rooms: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      sqm: Number.isFinite(sqm) && sqm > 0 ? sqm : null,
      price: Number.isFinite(price) && price > 0 ? price : null,
      price_per_sqm: Number.isFinite(price) && price > 0 && Number.isFinite(sqm) && sqm > 0
        ? Math.round(price / sqm)
        : null,
      floor: Number.isFinite(Number(row.floor)) ? Number(row.floor) : null,
      published_at: fromPool ? (row.published_at ?? null) : (row.created_at ?? null),
      last_seen_at: lastSeen ? String(lastSeen) : null,
      likely_closed: fromPool
        ? Boolean(lastSeen && new Date(String(lastSeen)).getTime() < staleBefore)
        : String(row.status ?? "") === "discarded",
      match_level: matchLevel,
    };
  };

  const all: Comp[] = [
    ...(poolRows ?? []).map((row: any) => toComp(row, true)),
    ...ownRows.map((row: any) => toComp(row, false)),
  ].filter((comp): comp is Comp => Boolean(comp) && comp!.price !== null);

  // Widen only when the tighter ring has too little material for a range.
  const byLevel = (level: Comp["match_level"]) => all.filter((c) => c.match_level === level);
  let comps = byLevel("street");
  let scope: string = streetName ? `רחוב ${streetName}` : "אזור";
  if (comps.length < 3) {
    comps = [...comps, ...byLevel("neighborhood")];
    scope = neighborhood ? `שכונת ${neighborhood}` : scope;
  }
  if (comps.length < 3) {
    comps = all;
    scope = city ? `העיר ${city}` : scope;
  }

  comps = comps
    .sort((a, b) => (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? ""))
    .slice(0, 25);

  const prices = comps.map((c) => c.price!).filter((p) => Number.isFinite(p));
  const perSqm = comps.map((c) => c.price_per_sqm).filter((v): v is number => Number.isFinite(v as number));
  const medianPrice = median(prices);
  const medianPerSqm = median(perSqm);
  const targetSqm = Number(args.sqm) > 0 ? Number(args.sqm) : null;
  const estimateBase = targetSqm && medianPerSqm ? medianPerSqm * targetSqm : medianPrice;

  return {
    scope,
    deal_type: dealType || null,
    months_back: monthsBack,
    comps_count: comps.length,
    closed_count: comps.filter((c) => c.likely_closed).length,
    price_min: prices.length ? Math.min(...prices) : null,
    price_max: prices.length ? Math.max(...prices) : null,
    price_median: medianPrice,
    price_per_sqm_median: medianPerSqm,
    estimated_range: estimateBase
      ? { low: Math.round(estimateBase * 0.93), high: Math.round(estimateBase * 1.07) }
      : null,
    comps,
  };
}

/**
 * Execute the model's action envelope. Returns one result per action; a failing
 * action never aborts the rest.
 */
export async function executeCrmActions(
  supabase: any,
  ownerId: string | null,
  actions: CrmAction[],
  originalClientText?: string,
): Promise<CrmActionResult[]> {
  const out: CrmActionResult[] = [];
  if (!ownerId) {
    return (actions ?? []).map((a) => ({
      kind: String(a?.kind ?? "unknown"),
      ok: false,
      error: "no_owner_context",
    }));
  }

  const findLead = async (a: CrmAction): Promise<any | null> => {
    if (a.lead_id) {
      const { data } = await supabase.from("leads").select("id, full_name, phone_number, preferences, notes, gender").eq("id", a.lead_id).eq("workspace_owner_id", ownerId).maybeSingle();
      if (data) return data;
    }
    const phone = normalizeIlPhone(a.phone ?? a.phone_number);
    if (phone) {
      const { data } = await supabase
        .from("leads")
        .select("id, full_name, phone_number, preferences, notes, gender")
        .eq("workspace_owner_id", ownerId)
        .eq("phone_number", phone)
        .maybeSingle();
      if (data) return data;
    }
    if (a.full_name) {
      const { data } = await supabase
        .from("leads")
        .select("id, full_name, phone_number, preferences, notes, gender")
        .eq("workspace_owner_id", ownerId)
        .ilike("full_name", String(a.full_name).trim())
        .limit(1);
      if (Array.isArray(data) && data[0]) return data[0];
    }
    return null;
  };

  const leadFields = (a: CrmAction, existing: Record<string, unknown> = {}) => {
    const patch: Record<string, unknown> = mapClientCardFields(a, existing);
    const phone = normalizeIlPhone(a.phone ?? a.phone_number);
    if (phone) patch.phone_number = phone;
    if (a.full_name) patch.full_name = String(a.full_name).trim();
    if (a.email) patch.email = String(a.email).trim();
    if (a.city) patch.city = String(a.city).trim();
    // The city often arrives only inside this contact's own requirements or notes ("3-4 חדרים הרצליה").
    // Never from raw_details: one message can describe several clients in different cities.
    else if (!existing.city) {
      const city = cityFromText([a.requirements, a.notes, a.preferred_area, a.neighborhood, a.address, a.interest_tag].map(v => typeof v === "string" ? v : Array.isArray(v) ? v.join(" ") : "").join(" "));
      if (city) patch.city = city;
    }
    if (a.deal_type === "sale" || a.deal_type === "rent") patch.deal_type = a.deal_type;
    if (a.lead_stage) patch.lead_stage = String(a.lead_stage);
    if (a.interest_tag) patch.interest_tag = String(a.interest_tag);
    if (a.status) patch.status = String(a.status);
    if (typeof a.ai_autopilot === "boolean") patch.ai_autopilot = a.ai_autopilot;
    return patch;
  };

  /** Address matching that survives punctuation and spelling variants ("ש״י עגנון 72" ≡ "שי עגנון 72"). */
  const addrKey = (v: unknown) =>
    String(v ?? "")
      .replace(/[״"'`׳,.\-]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const findListing = async (a: CrmAction): Promise<any | null> => {
    if (a.listing_id) {
      const { data } = await supabase.from("listings").select("id, address, city").eq("id", a.listing_id).eq("workspace_owner_id", ownerId).maybeSingle();
      if (data) return data;
    }
    const wanted = addrKey(a.address ?? a.property_title);
    if (!wanted) return null;
    const { data } = await supabase
      .from("listings")
      .select("id, address, city, property_title")
      .eq("workspace_owner_id", ownerId)
      .limit(500);
    const city = addrKey(a.city);
    return (
      (data ?? []).find((r: any) => {
        const hit = addrKey(r.address) === wanted || addrKey(r.property_title) === wanted;
        if (!hit) return false;
        return !city || !r.city || addrKey(r.city) === city;
      }) ?? null
    );
  };

  const listingFields = (a: CrmAction) => {
    const patch: Record<string, unknown> = {};
    const text = ["property_title", "address", "city", "neighborhood", "description", "long_description", "short_description", "office_notes", "project_name", "house_number", "apartment_number", "source_url", "external_id"];
    for (const k of text) if (a[k] !== undefined && a[k] !== null && a[k] !== "") patch[k] = String(a[k]).trim();
    for (const k of ["rooms", "asking_price"]) if (a[k] !== undefined && a[k] !== null && a[k] !== "") patch[k] = Number(a[k]);
    for (const k of ["sqm", "floor"]) if (a[k] !== undefined && a[k] !== null && a[k] !== "") patch[k] = parseInt(String(a[k]), 10);
    for (const k of ["elevator", "parking", "is_published", "is_featured"]) if (typeof a[k] === "boolean") patch[k] = a[k];
    if (a.deal_type === "sale" || a.deal_type === "rent") patch.deal_type = a.deal_type;
    if (["live", "pending", "discarded"].includes(String(a.status))) patch.status = String(a.status);
    if (a.features && typeof a.features === "object") patch.features = a.features;
    const photos = Array.isArray(a.photo_urls) ? (a.photo_urls as unknown[]).map(String).filter(u => /^https:\/\//.test(u)).slice(0, 30) : [];
    if (photos.length) patch.media_photos = photos;
    // Entry date ("כניסה: 01/09") maps to the real column when it parses.
    const entry = a.available_from ?? a.entry_date;
    if (entry) {
      const d = new Date(String(entry));
      if (!Number.isNaN(d.getTime())) patch.available_from = d.toISOString().slice(0, 10);
    }
    return patch;
  };

  /**
   * Owner linking with zero friction: the name / phone mentioned in the free
   * text becomes (a) a contact card in the CRM (`leads`) and (b) a property
   * owner profile (`crm_profiles`) linked through `listings.owner_id`.
   * Never blocks the property write — a failure only skips the link.
   */
  const resolveOwner = async (a: CrmAction): Promise<{ owner_id: string | null; lead_id: string | null; name: string | null; phone: string | null }> => {
    const name = String(a.owner_name ?? "").trim() || null;
    const phone = normalizeIlPhone(a.owner_phone);
    const email = String(a.owner_email ?? "").trim() || null;
    if (!name && !phone) return { owner_id: null, lead_id: null, name: null, phone: null };

    let leadId: string | null = null;
    try {
      const existingLead = await findLead({ phone, full_name: name });
      if (existingLead) {
        leadId = existingLead.id;
        const patch: Record<string, unknown> = {};
        if (phone && !existingLead.phone_number) patch.phone_number = phone;
        if (name && !existingLead.full_name) patch.full_name = name;
        if (Object.keys(patch).length) await supabase.from("leads").update(patch).eq("id", leadId);
      } else if (phone) {
        const { data } = await supabase
          .from("leads")
          .insert({
            assigned_to: ownerId,
            workspace_owner_id: ownerId,
            full_name: name ?? phone,
            phone_number: phone,
            email,
            interest_tag: "בעל נכס",
            last_interaction_at: new Date().toISOString(),
          })
          .select("id")
          .maybeSingle();
        leadId = data?.id ?? null;
      }
    } catch (e) {
      console.error("[crmActions] owner lead link failed:", (e as Error).message);
    }

    let profileId: string | null = null;
    try {
      if (phone) {
        const { data } = await supabase
          .from("crm_profiles").select("id, full_name, phone")
          .eq("workspace_owner_id", ownerId).eq("phone", phone).maybeSingle();
        profileId = data?.id ?? null;
      }
      if (!profileId && name) {
        const { data } = await supabase
          .from("crm_profiles").select("id, full_name, phone")
          .eq("workspace_owner_id", ownerId).eq("full_name", name).maybeSingle();
        profileId = data?.id ?? null;
      }
      if (!profileId) {
        const { data } = await supabase
          .from("crm_profiles")
          .insert({
            workspace_owner_id: ownerId,
            full_name: name ?? phone,
            phone,
            email,
            profile_type: "property_owner",
            source: "ai_agent",
            professional_info: { role: "property_owner", lead_id: leadId },
          })
          .select("id")
          .maybeSingle();
        profileId = data?.id ?? null;
      } else if (phone || name) {
        await supabase.from("crm_profiles")
          .update({ phone: phone ?? undefined, full_name: name ?? undefined })
          .eq("id", profileId);
      }
    } catch (e) {
      console.error("[crmActions] owner profile link failed:", (e as Error).message);
    }

    return { owner_id: profileId, lead_id: leadId, name, phone };
  };


  const logActivity = async (a: CrmAction, actionType: string, platform: string, content: string) => {
    const { data, error } = await supabase
      .from("interaction_activity_log")
      .insert({
        user_id: ownerId,
        thread_key: a.lead_id ? `lead:${a.lead_id}` : `owner:${ownerId}`,
        platform,
        action_type: actionType,
        actor_type: "ai",
        actor_id: null,
        actor_label: "עוזר AI",
        content,
        metadata: {
          lead_id: a.lead_id ?? null,
          listing_id: a.listing_id ?? null,
          source: "ai_agent_quick_action",
        },
      })
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return data?.id as string | undefined;
  };

  const insertScheduledItem = async (a: CrmAction, actionType: string) => {
    const title = String(a.title ?? a.content ?? "משימה").slice(0, 300);
    const priority = PRIORITIES.has(String(a.priority)) ? String(a.priority) : "medium";
    const { data, error } = await supabase
      .from("scheduled_items")
      .insert({
        user_id: ownerId,
        title,
        content: String(a.content ?? title),
        item_type: "task",
        channel: "internal",
        status: "pending",
        scheduled_for: isoOrNull(a.due_at) ?? new Date().toISOString(),
        metadata: {
          lead_id: a.lead_id ?? null,
          listing_id: a.listing_id ?? null,
          priority,
          action_type: actionType,
          source: "ai_agent_quick_action",
        },
      })
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return data?.id as string | undefined;
  };

  /**
   * Full tour workflow: a structured property_tours row (Tasks → סיורים, Google
   * sync, lifecycle triggers that write the client timeline and the before /
   * after reminders), then a secondary one-line summary on the client card.
   */
  const scheduleTour = async (a: CrmAction) => {
    const startsAt = isoOrNull(a.starts_at ?? a.due_at ?? a.scheduled_at);
    if (!startsAt) throw new Error("missing_tour_time");
    const lead = await findLead(a);
    if (!lead) throw new Error("contact_not_found");
    const rawAddresses = Array.isArray(a.addresses) ? a.addresses : String(a.addresses ?? a.address ?? "").split(/[;|\n]+/);
    const addresses = rawAddresses.map((x: unknown) => String(x ?? "").trim()).filter(Boolean).slice(0, 8);
    if (!addresses.length) throw new Error("missing_tour_address");
    const listingIds: string[] = [];
    for (const address of addresses) {
      const hit = await findListing({ address, city: a.city });
      if (hit?.id) listingIds.push(hit.id);
    }
    const city = String(a.city ?? "").trim();
    const addressLabel = addresses.join(", ") + (city ? `, ${city}` : "");
    const duration = Math.min(240, Math.max(15, Number(a.duration_minutes) || 45 * addresses.length));
    const endsAt = new Date(new Date(startsAt).getTime() + duration * 60_000).toISOString();
    const { data, error } = await supabase
      .from("property_tours")
      .insert({
        owner_id: ownerId,
        lead_id: lead.id,
        listing_id: listingIds[0] ?? null,
        client_name: lead.full_name ?? null,
        client_phone: lead.phone_number ?? null,
        scheduled_at: startsAt,
        ends_at: endsAt,
        property_address: addressLabel,
        property_title: addresses.length > 1 ? `סיור ב־${addresses.length} נכסים` : addresses[0],
        location: addressLabel,
        notes: a.notes ? String(a.notes).slice(0, 1000) : null,
        status: "confirmed",
        lifecycle_stage: "scheduled",
        metadata: { lead_id: lead.id, listing_ids: listingIds, addresses, source: "rita" },
      })
      .select("id")
      .single();
    if (error) throw error;
    const when = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(new Date(startsAt));
    try {
      const line = `תיאום סיור: ${addressLabel}, ${when}`;
      const notes = String(lead.notes ?? "");
      if (!notes.includes(line)) {
        await supabase.from("leads").update({ notes: notes ? `${notes}\n${line}` : line, last_interaction_at: new Date().toISOString() })
          .eq("id", lead.id).eq("workspace_owner_id", ownerId);
      }
    } catch (e) {
      console.error("[crmActions] tour summary note failed:", (e as Error).message);
    }
    return { id: data.id as string, lead_id: lead.id as string, client_name: (lead.full_name ?? "") as string, listing_id: listingIds[0] ?? null, addresses: addressLabel, when };
  };

  const batch = Array.isArray(actions) ? actions.slice(0, MAX_ACTIONS_PER_TURN) : [];
  // A data dump about many people must not copy the whole text into every card.
  const singleClientTurn = batch.filter((x) => ['create_contact','update_contact'].includes(String(x?.kind ?? ''))).length <= 1;
  for (const a of batch) {
    const kind = String(a?.kind ?? "").trim();
    if (originalClientText && singleClientTurn && ['create_contact','update_contact'].includes(kind)) a.raw_details = originalClientText;
    try {
      // Intake: notes, conversation logs and tasks may name the client by phone or name only.
      if (LEAD_LINKED_KINDS.has(kind) && !a.lead_id && (a.phone || a.phone_number || a.full_name)) {
        const hit = await findLead(a);
        if (hit?.id) a.lead_id = hit.id;
      }
      switch (kind) {
        case "create_contact": {
          const existing = await findLead(a);
          const fields = leadFields(a, existing ?? {});
          if (existing) {
            // Dedupe: never create a second card for the same person.
            const { error } = await supabase.from("leads").update(fields).eq("id", existing.id).eq("workspace_owner_id", ownerId);
            if (error) throw error;
            if (a.notes) await logActivity({ ...a, lead_id: existing.id }, "note", "internal", String(a.notes));
            out.push({ kind, ok: true, id: existing.id });
            break;
          }
          // leads.phone_number is NOT NULL — never fabricate a number, ask instead.
          if (!fields.phone_number) throw new Error("missing_phone");
          const { data, error } = await supabase
            .from("leads")
            .insert({ assigned_to: ownerId, workspace_owner_id: ownerId, ...fields, last_interaction_at: new Date().toISOString() })
            .select("id")
            .maybeSingle();
          if (error) throw error;
          if (a.notes && data?.id) await logActivity({ ...a, lead_id: data.id }, "note", "internal", String(a.notes));
          out.push({ kind, ok: true, id: data?.id });
          break;
        }
        case "update_contact": {
          const existing = await findLead(a);
          if (!existing) throw new Error("contact_not_found");
          const fields = leadFields(a, existing);
          if (Object.keys(fields).length === 0) throw new Error("nothing_to_update");
          const { error } = await supabase.from("leads").update(fields).eq("id", existing.id).eq("workspace_owner_id", ownerId);
          if (error) throw error;
          out.push({ kind, ok: true, id: existing.id });
          break;
        }
        case "delete_contact": {
          const existing = await findLead(a);
          if (!existing) throw new Error("contact_not_found");
          const { error } = await supabase.from("leads").delete().eq("id", existing.id).eq("workspace_owner_id", ownerId);
          if (error) throw error;
          out.push({ kind, ok: true, id: existing.id });
          break;
        }
        case "merge_contacts": {
          const primaryId = String(a.primary_lead_id ?? a.lead_id ?? "");
          const dupId = String(a.duplicate_lead_id ?? "");
          if (!primaryId || !dupId || primaryId === dupId) throw new Error("missing_merge_ids");
          const { data: rows } = await supabase
            .from("leads").select("*").in("id", [primaryId, dupId]).eq("workspace_owner_id", ownerId);
          const primary = (rows ?? []).find((r: any) => r.id === primaryId);
          const dup = (rows ?? []).find((r: any) => r.id === dupId);
          if (!primary || !dup) throw new Error("contact_not_found");
          const patch: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(dup)) {
            if (["id", "created_at", "fts", "assigned_to"].includes(k)) continue;
            if (v === null || v === "" || v === undefined) continue;
            const cur = (primary as any)[k];
            if (cur === null || cur === "" || cur === undefined) patch[k] = v;
          }
          if (Object.keys(patch).length) {
            const { error } = await supabase.from("leads").update(patch).eq("id", primaryId).eq("workspace_owner_id", ownerId);
            if (error) throw error;
          }
          // Move history over, then drop the duplicate card.
          await supabase.from("messages").update({ lead_id: primaryId }).eq("lead_id", dupId);
          await supabase.from("interaction_activity_log")
            .update({ thread_key: `lead:${primaryId}` }).eq("thread_key", `lead:${dupId}`);
          const { error: delErr } = await supabase.from("leads").delete().eq("id", dupId).eq("workspace_owner_id", ownerId);
          if (delErr) throw delErr;
          out.push({ kind, ok: true, id: primaryId });
          break;
        }
        case "create_property":
        case "update_property": {
          const existing = await findListing(a);
          if (kind === "update_property" && !existing) throw new Error("property_not_found");
          const fields = listingFields(a);

          // Every detail without a column overflows into the Hebrew notes block.
          const overflow = collectOverflowNotes(a);
          const owner = await resolveOwner(a);
          if (owner.name || owner.phone) {
            overflow.push(noteLine("בעל הנכס", [owner.name, owner.phone].filter(Boolean).join(" · ")));
          }
          if (owner.owner_id) fields.owner_id = owner.owner_id;

          if (existing) {
            if (Array.isArray(fields.media_photos)) {
              // New photos join the ones already on the property, without duplicates.
              const { data: cur } = await supabase.from("listings").select("media_photos").eq("id", existing.id).maybeSingle();
              const before = Array.isArray(cur?.media_photos) ? (cur!.media_photos as unknown[]).map(String) : [];
              fields.media_photos = [...new Set([...before, ...(fields.media_photos as string[])])];
            }
            if (overflow.length) {
              const { data: cur } = await supabase
                .from("listings").select("office_notes, source_metadata").eq("id", existing.id).maybeSingle();
              const merged = mergeNotes(
                fields.office_notes ?? cur?.office_notes,
                overflow,
              );
              if (merged) fields.office_notes = merged;
              fields.source_metadata = {
                ...((cur?.source_metadata ?? {}) as Record<string, unknown>),
                ...(owner.name ? { owner_name: owner.name } : {}),
                ...(owner.phone ? { owner_phone: owner.phone } : {}),
              };
            }
            if (Object.keys(fields).length === 0) throw new Error("nothing_to_update");
            const { error } = await supabase.from("listings").update(fields).eq("id", existing.id).eq("workspace_owner_id", ownerId);
            if (error) throw error;
            out.push({ kind, ok: true, id: existing.id });
            break;
          }

          const title = String(fields.property_title ?? fields.address ?? "").trim();
          if (!title) throw new Error("missing_property_title");
          const slug = `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase() || "listing"}-${Math.random().toString(36).slice(2, 7)}`;
          const notes = mergeNotes(fields.office_notes, overflow);
          const { data, error } = await supabase
            .from("listings")
            .insert({
              user_id: ownerId,
              workspace_owner_id: ownerId,
              property_title: title,
              description: fields.description ?? "",
              asking_price: fields.asking_price ?? 0,
              status: fields.status ?? "live",
              source: "manual",
              slug,
              ...fields,
              ...(Array.isArray(fields.media_photos) && fields.media_photos.length ? { image_url: (fields.media_photos as string[])[0] } : {}),
              office_notes: notes || null,
              source_metadata: {
                created_by: "ai_agent",
                ...(owner.name ? { owner_name: owner.name } : {}),
                ...(owner.phone ? { owner_phone: owner.phone } : {}),
              },
            })
            .select("id")
            .maybeSingle();
          if (error) throw error;
          out.push({ kind, ok: true, id: data?.id });

          break;
        }
        case "delete_property": {
          const existing = await findListing(a);
          if (!existing) throw new Error("property_not_found");
          const { error } = await supabase.from("listings").delete().eq("id", existing.id).eq("workspace_owner_id", ownerId);
          if (error) throw error;
          out.push({ kind, ok: true, id: existing.id });
          break;
        }
        case "import_json": {
          const { importCrmJson } = await import("./crmJsonImport.ts");
          const report = await importCrmJson(supabase, ownerId, a.payload ?? a.data ?? a.json, {
            dry_run: !!a.dry_run,
          });
          if (!report.ok) throw new Error(report.errors.join(", ") || "import_failed");
          out.push({ kind, ok: true, report } as CrmActionResult);
          break;
        }

        case "create_note": {
          const content = String(a.content ?? "").trim();
          if (!content) throw new Error("empty_note");
          const id = await logActivity(a, "note", "internal", content);
          out.push({ kind, ok: true, id });
          break;
        }
        case "log_call": {
          const content = String(a.content ?? "").trim();
          if (!content) throw new Error("empty_call_summary");
          const id = await logActivity(a, "interaction", String(a.channel ?? "phone"), content);
          out.push({ kind, ok: true, id });
          break;
        }
        case "create_reminder": {
          const id = await insertScheduledItem(a, "follow_up");
          out.push({ kind, ok: true, id });
          break;
        }
        case "create_task": {
          const id = await insertScheduledItem(a, String(a.action_type ?? "follow_up"));
          out.push({ kind, ok: true, id });
          break;
        }
        case "schedule_tour": {
          const tour = await scheduleTour(a);
          out.push({ kind, ok: true, id: tour.id, report: tour });
          break;
        }
        case "update_task": {
          if (!a.task_id) throw new Error("missing_task_id");
          const patch: Record<string, unknown> = {};
          if (a.title) patch.title = String(a.title).slice(0, 300);
          if (a.content) patch.content = String(a.content).slice(0, 4000);
          const due = isoOrNull(a.due_at);
          if (due) patch.scheduled_for = due;
          if (!Object.keys(patch).length) throw new Error("nothing_to_update");
          const { data, error } = await supabase
            .from("scheduled_items")
            .update(patch)
            .eq("id", a.task_id)
            .eq("user_id", ownerId)
            .select("id")
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("task_not_found");
          out.push({ kind, ok: true, id: String(a.task_id) });
          break;
        }
        case "update_tour": {
          if (!a.tour_id) throw new Error("missing_tour_id");
          const patch: Record<string, unknown> = {};
          const starts = isoOrNull(a.starts_at);
          if (starts) {
            const { data: current } = await supabase.from("property_tours").select("scheduled_at, ends_at").eq("id", a.tour_id).eq("owner_id", ownerId).maybeSingle();
            if (!current) throw new Error("tour_not_found");
            patch.scheduled_at = starts;
            if (current.ends_at && current.scheduled_at) {
              const span = new Date(current.ends_at).getTime() - new Date(current.scheduled_at).getTime();
              if (span > 0) patch.ends_at = new Date(new Date(starts).getTime() + span).toISOString();
            }
          }
          if (a.notes) patch.notes = String(a.notes).slice(0, 4000);
          if (a.cancel === true) patch.status = "cancelled";
          if (!Object.keys(patch).length) throw new Error("nothing_to_update");
          const { data, error } = await supabase
            .from("property_tours")
            .update(patch)
            .eq("id", a.tour_id)
            .eq("owner_id", ownerId)
            .select("id, lead_id, client_name")
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("tour_not_found");
          out.push({ kind, ok: true, id: data.id, report: { lead_id: data.lead_id, client_name: data.client_name } });
          break;
        }
        case "complete_task": {
          if (!a.task_id) throw new Error("missing_task_id");
          const { error } = await supabase
            .from("scheduled_items")
            .update({ status: "completed" })
            .eq("id", a.task_id)
            .eq("user_id", ownerId);
          if (error) throw error;
          out.push({ kind, ok: true, id: String(a.task_id) });
          break;
        }
        case "delete_task": {
          if (!a.task_id) throw new Error("missing_task_id");
          const { error } = await supabase
            .from("scheduled_items")
            .delete()
            .eq("id", a.task_id)
            .eq("user_id", ownerId);
          if (error) throw error;
          out.push({ kind, ok: true, id: String(a.task_id) });
          break;
        }
        default:
          out.push({ kind: kind || "unknown", ok: false, error: "unsupported_action" });
      }
    } catch (e) {
      out.push({ kind: kind || "unknown", ok: false, error: (e as Error).message });
    }
  }

  return out;
}
