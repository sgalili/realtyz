import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole } from '@/hooks/useUserRole';
import { FUNCTIONS, MIGRATIONS } from '@/lib/deployManifest';

type Status = { migrations: string[]; functions: Record<string, string> } | 'no-tracker';

/** Super Admin only: true while the deploy page has something waiting to run in Lovable (a migration or a function). */
export function useDeployPending() {
  const { isSuperAdmin } = useUserRole();
  const status = useQuery({
    queryKey: ['super-admin-deploy-status'], enabled: isSuperAdmin, staleTime: 30_000, refetchInterval: 60_000, refetchOnWindowFocus: true,
    queryFn: async (): Promise<Status> => {
      const { data, error } = await (supabase.rpc as any)('super_admin_deploy_status');
      if (error) { if (error.code === 'PGRST202' || /does not exist|Could not find/i.test(error.message)) return 'no-tracker'; throw error; }
      return data as Exclude<Status, 'no-tracker'>;
    },
  });
  if (!isSuperAdmin || !status.data) return false;
  if (status.data === 'no-tracker') return true;
  const live = status.data;
  return MIGRATIONS.some(m => !live.migrations.includes(m.name)) || FUNCTIONS.some(f => live.functions[f.name] !== f.rev);
}

export const DEPLOY_PAGE = '/super-admin?section=deploy';

const APP_SOURCE = String(import.meta.env.VITE_APP_SOURCE ?? '');
const host = () => (typeof window === 'undefined' ? '' : window.location.hostname.toLowerCase());
const isPublishedHost = () => /^(www\.)?toraff\.co\.il$/.test(host());
const isLocalHost = () => /^(localhost|127\.0\.0\.1)$/.test(host());

/**
 * The published site reports the code it runs (any signed in visitor, once per load).
 * In the preview, the Super Admin learns that a publish is waiting when the preview code differs from the published code.
 */
export function usePublishPending(signedIn: boolean) {
  const { isSuperAdmin } = useUserRole();
  useQuery({
    queryKey: ['app-source-report', APP_SOURCE], enabled: signedIn && isPublishedHost() && /^[0-9a-f]{16}$/.test(APP_SOURCE), staleTime: Infinity, retry: false,
    queryFn: async () => { await (supabase.rpc as any)('report_app_source', { _host: host(), _source: APP_SOURCE }); return true; },
  });
  const published = useQuery({
    queryKey: ['app-source-published'], enabled: isSuperAdmin && !isPublishedHost() && !isLocalHost() && !!APP_SOURCE, staleTime: 60_000, refetchInterval: 120_000, retry: false,
    queryFn: async () => {
      const { data } = await (supabase.from as any)('app_source_reports').select('source').eq('host', 'toraff.co.il').maybeSingle();
      return (data?.source as string | undefined) ?? null;
    },
  });
  return !!published.data && published.data !== APP_SOURCE;
}
