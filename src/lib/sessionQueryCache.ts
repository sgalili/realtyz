import type { QueryClient } from '@tanstack/react-query';

/** Tab-scoped snapshot of selected Super Admin query results so re-entry renders instantly; queries still refetch in the background. */
const STORE = 'toraff-admin-import-cache-v1';
const MAX_AGE = 12 * 60 * 60 * 1000;

const replacer = (_k: string, v: unknown) => v instanceof Map ? { __map: [...v.entries()] } : v instanceof Set ? { __set: [...v] } : v;
const reviver = (_k: string, v: unknown) => {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o['__map'])) return new Map(o['__map'] as [unknown, unknown][]);
    if (Array.isArray(o['__set'])) return new Set(o['__set'] as unknown[]);
  }
  return v;
};

type Entry = { key: unknown[]; data: unknown; at: number };

export function hydrateSessionQueries(qc: QueryClient, uid: string | null) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const raw = window.sessionStorage.getItem(STORE);
    if (!raw) return;
    const parsed = JSON.parse(raw, reviver) as { uid: string; entries: Entry[] };
    if (parsed.uid !== uid) { window.sessionStorage.removeItem(STORE); return; }
    for (const e of parsed.entries) {
      if (Date.now() - e.at > MAX_AGE || qc.getQueryData(e.key) !== undefined) continue;
      // Old updatedAt keeps the data stale, so mounted queries refresh it in the background.
      qc.setQueryData(e.key, e.data, { updatedAt: e.at });
    }
  } catch { window.sessionStorage.removeItem(STORE); }
}

export function persistSessionQueries(qc: QueryClient, uid: string | null, prefixes: readonly string[]) {
  if (typeof window === 'undefined' || !uid) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    const entries: Entry[] = qc.getQueryCache().getAll()
      .filter(q => q.state.status === 'success' && q.state.data !== undefined && prefixes.includes(String(q.queryKey[0])))
      .map(q => ({ key: q.queryKey as unknown[], data: q.state.data, at: q.state.dataUpdatedAt }));
    try { window.sessionStorage.setItem(STORE, JSON.stringify({ uid, entries }, replacer)); } catch { /* quota: skip snapshot */ }
  };
  const unsub = qc.getQueryCache().subscribe(ev => {
    if (ev.type !== 'updated' || ev.query.state.status !== 'success' || ev.query.state.data === undefined || !prefixes.includes(String(ev.query.queryKey[0]))) return;
    clearTimeout(timer); timer = setTimeout(save, 800);
  });
  return () => { clearTimeout(timer); unsub(); };
}

export function clearSessionQueries() { if (typeof window !== 'undefined') window.sessionStorage.removeItem(STORE); }
