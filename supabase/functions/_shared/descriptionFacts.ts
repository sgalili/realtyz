/**
 * Facts a seller wrote in the ad's free text ("על הנכס", "פרטים נוספים"), turned into the same
 * structured values the import keeps for every property. Plain TypeScript: used by the Yad2
 * import (edge functions) and by the app's property filters and search.
 * A negated mention ("ללא מעלית", "אין חניה") is a false fact, never a true one.
 */
export type DescriptionFacts = {
  rooms?: number;
  sqm?: number;
  floor?: number;
  totalFloors?: number;
  parkingSpacesCount?: number;
  balconiesCount?: number;
  entranceImmediate?: boolean;
  /** Feature key (the first key of each property filter feature) → present or explicitly absent. */
  features: Record<string, boolean>;
};

/** Feature keys match FILTER_FEATURES in src/lib/leadTypeFilter.ts (the first key of each). */
const FEATURE_PATTERNS: Array<{ key: string; re: RegExp }> = [
  { key: 'elevator', re: /מעלי(?:ת|ות)/ },
  { key: 'parking', re: /חני(?:ה|ות|יה)|חנייה|חניון/ },
  { key: 'balcony', re: /מרפס(?:ת|ות)|מרפסת שמש/ },
  { key: 'safe_room', re: /ממ["״'׳]?ד|מרחב מוגן/ },
  { key: 'includeFloorShelter', re: /מקלט/ },
  { key: 'storage', re: /מחסן/ },
  { key: 'ac', re: /מיזוג|מזגנ?ים|מזגן/ },
  { key: 'solar', re: /דוד שמש/ },
  { key: 'furnished', re: /מרוהט(?:ת)?|ריהוט מלא/ },
  { key: 'bars', re: /סורגים/ },
  { key: 'includeRavBariach', re: /רב.?בריח/ },
  { key: 'accessible', re: /נגיש(?:ות|ה)? לנכים|גישה לנכים|נגיש לכסא/ },
  { key: 'renovated', re: /משופצ(?:ת)?|שופצ(?:ה)?|לאחר שיפוץ|אחרי שיפוץ/ },
  { key: 'kosher_kitchen', re: /מטבח כשר/ },
  { key: 'pets', re: /בעלי חיים|חיות מחמד/ },
  { key: 'garden', re: /גינה|חצר/ },
  { key: 'open_view', re: /נוף פתוח|נוף לים|נוף מרהיב/ },
  { key: 'isPillarBuilding', re: /על עמודים/ },
];

const NEGATION = /(?:ללא|בלי|אין|לא כולל|לא מותר|אסור|לא)\s+(?:\S+\s+){0,1}$/;
const WORD_NUMBERS: Record<string, number> = { 'אחת': 1, 'אחד': 1, 'שתי': 2, 'שתיים': 2, 'שני': 2, 'שניים': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4, 'חמש': 5, 'חמישה': 5 };

const num = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const w = WORD_NUMBERS[s];
  if (w) return w;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Reads one ad's free text. Unknown stays absent: nothing is guessed. */
export function factsFromDescription(...texts: Array<string | null | undefined>): DescriptionFacts {
  const text = texts.filter(Boolean).join('\n').replace(/\s+/g, ' ').trim();
  const facts: DescriptionFacts = { features: {} };
  if (!text) return facts;

  for (const { key, re } of FEATURE_PATTERNS) {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    let seen: boolean | undefined;
    while ((m = g.exec(text))) {
      // Only the words since the last comma or full stop can negate this mention.
      const before = text.slice(Math.max(0, m.index - 14), m.index).split(/[,.;!\n•|]/).pop() ?? '';
      const negated = NEGATION.test(before);
      // A positive mention wins over a negated one elsewhere ("חניה בטאבו, ללא חניה לאורחים").
      seen = seen === true ? true : !negated;
    }
    if (seen !== undefined) facts.features[key] = seen;
  }

  const rooms = text.match(/(\d{1,2}(?:[.,]5)?)\s*(?:חדרים|חד['׳]?(?=\s|$)|חדר(?=\s|$))/);
  if (rooms) { const n = num(rooms[1]); if (n && n >= 1 && n <= 15) facts.rooms = n; }

  const sqm = text.match(/(\d{2,4})\s*(?:מ["״]ר|מטר(?:ים)?(?: רבוע(?:ים)?)?|מ['׳]ר|sqm|m2)/i);
  if (sqm) { const n = num(sqm[1]); if (n && n >= 15 && n <= 2000) facts.sqm = n; }

  const floorOf = text.match(/קומה\s*(\d{1,2})\s*(?:מתוך|מ-?)\s*(\d{1,2})/);
  if (floorOf) { facts.floor = Number(floorOf[1]); facts.totalFloors = Number(floorOf[2]); }
  else {
    const floor = text.match(/קומה\s*(\d{1,2}|קרקע)/);
    if (floor) facts.floor = floor[1] === 'קרקע' ? 0 : Number(floor[1]);
    else if (/קומת קרקע/.test(text)) facts.floor = 0;
    const total = text.match(/(?:בניין|בנין)\s*(?:בן|של)\s*(\d{1,2})\s*קומות/);
    if (total) facts.totalFloors = Number(total[1]);
  }

  const parking = text.match(/(\d|שתי|שני|שתיים|שלוש)\s*(?:חניות|חנייות|מקומות חניה)/);
  if (parking && facts.features.parking !== false) { facts.parkingSpacesCount = num(parking[1]); facts.features.parking = true; }
  const balconies = text.match(/(\d|שתי|שלוש)\s*מרפסות/);
  if (balconies && facts.features.balcony !== false) { facts.balconiesCount = num(balconies[1]); facts.features.balcony = true; }

  if (/כניסה מי(?:י)?דית|פנוי(?:ה)? מיד/.test(text)) facts.entranceImmediate = true;
  return facts;
}

/**
 * Fills what the structured fields left empty and adds every feature the text states.
 * Structured values always win; the text only completes them.
 */
export function mergeDescriptionFacts<T extends { rooms?: unknown; sqm?: unknown; floor?: unknown; attributes?: Record<string, unknown> | null; additional_details?: Record<string, unknown> | null }>(row: T, facts: DescriptionFacts): T {
  const empty = (v: unknown) => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));
  const out = { ...row } as T & Record<string, unknown>;
  if (empty(out.rooms) && facts.rooms != null) out.rooms = facts.rooms;
  if (empty(out.sqm) && facts.sqm != null) out.sqm = facts.sqm;
  if (empty(out.floor) && facts.floor != null) out.floor = facts.floor;
  const attrs: Record<string, unknown> = { ...(row.attributes ?? {}) };
  const details: Record<string, unknown> = { ...(row.additional_details ?? {}) };
  for (const [key, value] of Object.entries(facts.features)) {
    if (attrs[key] == null) attrs[key] = value;
  }
  if (details.totalFloors == null && facts.totalFloors != null) details.totalFloors = facts.totalFloors;
  if (details.parkingSpacesCount == null && facts.parkingSpacesCount != null) details.parkingSpacesCount = facts.parkingSpacesCount;
  if (details.balconiesCount == null && facts.balconiesCount != null) details.balconiesCount = facts.balconiesCount;
  if (details.entranceDate == null && facts.entranceImmediate) details.entranceDate = 'כניסה מיידית';
  attrs.description_facts = facts;
  out.attributes = attrs;
  out.additional_details = details;
  return out;
}
