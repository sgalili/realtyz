import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole } from '@/hooks/useUserRole';
import { DEPLOY_TRACKER_MIGRATION, FUNCTIONS, MIGRATIONS } from '@/lib/deployManifest';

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

/** The deploy page remembers "I ran it in Lovable" here, and tells every open screen when it changes. */
export const DEPLOY_STEP_KEY = 'toraff:deploy-step';
export const DEPLOY_STEP_EVENT = 'toraff:deploy-step';
/** When the current run was marked as running, to turn the dot orange after 3 minutes. */
const readStepAt = () => { try { const v = JSON.parse(localStorage.getItem(DEPLOY_STEP_KEY) ?? 'null') as { step?: string; at?: number } | null; return v?.step === 'running' && typeof v.at === 'number' ? v.at : null; } catch { return null; } };
const readStepPrompt = () => { try { const v = JSON.parse(localStorage.getItem(DEPLOY_STEP_KEY) ?? 'null') as { prompt?: string; step?: string } | null; return v?.step === 'running' ? v.prompt ?? null : null; } catch { return null; } };

/**
 * The dot on the Super Admin shield: 'new' (red) while a run waits to be sent to Lovable,
 * 'running' (orange) from "I ran it" until the check confirms it, 'none' once everything is done.
 */
export function useDeployDot(): 'none' | 'new' | 'running' | 'overdue' {
  const { isSuperAdmin } = useUserRole();
  const pending = useDeployPending();
  const [runningPrompt, setRunningPrompt] = useState<string | null>(() => (typeof window === 'undefined' ? null : readStepPrompt()));
  useEffect(() => {
    const sync = () => setRunningPrompt(readStepPrompt());
    window.addEventListener(DEPLOY_STEP_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(DEPLOY_STEP_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  // A clock tick so the dot turns orange on its own once 3 minutes passed since "I ran it".
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!runningPrompt) return; const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t); }, [runningPrompt]);
  const status = useQuery<Status>({ queryKey: ['super-admin-deploy-status'], enabled: false });
  if (!isSuperAdmin || !pending) return 'none';
  const data = status.data;
  const live = data && data !== 'no-tracker' ? data : null;
  const migrations = data === 'no-tracker' ? [DEPLOY_TRACKER_MIGRATION] : live ? MIGRATIONS.map(m => m.name).filter(n => !live.migrations.includes(n)) : [];
  const functions = live ? FUNCTIONS.filter(f => live.functions[f.name] !== f.rev).map(f => f.name) : [];
  // While a run is going it stays green, also as parts of it finish one by one. Red only when something is pending
  // that the run in progress did not include (a new item arrived after "I ran it").
  if (!runningPrompt) return 'new';
  // Three minutes since "I ran it" and still pending: orange, whatever else arrived meanwhile.
  { const at = readStepAt(); if (at && now - at > 3 * 60_000) return 'overdue'; }
  if (!data) { const at = readStepAt(); return at && now - at > 3 * 60_000 ? 'overdue' : 'running'; }
  const notInRun = [...migrations, ...functions].some(n => !runningPrompt.includes(n));
  if (notInRun) return 'new';
  // Three minutes and still not done: orange, the run needs to be copied and run again.
  const at = readStepAt();
  return at && now - at > 3 * 60_000 ? 'overdue' : 'running';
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
