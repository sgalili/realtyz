import { supabase } from '@/integrations/supabase/client';

export type PersonalWaSnapshotRow = { id: string; name: string; photo?: string | null; archived?: boolean };
type Kind = 'contacts' | 'groups';

/** Saved list for the signed-in owner's own instance; empty or unavailable returns undefined so the live read still runs. */
export async function readPersonalWaSnapshot(kind: Kind, workspace: string, user: string, instance: string): Promise<PersonalWaSnapshotRow[] | undefined> {
  if (workspace !== user) return undefined;
  const { data, error } = await supabase.from('personal_wa_recipient_snapshots').select('rows').eq('user_id', user).eq('workspace_owner_id', workspace).eq('instance_id', instance).eq('kind', kind).maybeSingle();
  if (error || !data || !Array.isArray(data.rows)) return undefined;
  const rows = (data.rows as unknown[]).filter((row): row is PersonalWaSnapshotRow => !!row && typeof row === 'object' && typeof (row as PersonalWaSnapshotRow).id === 'string' && typeof (row as PersonalWaSnapshotRow).name === 'string');
  return rows.length ? rows : undefined;
}

/** Saves a non-empty live list in the background; failures never affect the screen. */
export function writePersonalWaSnapshot(kind: Kind, workspace: string, user: string | undefined, instance: string | null | undefined, rows: PersonalWaSnapshotRow[]) {
  if (!user || !instance || workspace !== user || !rows.length) return;
  void supabase.from('personal_wa_recipient_snapshots').upsert({ user_id: user, workspace_owner_id: workspace, instance_id: instance, kind, rows: rows.map(row => ({ id: row.id, name: row.name, photo: row.photo ?? null, archived: row.archived ?? false })), updated_at: new Date().toISOString() }).then(() => undefined, () => undefined);
}
