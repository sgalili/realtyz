import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';

/**
 * Returns live row counts for sidebar nav badges.
 * RLS already scopes results to the current workspace/user, so plain
 * `head + count: 'exact'` queries are workspace-isolated by design.
 */
export function useSidebarCounts() {
  const { user } = useAuth();
  const workspaceOwnerId = useActiveWorkspaceOwnerId();

  return useQuery({
    queryKey: ['sidebar-counts', workspaceOwnerId ?? 'anon'],
    enabled: !!user && !!workspaceOwnerId,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
    queryFn: async () => {
      // One workspace-authorized server aggregation instead of nine client reads.
      const empty = { sellers: 0, buyers: 0, landlords: 0, renters: 0, leads: 0, listings: 0, chats: 0, deals: 0, campaigns: 0, tasks: 0, sharedListings: 0, invitations: 0, projects: 0, signatures: 0 };
      const { data, error } = await (supabase as any).rpc('get_sidebar_counts', { _ws: workspaceOwnerId });
      if (error || !data) throw error ?? new Error('inventory_counts_unavailable');
      // Per client-type totals for the four isolated client pages.
      const kinds = ['seller', 'buyer', 'landlord', 'renter'] as const;
      const kindCounts = await Promise.all(kinds.map(async (kind) => {
        const { count } = await (supabase.from('leads') as any).select('id', { count: 'exact', head: true })
          .eq('workspace_owner_id', workspaceOwnerId).eq('is_demo', false).eq('lead_category', kind);
        return count ?? 0;
      }));
      const [, buyers = 0, , renters = 0] = kindCounts;
      // Sellers/landlords pages list the workspace's sale/rent properties first, so their counts are property counts.
      const [sellers = 0, landlords = 0] = await Promise.all((['sale', 'rent'] as const).map(async (deal) => {
        const { count } = await (supabase.from('listings') as any).select('id', { count: 'exact', head: true })
          .eq('workspace_owner_id', workspaceOwnerId).eq('deal_type', deal).neq('status', 'discarded');
        return count ?? 0;
      }));
      const { count: signatures } = await (supabase.from('closing_documents') as any).select('id', { count: 'exact', head: true }).eq('workspace_owner_id', workspaceOwnerId);
      return { ...empty, ...(data as Record<string, number>), sellers, buyers, landlords, renters, signatures: signatures ?? 0 };
    },
  });
}
