import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabaseClient';

/** Timeline event counts per lead, matching the card's full timeline sources; refreshes like the timeline itself. */
export function useLeadTimelineCounts(leadIds: string[]) {
  const ids = [...new Set(leadIds.filter(Boolean))].sort();
  return useQuery({
    queryKey: ['lead-timeline-counts', ids.join(',')],
    enabled: ids.length > 0,
    staleTime: 15_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const map: Record<string, number> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await (supabase as any).rpc('lead_timeline_counts', { _lead_ids: ids.slice(i, i + 200) });
        if (error) throw error;
        for (const r of (data ?? []) as Array<{ lead_id: string; events: number }>) map[r.lead_id] = r.events;
      }
      return map;
    },
  });
}
