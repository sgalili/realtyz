/** PostgREST style filters for the in-browser demo tables: or(), and(), not., is, in, like, ilike, eq, gt... */
import type { DemoRow } from './publicWorkspaceData';

/** Splits on commas that are not inside parentheses. */
function splitTop(text: string): string[] {
  const out: string[] = []; let depth = 0; let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out.map(s => s.trim()).filter(Boolean);
}

const likeToRegExp = (pattern: string, insensitive: boolean) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*')}$`, insensitive ? 'is' : 's');

/** Reads a column, following json arrows (payload->>key). */
export function readColumn(row: DemoRow, column: string): unknown {
  const parts = column.split(/->>?/);
  let value: unknown = row[parts[0]] ?? row[column];
  for (const key of parts.slice(1)) value = value && typeof value === 'object' ? (value as DemoRow)[key.replace(/'/g, '')] : undefined;
  return value;
}

export function testOperator(value: unknown, op: string, arg: string | unknown): boolean {
  const text = value == null ? null : String(value);
  const a = typeof arg === 'string' ? arg : String(arg);
  switch (op) {
    case 'eq': return text === a || value === arg;
    case 'neq': return text !== a;
    case 'is': return a === 'null' ? value == null : a === 'true' ? value === true : a === 'false' ? value === false : text === a;
    case 'gt': return value != null && (typeof value === 'number' ? value > Number(a) : text! > a);
    case 'gte': return value != null && (typeof value === 'number' ? value >= Number(a) : text! >= a);
    case 'lt': return value != null && (typeof value === 'number' ? value < Number(a) : text! < a);
    case 'lte': return value != null && (typeof value === 'number' ? value <= Number(a) : text! <= a);
    case 'like': return text != null && likeToRegExp(a, false).test(text);
    case 'ilike': return text != null && likeToRegExp(a, true).test(text);
    case 'in': return a.replace(/^\(|\)$/g, '').split(',').map(v => v.replace(/^"|"$/g, '')).includes(String(text));
    case 'cs': { const want = a.replace(/^[{[]|[}\]]$/g, '').split(',').filter(Boolean); return Array.isArray(value) && want.every(w => value.map(String).includes(w.replace(/^"|"$/g, ''))); }
    case 'ov': { const want = a.replace(/^[{[(]|[})\]]$/g, '').split(',').filter(Boolean); return Array.isArray(value) && want.some(w => value.map(String).includes(w.replace(/^"|"$/g, ''))); }
    default: return true; // unknown operators never hide demo content
  }
}

/** One condition like "lead_category.eq.buyer", "and(a.eq.1,b.is.null)" or "phone_number.not.like.new-%". */
function testCondition(row: DemoRow, cond: string): boolean {
  const group = cond.match(/^(not\.)?(and|or)\((.*)\)$/s);
  if (group) {
    const parts = splitTop(group[3]).map(c => testCondition(row, c));
    const res = group[2] === 'and' ? parts.every(Boolean) : parts.some(Boolean);
    return group[1] ? !res : res;
  }
  const m = cond.match(/^([^.]+(?:->>?[^.]+)*)\.(not\.)?([a-z]+)\.(.*)$/s);
  if (!m) return true;
  const res = testOperator(readColumn(row, m[1]), m[3], m[4]);
  return m[2] ? !res : res;
}

export const matchesOr = (row: DemoRow, filter: string) => splitTop(filter).some(c => testCondition(row, c));
