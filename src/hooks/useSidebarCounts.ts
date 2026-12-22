import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';
import { fetchFoundListings } from '@/hooks/useFoundListings';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { applyRealLeadFilters } from '@/lib/realLeads';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { countPersistedCampaignCards, type CampaignCountRow } from '@/lib/campaignCounts';
import { fetchWorkspaceConversationCount } from '@/lib/inboxConversationCounts';
import { campaignChannelOf, campaignHeaderCounts } from '@/lib/campaignChannels';

/** Exact, workspace-scoped totals shared by the sidebar and every blue hero. */
export function useSidebarCounts() {
  const { user } = useAuth();
  const workspaceOwnerId = useActiveWorkspaceOwnerId();

  return useQuery({
    queryKey: ['sidebar-counts', workspaceOwnerId ?? 'anon'],
    enabled: !!user && !!workspaceOwnerId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 20_000,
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

      const [buyers, renters, sellers, landlords, clients, sellerClients, landlordClients, signaturesResult, campaignRows, chats, personalWaRows] = await Promise.all([
        countRealLeads('buyer'),
        countRealLeads('renter'),
        countListings('sale'),
        countListings('rent'),
        countRealLeads(),
        countRealLeads('seller'),
        countRealLeads('landlord'),
        (supabase.from('closing_documents') as any).select('id', { count: 'exact', head: true }).eq('workspace_owner_id', workspaceOwnerId),
        fetchAllPages<CampaignCountRow>((from, to) => (supabase.from('campaign_logs') as any)
          .select('id,campaign_name,channel,created_at,status,series_id,group_ids')
          .eq('workspace_owner_id', workspaceOwnerId)
          .eq('is_archived', false)
          .order('created_at', { ascending: false })
          .range(from, to)),
        fetchWorkspaceConversationCount(workspaceOwnerId ?? ''),
        // Personal WhatsApp launches live in the queue, not in campaign_logs.
        fetchAllPages<{ wa_batch: string | null }>((from, to) => (supabase.from('campaign_activity_queue') as any)
          .select('wa_batch:payload->>wa_batch')
          .eq('workspace_owner_id', workspaceOwnerId)
          .not('wa_instance_id', 'is', null)
          .order('created_at', { ascending: false })
          .range(from, to)).catch(() => [] as { wa_batch: string | null }[]),
      ]);
      const found = await fetchFoundListings(workspaceOwnerId ?? '').catch(() => null);
      const campaignTotals = campaignHeaderCounts(campaignRows, personalWaRows, countPersistedCampaignCards);
      // Scheduled campaigns of each channel (not yet sent), one per launch.
      const scheduledKeys: Record<string, Set<string>> = {};
      for (const row of campaignRows) {
        if (!['scheduled', 'pending', 'queued'].includes(String(row.status ?? '').toLowerCase())) continue;
        const ch = campaignChannelOf(row.channel) ?? String(row.channel ?? '').toLowerCase();
        (scheduledKeys[ch] ??= new Set()).add(`${row.campaign_name}|${row.created_at}`);
      }
      const campaignScheduled = Object.fromEntries(Object.entries(scheduledKeys).map(([k, v]) => [k, v.size])) as Record<string, number>;
      if (signaturesResult.error) throw signaturesResult.error;
      return {
        ...empty,
        ...(data as Record<string, number>),
        sellers: Math.max(0, sellers - (found?.sale ?? 0)),
        buyers,
        landlords: Math.max(0, landlords - (found?.rent ?? 0)),
        foundListings: found?.total ?? 0,
        renters,
        clients,
        sellerClients,
        landlordClients,
        chats,
        campaigns: campaignTotals.total,
        campaignChannels: campaignTotals.channels,
        campaignScheduled,
        signatures: signaturesResult.count ?? 0,
      };
    },
  });
}
