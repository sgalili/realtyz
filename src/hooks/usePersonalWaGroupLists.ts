import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type PersonalWaGroupList = { id: string; name: string; group_ids: string[] };

/** Saved group lists of one WhatsApp account; before the table exists the list is simply empty. */
export function usePersonalWaGroupLists(workspace: string | undefined, instance: string | undefined) {
  const client = useQueryClient();
  const key = ['personal-wa-group-lists', workspace, instance];
  const query = useQuery({
    queryKey: key, enabled: !!workspace && !!instance, staleTime: 60_000, retry: false,
    queryFn: async (): Promise<PersonalWaGroupList[]> => {
      const { data, error } = await (supabase as any).from('personal_wa_group_lists').select('id,name,group_ids').eq('workspace_owner_id', workspace).eq('instance_id', instance).order('name');
      if (error) return [];
      return (data ?? []) as PersonalWaGroupList[];
    },
  });
  const save = async (name: string, groupIds: string[]) => {
    const { error } = await (supabase as any).from('personal_wa_group_lists').insert({ workspace_owner_id: workspace, instance_id: instance, name: name.trim().slice(0, 60), group_ids: groupIds });
    if (error) throw new Error('שמירת הרשימה נכשלה');
    await client.invalidateQueries({ queryKey: key });
  };
  const remove = async (id: string) => {
    const { error } = await (supabase as any).from('personal_wa_group_lists').delete().eq('id', id).eq('workspace_owner_id', workspace);
    if (error) throw new Error('מחיקת הרשימה נכשלה');
    await client.invalidateQueries({ queryKey: key });
  };
  /** Replaces the groups of a saved list (moving marked groups in, or taking them out). */
  const setGroups = async (id: string, groupIds: string[]) => {
    const { error } = await (supabase as any).from('personal_wa_group_lists').update({ group_ids: [...new Set(groupIds)], updated_at: new Date().toISOString() }).eq('id', id).eq('workspace_owner_id', workspace);
    if (error) throw new Error('עדכון הרשימה נכשל');
    await client.invalidateQueries({ queryKey: key });
  };
  return { lists: query.data ?? [], loaded: query.isFetched || !workspace || !instance, save, remove, setGroups };
}
