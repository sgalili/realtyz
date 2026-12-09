// Rita property search: every find request scans BOTH Yad2 inventory and the
// whole workspace inventory (all clients, active and inactive, published or
// not). Pure helpers so the ordering and wording rules stay testable.

export type DualRow = {
  id: string; property_title?: string | null; address?: string | null; city?: string | null;
  neighborhood?: string | null; rooms?: number | null; asking_price?: number | null;
  deal_type?: string | null; source?: string | null; status?: string | null; is_published?: boolean | null;
};
export type DualFilters = { city: string; rooms: number | null; deal: 'sale' | 'rent' | ''; budgetMax: number | null; budgetMin: number | null };

export const PROPERTY_FIND_INTENT = /(מצא|תמצא|תמצאי|למצוא|אתר|תאתר|תאתרי|לאתר|איתור|חפש|תחפש|תחפשי|לחפש|חיפוש|יש\s+(לך|לנו)\s+(דיר|נכס)|דירות|נכסים|דירה\s+(ל|ב)|נכס\s+(ל|ב))/;

export function parseDualFilters(text: string, prefs: Record<string, unknown>, cities: string[]): DualFilters {
  const city = cities.find((c) => text.includes(c)) ?? String(prefs['desired_city'] ?? prefs['city'] ?? '');
  const roomsMatch = text.match(/(\d+(?:\.\d+)?)\s*חדרים/);
  const rooms = roomsMatch ? Number(roomsMatch[1]) : Number(prefs['rooms'] ?? 0) || null;
  const deal = /להשכרה|שכירות|לשכור|שכ"ד/.test(text) ? 'rent' : /למכירה|רכישה|לקנות|לרכוש/.test(text) ? 'sale' : '';
  const num = (raw: string, unit?: string) => {
    const n = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(n)) return null;
    if (/מיליון|מליון|מ'/.test(unit ?? '')) return Math.round(n * 1_000_000);
    if (/אלף|א'/.test(unit ?? '')) return Math.round(n * 1000);
    return n;
  };
  const upTo = text.match(/עד\s*₪?\s*([\d,.]+)\s*(מיליון|מליון|אלף)?/);
  const from = text.match(/(?:מ|החל\s+מ)\s*₪?\s*([\d,.]+)\s*(מיליון|מליון|אלף)?\s*(?:עד|ל)/);
  const budgetMax = upTo ? num(upTo[1], upTo[2]) : Number(prefs['budget_max'] ?? prefs['price_max'] ?? 0) || null;
  const budgetMin = from ? num(from[1], from[2]) : Number(prefs['budget_min'] ?? prefs['price_min'] ?? 0) || null;
  return { city, rooms, deal, budgetMax, budgetMin };
}

export function dualMatches(rows: DualRow[], f: DualFilters): DualRow[] {
  return rows.filter((r) => {
    const price = Number(r.asking_price ?? 0);
    const type = r.deal_type === 'rent' || r.deal_type === 'sale' ? r.deal_type : price > 0 ? (price > 50_000 ? 'sale' : 'rent') : '';
    if (f.deal && type && type !== f.deal) return false;
    if (f.city) { const place = `${r.city ?? ''} ${r.neighborhood ?? ''} ${r.address ?? ''}`; if (!place.includes(f.city)) return false; }
    if (f.rooms && r.rooms && Math.abs(Number(r.rooms) - f.rooms) > 0.5) return false;
    if (f.budgetMax && price > 0 && price > (f.deal === 'rent' ? f.budgetMax : Math.round(f.budgetMax * 1.1))) return false;
    if (f.budgetMin && price > 0 && price < Math.round(f.budgetMin * 0.85)) return false;
    return true;
  });
}

export const isYad2Row = (r: DualRow) => String(r.source ?? '').toLowerCase() === 'yad2';

export function buildDualSearchBlock(yad2: DualRow[], system: DualRow[], f: DualFilters, requested: number | null): string {
  const line = (r: DualRow, src: string) => {
    const price = r.asking_price ? `₪${Number(r.asking_price).toLocaleString('he-IL')}${f.deal === 'rent' ? ' לחודש' : ''}` : 'מחיר לא צוין';
    return `• [${src}] ${r.property_title || r.address || 'נכס'} | ${r.city || r.neighborhood || 'עיר לא צוינה'} | ${r.rooms ?? '?'} חדרים | ${price}`;
  };
  const filters = `עיר=${f.city || 'כל הערים'} חדרים=${f.rooms ?? 'כל'} עסקה=${f.deal || 'כל'} תקציב=${f.budgetMin ?? 0}..${f.budgetMax ?? 'ללא'}`;
  return [
    `DUAL PROPERTY SEARCH (MANDATORY, already executed now on BOTH sources; filters: ${filters}):`,
    `יד 2: נמצאו ${yad2.length} התאמות.`,
    ...yad2.slice(0, 10).map((r) => line(r, 'יד 2')),
    `מאגר המערכת (כל הנכסים של כל הלקוחות, פעילים ולא פעילים): נמצאו ${system.length} התאמות.`,
    ...system.slice(0, 10).map((r) => line(r, 'מאגר המערכת')),
    '',
    'DUAL SEARCH DIRECTIVE:',
    '- Always report BOTH sources with their exact match counts above, even when one is zero.',
    '- Label every property with its source in brackets: (יד 2) or (מאגר המערכת).',
    '- FIRST list every matching property found (up to 10 per source), even if fewer than requested.',
    `- ${requested ? `The user asked for ${requested}. ` : ''}Only AFTER listing what was found, if there were zero or fewer matches than requested, briefly explain what each source returned, and only then suggest alternatives such as widening the area or adjusting the budget.`,
    '- Never open the reply with a question about budget or area before showing the results.',
    '- Never invent properties; use only the rows above.',
  ].join('\n');
}

export function requestedCount(text: string): number | null {
  const m = text.match(/(\d+)\s*(נכסים|דירות|אפשרויות|התאמות)/);
  return m ? Number(m[1]) : null;
}
