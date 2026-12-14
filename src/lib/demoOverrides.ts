/**
 * Super admin edits inside the public demo workspace.
 * The demo is fictional data built in the browser; a super admin's inserts, updates and deletes
 * are applied to it and saved to public.demo_workspace_rows, so every visitor sees them.
 * Everyone else stays read only: their mutations are refused before reaching any table.
 */
import type { DemoRow } from './publicWorkspaceData';

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export type DemoOverrideRow = { table_name: string; row_id: string; data: DemoRow; deleted: boolean };
export type DemoEditor = { persist: (table: string, row: DemoRow, deleted: boolean) => void };
type Fetch = typeof fetch;

const headers = (token?: string) => ({ apikey: KEY, Authorization: `Bearer ${token ?? KEY}`, 'Content-Type': 'application/json' });

export async function loadDemoOverrides(doFetch: Fetch, role: string): Promise<DemoOverrideRow[]> {
  if (!URL_BASE || !KEY) return [];
  try {
    const res = await doFetch(`${URL_BASE}/rest/v1/demo_workspace_rows?select=table_name,row_id,data,deleted&demo_role=eq.${encodeURIComponent(role)}&order=updated_at.asc`, { headers: headers() });
    return res.ok ? await res.json() : [];
  } catch { return []; }
}

/** Applies saved edits in order: a deleted row disappears, any other row replaces or joins its table. */
export function applyDemoOverrides(tables: Record<string, DemoRow[]>, rows: DemoOverrideRow[]) {
  for (const o of rows) {
    const list = (tables[o.table_name] ??= []);
    const at = list.findIndex(r => String(r.id) === o.row_id);
    if (o.deleted) { if (at >= 0) list.splice(at, 1); continue; }
    if (at >= 0) list[at] = { ...list[at], ...o.data }; else list.unshift({ ...o.data, id: o.data.id ?? o.row_id });
  }
}

/** A real super admin session (read before the demo transport replaces auth) unlocks saving. */
export async function resolveDemoEditor(doFetch: Fetch, session: Promise<{ data: { session: { access_token: string; user: { id: string } } | null } }>, role: string): Promise<DemoEditor | null> {
  try {
    const current = (await session)?.data?.session;
    if (!current || !URL_BASE) return null;
    const res = await doFetch(`${URL_BASE}/rest/v1/rpc/has_role`, { method: 'POST', headers: headers(current.access_token), body: JSON.stringify({ _user_id: current.user.id, _role: 'super_admin' }) });
    if (!res.ok || (await res.json()) !== true) return null;
    const token = current.access_token;
    return {
      persist: (table, row, deleted) => {
        const body = { demo_role: role, table_name: table, row_id: String(row.id), data: row, deleted, updated_at: new Date().toISOString() };
        void doFetch(`${URL_BASE}/rest/v1/demo_workspace_rows?on_conflict=demo_role,table_name,row_id`, { method: 'POST', headers: { ...headers(token), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body) }).catch(() => undefined);
      },
    };
  } catch { return null; }
}

/** Runs an insert, upsert, update or delete on the in-memory demo table and returns the affected rows. */
export function applyDemoMutation(list: DemoRow[], kind: string, value: DemoRow | DemoRow[] | undefined, matched: DemoRow[]): { affected: DemoRow[]; removed: DemoRow[] } {
  const now = new Date().toISOString();
  if (kind === 'insert' || kind === 'upsert') {
    const items = (Array.isArray(value) ? value : [value ?? {}]).map(v => ({ created_at: now, ...v, id: v.id ?? crypto.randomUUID(), updated_at: now }));
    for (const item of items) {
      const at = list.findIndex(r => String(r.id) === String(item.id));
      if (at >= 0) list[at] = { ...list[at], ...item }; else list.unshift(item);
    }
    return { affected: items.map(i => list.find(r => String(r.id) === String(i.id)) ?? i), removed: [] };
  }
  if (kind === 'update') {
    const ids = new Set(matched.map(r => String(r.id)));
    const affected: DemoRow[] = [];
    list.forEach((r, i) => { if (ids.has(String(r.id))) { list[i] = { ...r, ...(value as DemoRow), updated_at: now }; affected.push(list[i]); } });
    return { affected, removed: [] };
  }
  const ids = new Set(matched.map(r => String(r.id)));
  const removed = list.filter(r => ids.has(String(r.id)));
  for (let i = list.length - 1; i >= 0; i--) if (ids.has(String(list[i].id))) list.splice(i, 1);
  return { affected: removed, removed };
}
