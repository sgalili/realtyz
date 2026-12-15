import { CURATED_SERVICE_AREAS } from './serviceAreas';
import { ISRAEL_CITY_NAMES } from '../../supabase/functions/_shared/israelCities';

/**
 * Free-text requirement chips ("3-4 חדרים הרצליה", "עד 2600000 ש״ח", "פינוי בינוי עד 2.3 מיליון")
 * become structured criteria, so the search filters by them instead of looking for the literal phrase.
 */

export const KNOWN_CITIES = [...new Set([...CURATED_SERVICE_AREAS.map(a => a.city), ...ISRAEL_CITY_NAMES])].sort((a, b) => b.length - a.length);

const clean = (s: string) => s.replace(/[״"]/g, '"').replace(/[׳']/g, "'").replace(/\s+/g, ' ').trim();
const num = (s: string) => Number(s.replace(/,/g, ''));
const money = (value: string, unit?: string) => {
  const n = num(value);
  if (!Number.isFinite(n)) return null;
  if (unit && /מיל|מ'|M/i.test(unit)) return Math.round(n * 1_000_000);
  if (unit && /אלף|K/i.test(unit)) return Math.round(n * 1000);
  return n < 100 ? Math.round(n * 1_000_000) : n; // "עד 2.6" in a sale budget means millions
};

export type ParsedRequirement = { city?: string; neighborhood?: string; rooms_min?: number; rooms_max?: number; budget_min?: number; budget_max?: number; sqm_min?: number; rest: string };

export function parseRequirementText(raw: string): ParsedRequirement {
  let rest = ` ${clean(raw)} `;
  const out: ParsedRequirement = { rest: '' };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => { const m = rest.match(re); if (m) { fn(m); rest = rest.replace(m[0], ' '); } };
  take(/(\d+(?:\.5)?)\s*(?:-|–|עד)\s*(\d+(?:\.5)?)\s*חד(?:רים|')?/, m => { out.rooms_min = num(m[1]!); out.rooms_max = num(m[2]!); });
  if (out.rooms_min === undefined) take(/(\d+(?:\.5)?)\s*חד(?:רים|')?(?:\s*ומעלה|\s*\+)?/, m => { out.rooms_min = num(m[1]!); if (!/ומעלה|\+/.test(m[0])) out.rooms_max = num(m[1]!); });
  take(/(?:בין\s*)?(\d[\d,.]*)\s*(מיליון|מיל'|אלף|K|M)?\s*(?:-|–|עד|ל)\s*(\d[\d,.]*)\s*(מיליון|מיל'|אלף|K|M)?\s*(?:ש"ח|₪|שח)?/, m => {
    const a = money(m[1]!, m[2] ?? m[4]); const b = money(m[3]!, m[4] ?? m[2]);
    if (a !== null && b !== null && b > 50_000) { out.budget_min = a; out.budget_max = b; }
  });
  if (out.budget_max === undefined) take(/(?:עד|מקסימום|תקציב(?:\s*של)?)\s*(\d[\d,.]*)\s*(מיליון|מיל'|אלף|K|M)?\s*(?:ש"ח|₪|שח)?/, m => { const v = money(m[1]!, m[2]); if (v !== null && v > 50_000) out.budget_max = v; });
  take(/(\d{2,4})\s*(?:מ"ר|מטר(?:ים)?)/, m => { out.sqm_min = num(m[1]!); });
  const city = KNOWN_CITIES.find(c => new RegExp(`(^|[\\s,ב])${c}(?=$|[\\s,.])`).test(rest));
  if (city) {
    out.city = city;
    // "מרכז הרצליה", "הרצליה מרכז", "צפון העיר": a compass area next to the city is the neighborhood, as on Yad2.
    const area = '(מרכז|צפון|דרום|מערב|מזרח)(?:\\s+העיר)?';
    const before = rest.match(new RegExp(`(^|\\s)ב?${area}\\s+(?:של\\s+)?${c(city)}(?=$|[\\s,.])`));
    const after = rest.match(new RegExp(`(^|\\s)ב?${c(city)}\\s*(?:-|–)?\\s*${area}(?=$|[\\s,.])`));
    const hit = before ?? after;
    if (hit) { out.neighborhood ??= hit[2]!; rest = rest.replace(hit[0], ' '); }
    else rest = rest.replace(new RegExp(`(^|\\s)ב?${c(city)}`), ' ');
  }
  take(/(?:^|\s)ב?שכונת\s+([^\s,0-9]+(?:\s+[^\s,0-9]+){0,2}?)(?=\s*(?:$|,|ב?(?:עד|מעל|\d)))/, m => { out.neighborhood = m[1]!.trim(); });
  out.rest = rest.replace(/\s*[,·]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return out;
}
const c = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Fills missing structured criteria from the requirement chips and keeps only what is left as keywords. */
export function normalizeBuyerCriteria<T extends Record<string, unknown>>(criteria: T): T {
  const reqs = Array.isArray(criteria['requirements']) ? criteria['requirements'] : criteria['requirements'] ? [criteria['requirements']] : [];
  if (!reqs.length) return criteria;
  const next: Record<string, unknown> = { ...criteria };
  const keep: string[] = [];
  const has = (k: string) => next[k] !== undefined && next[k] !== null && next[k] !== '' && !(Array.isArray(next[k]) && !(next[k] as unknown[]).length);
  for (const r of reqs) {
    const p = parseRequirementText(String(r ?? ''));
    if (p.city && !has('city') && !has('cities')) next['city'] = p.city;
    if (p.neighborhood && !has('neighborhood') && !has('neighborhoods')) next['neighborhood'] = p.neighborhood;
    if (p.rooms_min !== undefined && !has('rooms_min') && !has('rooms')) next['rooms_min'] = p.rooms_min;
    if (p.rooms_max !== undefined && !has('rooms_max')) next['rooms_max'] = p.rooms_max;
    if (p.budget_max !== undefined && !has('budget_max') && !has('budget_range')) next['budget_max'] = p.budget_max;
    if (p.budget_min !== undefined && !has('budget_min')) next['budget_min'] = p.budget_min;
    if (p.sqm_min !== undefined && !has('sqm_min') && !has('sqm')) next['sqm_min'] = p.sqm_min;
    if (p.rest && p.rest.replace(/ש"ח|₪|שח|דירה|לקנייה|להשקעה/g, '').trim().length > 1) keep.push(p.rest);
  }
  next['requirements'] = keep;
  return next as T;
}
