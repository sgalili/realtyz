import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { getBuyerSearches } from '@/lib/buyerSearch.functions';
import { supabase } from '@/integrations/supabase/client';

export function useBuyerSearch(leadId?: string) {
  const { user } = useAuth();
  const { isDemoMode } = useDemoMode();
  const publicWorkspace = usePublicWorkspace();
  const workspaceId = useActiveWorkspaceOwnerId();
  const brokersOnly = useBrokersOnly();
  const read = useServerFn(getBuyerSearches);
  return useQuery({
    queryKey:['buyer-search',user?.id,workspaceId,leadId ?? 'recent'],
    enabled:!!user && !!workspaceId && brokersOnly && !isDemoMode,
    queryFn:async () => {
      if (!workspaceId) return [];
      // The demo workspace reads its simulated finished searches; nothing runs.
      if (publicWorkspace) { let q = (supabase as any).from('buyer_search_jobs').select('*').eq('workspace_owner_id',workspaceId).order('created_at',{ ascending:false }); if (leadId) q = q.eq('lead_id',leadId); const r = await q; return (r.data ?? []) as Awaited<ReturnType<typeof read>>; }
      return read({ data:{ workspaceId,...(leadId ? { leadId } : {}) } });
    },
    staleTime: 10_000,
    refetchInterval:query => query.state.data?.some(job => ['queued','searching'].includes(job.status)) ? 2000 : 30000,
    refetchIntervalInBackground:false,
    retry:1,
  });
}