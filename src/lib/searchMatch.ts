/**
 * Search rule for the whole system: part of a value is enough.
 * A phone is found by any part of it, typed with or without dashes, spaces, a leading 0 or 972.
 */
export function phoneSearchDigits(query: string): string {
  const q = String(query ?? '').trim();
  // Only a query made of digits and phone separators is a phone search.
  if (!q || /[^\d\s\-().+]/.test(q)) return '';
  const d = q.replace(/\D/g, '');
  if (d.length < 3) return '';
  if (d.startsWith('972')) return d.slice(3);
  if (d.startsWith('0')) return d.slice(1);
  return d;
}

/** True when the query is part of one of the texts, or part of one of the phones (by digits). */
export function matchesSearch(query: string, texts: unknown[], phones: unknown[] = []): boolean {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return true;
  if (texts.some(v => String(v ?? '').toLowerCase().includes(q))) return true;
  const digits = phoneSearchDigits(q);
  return !!digits && phones.some(p => String(p ?? '').replace(/\D/g, '').includes(digits));
}

/** PostgREST filters for a server search: the name (and other columns) by text, the phone by its digits. */
export function phoneOrFilters(query: string, textColumns: string[], phoneColumns: string[]): string {
  const q = String(query ?? '').trim().replace(/[,()*%]/g, ' ').trim();
  const parts = textColumns.map(c => `${c}.ilike.%${q}%`);
  const digits = phoneSearchDigits(q);
  if (digits) parts.push(...phoneColumns.map(c => `${c}.ilike.%${digits}%`));
  return parts.join(',');
}
