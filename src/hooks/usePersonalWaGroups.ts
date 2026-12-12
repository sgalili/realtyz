import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { personalWaRecipientKey } from '@/lib/personalWhatsAppEntryPolicy';
import { readPersonalWaSnapshot, writePersonalWaSnapshot } from '@/lib/personalWaSnapshots';
import { mergePersonalWaRecipients } from '@/lib/personalWaRecipients';

export type PersonalWaGroup = { id: string; name: string; archived?: boolean; photo?: string | null };
export function personalWaGroupsStorageKey(workspace: string, user: string, instance: string) {
  return `toraff:personal-wa-groups:${user}:${workspace}:${instance}`;
}
export function readSavedPersonalWaGroups(storage: Pick<Storage, 'getItem'>, key: string): PersonalWaGroup[] | undefined {
  try {
    const rows: unknown = JSON.parse(storage.getItem(key) ?? 'null');
    if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === 'string' && typeof row.name === 'string')) return undefined;
    return rows.map(row => ({ id: row.id, name: row.name, ...(typeof row.photo === 'string' ? { photo: row.photo } : {}), ...(typeof row.archived === 'boolean' ? { archived: row.archived } : {}) }));
  } catch { return undefined; }
}

/** Hydrate even a query previously created without data before enabling its first read. */
export function usePersonalWaGroups({ workspace, user, instance, enabled, read, backgroundSync = false }: {
  workspace: string; user: string | undefined; instance: string | null | undefined;
  enabled: boolean; read: () => Promise<PersonalWaGroup[]>; backgroundSync?: boolean;
}) {
  const client = useQueryClient();
  const queryKey = personalWaRecipientKey('groups', workspace, user, instance);
  const storageKey = user && instance ? personalWaGroupsStorageKey(workspace, user, instance) : null;
  const [hydrated, setHydrated] = useState<string | null>(null);
  useEffect(() => {
    if (!storageKey || !user || !instance) return;
    // The legacy cache is owner-scoped. Never borrow it in another user's workspace.
    let storage: Storage;
    try { storage = window.localStorage; } catch { setHydrated(storageKey); return; }
    const saved = readSavedPersonalWaGroups(storage, storageKey) ?? (workspace === user ? readSavedPersonalWaGroups(storage, `toraff:personal-wa-groups:${workspace}:${instance}`) : undefined);
    if (client.getQueryData(queryKey) === undefined && saved !== undefined) client.setQueryData(queryKey, saved);
    // Nothing on this device yet: the saved cloud copy shows right away while the live list refreshes.
    if (saved === undefined) void readPersonalWaSnapshot('groups', workspace, user, instance).then(rows => { if (rows && client.getQueryData(queryKey) === undefined) client.setQueryData(queryKey, rows); });
    setHydrated(storageKey);
    const changed = (event: StorageEvent) => {
      if (event.storageArea !== storage || event.key !== storageKey) return;
      const next = readSavedPersonalWaGroups(storage, storageKey);
      if (next !== undefined && JSON.stringify(client.getQueryData(queryKey)) !== JSON.stringify(next)) client.setQueryData(queryKey, next);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [client, storageKey, workspace, user, instance]);
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const rows = mergePersonalWaRecipients(await read(), client.getQueryData<PersonalWaGroup[]>(queryKey));
      writePersonalWaSnapshot('groups', workspace, user, instance, rows);
      if (storageKey) {
        try { const value = JSON.stringify(rows); if (localStorage.getItem(storageKey) !== value) localStorage.setItem(storageKey, value); } catch { /* The displayed query remains available if device storage is full. */ }
      }
      return rows;
    },
    enabled: enabled && storageKey !== null && hydrated === storageKey,
    staleTime: backgroundSync ? 0 : Infinity, refetchOnMount: backgroundSync ? 'always' : false, refetchOnWindowFocus: false, refetchOnReconnect: false,
    retry: 1, retryDelay: 3000,
  });
  return query;
}