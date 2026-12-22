import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';

export type FoundListings = { ids: Set<string>; sale: number; rent: number; total: number };

/**
 * "נכסים שמצאתי": Yad2 ads the broker imported that no seller or landlord owns
 * (flats they saw, or kept for buyers). They live apart from the office's own sale and rent properties.
 */
export function useFoundListings() {
  const ws = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['found-listings', ws],
    enabled: !!ws,
    staleTime: 30_000,
    queryFn: () => fetchFoundListings(ws as string),
  });
}

export async function fetchFoundListings(ws: string): Promise<FoundListings> {
      const rows: { id: string; deal_type: string | null; features: Record<string, unknown> | null }[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await (supabase.from('listings') as any)
          .select('id,deal_type,features')
          .eq('workspace_owner_id', ws)
          .ilike('source', '%yad2%')
          .is('extracted_from_lead_id', null)
          .is('canonical_duplicate_of', null)
          .not('status', 'in', `(${TERMINAL_LISTING_STATUSES.join(',')})`)
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...((data ?? []) as typeof rows));
        if (!data || data.length < 1000) break;
      }
      const owned = new Set<string>();
      for (let i = 0; i < rows.length; i += 200) {
        const { data } = await (supabase.from('lead_listings') as any).select('listing_id').in('listing_id', rows.slice(i, i + 200).map(r => r.id)).neq('relation', 'matched');
        ((data ?? []) as { listing_id: string }[]).forEach(r => owned.add(r.listing_id));
      }
      // An ad imported as the office's own sale or rent property is never "found".
      const found = rows.filter(r => !owned.has(r.id) && r.features?.office_listing !== true);
      return { ids: new Set(found.map(r => r.id)), sale: found.filter(r => r.deal_type !== 'rent').length, rent: found.filter(r => r.deal_type === 'rent').length, total: found.length };
}
