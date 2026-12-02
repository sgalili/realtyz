export function parseBuyerBudget(value: unknown): { budget_min: number | null; budget_max: number | null; budget_range: string | null } | null {
  const clean = String(value ?? '').replace(/[,₪\s]/g, '').replace(/[–—]/g, '-');
  if (!clean) return { budget_min: null, budget_max: null, budget_range: null };
  if (!/^\d+(?:-\d+)?$/.test(clean)) return null;
  const parts = clean.split('-').map(Number);
  const first = parts[0];
  if (first === undefined || !Number.isFinite(first)) return null;
  const last = parts[1];
  if (last !== undefined && last < first) return null;
  return { budget_min: last === undefined ? null : first, budget_max: last ?? first, budget_range: last === undefined ? null : `${first}-${last}` };
}