import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { setInventoryBrokersOnly } from '@/lib/inventoryCollection';

export type PlatformMode = 'brokers_only' | 'full_marketplace';

const MODE_CACHE_KEY = 'toraff-platform-mode';
function cachedMode(): PlatformMode {
  try { if (typeof window !== 'undefined' && window.localStorage.getItem(MODE_CACHE_KEY) === 'full_marketplace') return 'full_marketplace'; } catch { /* storage blocked */ }
  return 'brokers_only';
}

export function usePlatformMode() {
  return useQuery({
    queryKey: ['platform-mode'],
    queryFn: async (): Promise<PlatformMode> => {
      const { data: rows, error } = await (supabase as any).rpc('get_public_platform_settings').abortSignal(AbortSignal.timeout(15_000));
      if (error) throw error;
      const data = rows?.[0];
      const mode = (data?.platform_mode as PlatformMode) ?? 'brokers_only';
      setInventoryBrokersOnly(mode !== 'full_marketplace');
      try { window.localStorage.setItem(MODE_CACHE_KEY, mode); } catch { /* storage blocked */ }
      return mode;
    },
    // Render at once with the last known mode (or the default) and correct it when the server answers:
    // search engine renderers that never get the answer must still see the homepage, not a loader.
    placeholderData: cachedMode,
    staleTime: 60_000,
  });
}

/** True while the platform runs as a brokers-only SaaS (also while the setting loads, since it is the default). */
export function useBrokersOnly() {
  const { data } = usePlatformMode();
  return data !== 'full_marketplace';
}
