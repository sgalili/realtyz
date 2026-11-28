import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useSuperAdminGate } from './useSuperAdminGate';

export type AccountNote = { user_id: string; note: string; completed: boolean };
export const accountNotesKey = ['admin-account-notes'];
export function useAdminAccountNotes() {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: [...accountNotesKey, gate.uid], enabled: gate.enabled, staleTime: 30000, queryFn: async () => {
    const rows: AccountNote[] = [];
    for (let from = 0; ; from += 500) {
      const { data, error } = await supabase.from('admin_account_notes').select('user_id,note,completed').order('user_id').range(from, from + 499);
      if (error) throw error;
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < 500) break;
    }
    return new Map(rows.map(row => [row.user_id, row]));
  } });
}