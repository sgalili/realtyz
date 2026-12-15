// Global content edited by the super admin and read by every visitor (site_content table).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type SiteContentKey = 'tutorials' | 'welcome:brokers_only' | 'welcome:full_marketplace' | 'tutorial_video_requests';

export async function readSiteContent<T>(key: SiteContentKey): Promise<T | null> {
  const { data, error } = await (supabase as any).from('site_content').select('value').eq('key', key).maybeSingle();
  if (error) return null;
  return (data?.value ?? null) as T | null;
}

export function useSiteContent<T>(key: SiteContentKey) {
  return useQuery({ queryKey: ['site-content', key], queryFn: () => readSiteContent<T>(key), staleTime: 60_000 });
}

export function useSaveSiteContent() {
  const qc = useQueryClient();
  return async (key: SiteContentKey, value: unknown) => {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await (supabase as any).from('site_content').upsert({ key, value, updated_at: new Date().toISOString(), updated_by: auth.user?.id ?? null }, { onConflict: 'key' });
    if (error) throw new Error('השמירה נכשלה');
    qc.setQueryData(['site-content', key], value);
  };
}
