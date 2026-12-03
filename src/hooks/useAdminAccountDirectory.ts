import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useSuperAdminGate } from './useSuperAdminGate';
import { readAllPages } from '@/lib/readAllPages';

/** Account IDs, not import-history membership, define the directory. RLS remains authoritative. */
export function useAdminAccountDirectory() {
  const gate = useSuperAdminGate();
  const profiles = useQuery({ queryKey: ['admin-profiles', gate.uid], enabled: gate.enabled, staleTime: 30000, queryFn: () =>
    readAllPages((from, to) => supabase.from('profiles').select('*').order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(AbortSignal.timeout(15000))) });
  const roles = useQuery({ queryKey: ['admin-all-roles', gate.uid], enabled: gate.enabled, staleTime: 30000, queryFn: () =>
    readAllPages((from, to) => supabase.from('user_roles').select('user_id,role').order('user_id').order('role').range(from, to).abortSignal(AbortSignal.timeout(15000))) });
  const ids = (profiles.data ?? []).map(p => p.id);
  const agencies = useQuery({ queryKey: ['admin-agency-identities', gate.uid, ids], enabled: gate.enabled && ids.length > 0, staleTime: 30000, queryFn: async () => {
    const entries: { user_id: string; agency_name: string | null; agency_logo_url: string | null }[] = [];
    for (let from = 0; from < ids.length; from += 500) {
      const { data, error } = await supabase.rpc('super_admin_agency_identities', { _user_ids: ids.slice(from, from + 500) }).abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      entries.push(...(data ?? []));
    }
    return Object.fromEntries(entries.map(row => [row.user_id, row]));
  } });
  return { profiles, roles, agencies };
}