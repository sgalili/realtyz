import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';
import { fetchFoundListings } from '@/hooks/useFoundListings';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { applyRealLeadFilters } from '@/lib/realLeads';
import { countGroupedCampaignCards } from '@/lib/campaignCounts';
import { countConversationThreads } from '@/lib/inboxConversationCounts';
import { fetchSidebarCountSources, type SidebarCountSources } from '@/lib/sidebarCountSources';
import { campaignChannelOf, campaignHeaderCounts } from '@/lib/campaignChannels';

/** Exact, workspace-scoped totals shared by the sidebar and every blue hero. */
export function useSidebarCounts() {
  const { user } = useAuth();
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const queryKey = ['sidebar-counts', workspaceOwnerId ?? 'anon'];

  return useQuery({
    queryKey,
    enabled: !!user && !!workspaceOwnerId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    queryFn: async () => {
      const empty = { foundListings: 0, sellers: 0, buyers: 0, landlords: 0, renters: 0, clients: 0, sellerClients: 0, landlordClients: 0, leads: 0, listings: 0, chats: 0, deals: 0, campaigns: 0, tasks: 0, sharedListings: 0, invitations: 0, projects: 0, signatures: 0 };
      const { data, error } = await (supabase as any).rpc('get_sidebar_counts', { _ws: workspaceOwnerId });
      if (error || !data) throw error ?? new Error('inventory_counts_unavailable');

      const countRealLeads = async (kind?: 'buyer' | 'seller' | 'landlord' | 'renter') => {
        const query = applyRealLeadFilters((supabase.from('leads') as any)
          .select('id', { count: 'exact', head: true })
          .eq('workspace_owner_id', workspaceOwnerId));
        const scopedQuery = kind ? query.eq('lead_category', kind) : query;
        const { count, error: countError } = await scopedQuery;
        if (countError) throw countError;
        return count ?? 0;
      };
      const countListings = async (deal: 'sale' | 'rent') => {
        const { count, error: countError } = await (supabase.from('listings') as any)
          .select('id', { count: 'exact', head: true })
          .eq('workspace_owner_id', workspaceOwnerId)
          .eq('deal_type', deal)
          // Same rule as the properties list itself, so the menu, hero and page agree.
          .is('canonical_duplicate_of', null)
          .not('status', 'in', `(${TERMINAL_LISTING_STATUSES.join(',')})`);
        if (countError) throw countError;
        return count ?? 0;
      };

      // Each counter loads on its own: one failed request keeps its last value and never hides the others.
      const previous = queryClient.getQueryData<Record<string, any>>(queryKey);
      const base = data as Record<string, number>;
      const settled = await Promise.allSettled([
        countRealLeads('buyer'),
        countRealLeads('renter'),
        countListings('sale'),
        countListings('rent'),
        countRealLeads(),
        countRealLeads('seller'),
        countRealLeads('landlord'),
        (supabase.from('closing_documents') as any).select('id', { count: 'exact', head: true }).eq('workspace_owner_id', workspaceOwnerId)
          .then((result: { count: number | null; error: unknown }) => { if (result.error) throw result.error; return result.count ?? 0; }),
        fetchSidebarCountSources(workspaceOwnerId ?? ''),
        fetchFoundListings(workspaceOwnerId ?? ''),
      ] as const);
      const value = <T,>(index: number): T | undefined => {
        const result = settled[index];
        return result?.status === 'fulfilled' ? result.value as T : undefined;
      };
      const kept = (key: string): number => Number(previous?.[key] ?? base[key] ?? 0);
      const buyers = value<number>(0), renters = value<number>(1), sellers = value<number>(2), landlords = value<number>(3);
      const clients = value<number>(4), sellerClients = value<number>(5), landlordClients = value<number>(6), signatures = value<number>(7);
      const sources = value<SidebarCountSources>(8);
      const found = value<Awaited<ReturnType<typeof fetchFoundListings>>>(9) ?? null;

      let campaignPart: { campaigns: number; campaignChannels: unknown; campaignScheduled: Record<string, number> } | null = null;
      if (sources) {
        const campaignTotals = campaignHeaderCounts(sources.campaigns, Array.from({ length: sources.personalWaBatches }, (_, index) => ({ wa_batch: `batch-${index}` })), countGroupedCampaignCards);
        // Scheduled campaigns of each channel (not yet sent), one per launch.
        const scheduledKeys: Record<string, Set<string>> = {};
        for (const row of sources.campaigns) {
          if (!row.has_unsent) continue;
          const ch = campaignChannelOf(row.channel) ?? String(row.channel ?? '').toLowerCase();
          (scheduledKeys[ch] ??= new Set()).add(`${row.campaign_name}|${row.created_at}`);
        }
        campaignPart = {
          campaigns: campaignTotals.total,
          campaignChannels: campaignTotals.channels,
          campaignScheduled: Object.fromEntries(Object.entries(scheduledKeys).map(([k, v]) => [k, v.size])) as Record<string, number>,
        };
      }
      return {
        ...empty,
        ...base,
        sellers: sellers === undefined ? kept('sellers') : Math.max(0, sellers - (found?.sale ?? 0)),
        buyers: buyers ?? kept('buyers'),
        landlords: landlords === undefined ? kept('landlords') : Math.max(0, landlords - (found?.rent ?? 0)),
        foundListings: found?.total ?? 0,
        renters: renters ?? kept('renters'),
        clients: clients ?? kept('clients'),
        sellerClients: sellerClients ?? kept('sellerClients'),
        landlordClients: landlordClients ?? kept('landlordClients'),
        chats: sources ? countConversationThreads(sources.threads, sources.orphanPhones) : kept('chats'),
        campaigns: campaignPart?.campaigns ?? kept('campaigns'),
        campaignChannels: campaignPart?.campaignChannels ?? previous?.['campaignChannels'],
        campaignScheduled: campaignPart?.campaignScheduled ?? previous?.['campaignScheduled'] ?? {},
        signatures: signatures ?? kept('signatures'),
      };
    },
  });
}
