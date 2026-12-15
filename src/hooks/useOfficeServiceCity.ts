import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { officeServiceCity } from '@/lib/officeServiceCity';

/** The workspace's service city (first service area, else the office city), used when a client card names no city. */
export function useOfficeServiceCity(workspaceId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ['office-service-city', workspaceId],
    enabled: !!workspaceId && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [profile, office] = await Promise.all([
        (supabase as any).from('profiles').select('service_areas').eq('id', workspaceId).maybeSingle(),
        (supabase as any).from('white_label_settings').select('office_city').eq('user_id', workspaceId).maybeSingle(),
      ]);
      return officeServiceCity(profile.data?.service_areas, office.data?.office_city);
    },
  });
}
