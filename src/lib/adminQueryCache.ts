import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Keeps the Super Admin's lists (users, roles, balances and the rest of the "admin-" queries) in the browser,
 * so a page opens at once with the last data and refreshes quietly behind it. Cleared on sign out.
 */
const DB = 'toraff-admin-cache';
const STORE = 'queries';
const KEEP = (key: QueryKey) => typeof key[0] === 'string' && (key[0].startsWith('admin-') || key[0] === 'rita-window-nudge-status' || key[0] === 'welcome-whatsapp-status');
const MAX_AGE = 7 * 86_400_000;

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open(); if (!db) return undefined;
  return new Promise(resolve => {
    const t = db.transaction(STORE, mode); const req = run(t.objectStore(STORE));
    t.oncomplete = () => { resolve(req ? req.result : undefined); db.close(); };
    t.onerror = t.onabort = () => { resolve(undefined); db.close(); };
  });
}

export function clearAdminQueryCache() { void tx('readwrite', store => { store.clear(); }); }

export function installAdminQueryCache(client: QueryClient) {
  if (typeof window === 'undefined') return;
  // Restore: only where nothing fresher is already loaded; marked as old so the page still refreshes in the background.
  void tx<{ key: QueryKey; data: unknown; at: number }[]>('readonly', store => store.getAll() as IDBRequest<{ key: QueryKey; data: unknown; at: number }[]>).then(rows => {
    for (const row of rows ?? []) {
      if (!row?.key || Date.now() - row.at > MAX_AGE) continue;
      if (client.getQueryData(row.key) === undefined) client.setQueryData(row.key, row.data, { updatedAt: row.at });
    }
  });
  // Save each kept query when it loads, a moment later so bursts of updates write once.
  const timers = new Map<string, number>();
  client.getQueryCache().subscribe(event => {
    if (event.type !== 'updated' || event.action.type !== 'success' || !KEEP(event.query.queryKey)) return;
    const id = event.query.queryHash;
    window.clearTimeout(timers.get(id));
    timers.set(id, window.setTimeout(() => {
      timers.delete(id);
      const q = client.getQueryCache().get(id); if (!q || q.state.data === undefined) return;
      try { void tx('readwrite', store => { store.put({ key: q.queryKey, data: q.state.data, at: q.state.dataUpdatedAt }, id); }); } catch { /* not cloneable: skip */ }
    }, 800));
  });
}
