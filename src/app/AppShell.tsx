/**
 * The application provider tree, moved from the former src/App.tsx. The
 * <Routes> block became <Outlet />; every provider, global host and the
 * view-only demo runtime keep their original nesting order.
 */
import * as React from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Outlet, useRouter } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Suspense } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { PlatformMetadata } from '@/components/PlatformMetadata';
import { PublicWorkspaceProvider, InitialDemoWorkspaceChoice, publicWorkspaceRoute } from '@/components/demo/PublicWorkspaceProvider';
import { DEMO_STAY_KEY } from '@/components/admin/DemoRoleSwitcher';
import { installPublicWorkspaceTransport } from '@/lib/publicWorkspaceTransport';
import type { RotatingMessage } from '@/lib/rotatingMessages';
import { BrokerDemoRouteGate } from '@/components/demo/BrokerDemoRouteGate';
import { InventoryComingSoonHost } from '@/components/InventoryCollection';
import { CreditRateSync } from '@/hooks/useCreditRate';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider } from '@/hooks/useAuth';
import { BulkModeRunner } from '@/components/admin/users/bulkModeJob';
import { DemoViewBar } from '@/components/demo/DemoViewBar';
import { PersonalLanguageProvider } from '@/i18n/personalLanguage';
import { WhiteLabelProvider } from '@/hooks/useWhiteLabel';
import { PendingMessageResume } from '@/components/community/SendProfileMessage';
import { SocialDraftChargeDialog } from '@/components/campaigns/SocialDraftChargeDialog';
import { InactiveYad2ImportDialog } from '@/components/properties/InactiveYad2ImportDialog';
import { AppFooter } from '@/components/AppFooter';
import { FaqHost } from '@/components/faq/FaqDialog';
import { DemoModeProvider } from '@/hooks/useDemoMode';
import { ElectionTypeProvider } from '@/hooks/useElectionType';
import { MandateProvider } from '@/hooks/useMandate';
import { WorkspaceProvider } from '@/hooks/useWorkspace';
import { ReferralCapture } from '@/components/referrals/ReferralCapture';
import { WorkspaceSelectorModal } from '@/components/workspace/WorkspaceSelectorModal';
import { RouteScrollRestoration } from '@/components/navigation/RouteScrollRestoration';
import { FullPageLoading as RealtyzLoader } from '@/components/ui/full-page-loading';
import { CreditsUpgradeDialog } from '@/components/billing/CreditsUpgradeDialog';
import type { PlatformMode } from '@/hooks/usePlatformMode';
import { PostSignupWelcome } from '@/components/onboarding/PostSignupWelcome';
import { ImportedLicenseGate } from '@/components/onboarding/ImportedLicenseGate';
import { AccessibilityEffects } from '@/components/accessibility/AccessibilityEffects';
import { PageLoader, AdminBrokerFirstEntry, WorkspaceScope, AccountPageLoading, EarningsFeedback } from '@/app/AppRoutes';
import { BootGate } from '@/app/BootGate';
import { RitaCallUpdates } from '@/components/dealroom/RitaCallUpdates';
import { BuyerSearchProgress } from '@/components/leads/BuyerSearchProgress';

/** Shows the syncing toast while any query has been fetching for over 3 seconds. */
function useSlowQueryToast(queryClient: QueryClient) {
  React.useEffect(() => {
    let slowQueryTimer: ReturnType<typeof setTimeout> | undefined;
    let syncToastId: string | number | undefined;
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return;
      if (event.query.state.fetchStatus === 'fetching') {
        if (!slowQueryTimer) {
          slowQueryTimer = setTimeout(() => {
            syncToastId = toast.loading('מסנכרן נתונים...', { id: 'sync-toast', duration: Infinity });
          }, 3000);
        }
      } else {
        if (slowQueryTimer) { clearTimeout(slowQueryTimer); slowQueryTimer = undefined; }
        if (syncToastId) { toast.dismiss('sync-toast'); syncToastId = undefined; }
      }
    });
    return () => { unsubscribe(); if (slowQueryTimer) clearTimeout(slowQueryTimer); };
  }, [queryClient]);
}

// The only live read permitted before the isolated demo mounts is this public, two-field
// setting. Bound before the demo transport can replace window.fetch.
const demoSettingsFetch: typeof fetch | undefined = typeof window !== 'undefined' ? window.fetch.bind(window) : undefined;

export function AppShell({ queryClient }: { queryClient: QueryClient }) {
  return <BootGate><AppTree queryClient={queryClient} /></BootGate>;
}

function AppTree({ queryClient }: { queryClient: QueryClient }) {
  const router = useRouter();
  useSlowQueryToast(queryClient);
  const [route, setRoute] = React.useState(() => publicWorkspaceRoute(window.location.pathname));
  const [demoPlatformMode, setDemoPlatformMode] = React.useState<PlatformMode | null>(null);
  const [demoGuestMessages, setDemoGuestMessages] = React.useState<RotatingMessage[]>([]);
  React.useEffect(() => {
    if (!route || demoPlatformMode) return;
    let alive = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    const publicFetch = demoSettingsFetch ?? window.fetch;
    const guestMessages = publicFetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rotating_messages?select=id,role_key,message_text,action_path,sort_order,is_active&role_key=eq.guest&is_active=eq.true&order=sort_order.asc&limit=30`, { headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY }, signal: controller.signal }).then(async r => r.ok ? await r.json() as RotatingMessage[] : []).catch(() => [] as RotatingMessage[]);
    const modeRequest = publicFetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_public_platform_settings`, {
      method: 'POST', headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: '{}', signal: controller.signal,
    }).then(async response => { if (!response.ok) throw new Error('mode_unavailable'); const rows = await response.json(); return rows?.[0]?.platform_mode === 'full_marketplace' ? 'full_marketplace' as const : 'brokers_only' as const; })
      .catch(() => 'brokers_only' as const);
    void Promise.all([modeRequest, guestMessages]).then(([mode,messages]) => { if (alive) { setDemoGuestMessages(messages); setDemoPlatformMode(mode); } })
      .finally(() => window.clearTimeout(timeout));
    return () => { alive = false; controller.abort(); window.clearTimeout(timeout); };
  }, [route?.base, demoPlatformMode]);
  React.useEffect(() => {
    // A super admin inside a demo workspace stays there: back or a stray address outside /demo returns to the last demo page until an explicit exit.
    const stayInDemo = () => {
      let stay: string | null = null;
      try { stay = window.sessionStorage.getItem(DEMO_STAY_KEY); } catch { /* ignore */ }
      if (!stay) return false;
      if (publicWorkspaceRoute(window.location.pathname)) { try { window.sessionStorage.setItem(DEMO_STAY_KEY, `${window.location.pathname}${window.location.search}`); } catch { /* ignore */ } return false; }
      window.history.pushState(null, '', stay);
      return true;
    };
    const sync = () => { const returned = stayInDemo(); setRoute(previous => { const next = publicWorkspaceRoute(window.location.pathname); return next?.base === previous?.base ? previous : next; }); if (returned) router.history.replace(`${window.location.pathname}${window.location.search}${window.location.hash}`); };
    sync();
    // Demo role switches write the address bar directly; let the router re-read it.
    const roleSwitch = () => { sync(); router.history.replace(`${window.location.pathname}${window.location.search}${window.location.hash}`); };
    window.addEventListener('toraff:public-demo-role', roleSwitch); window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('toraff:public-demo-role', roleSwitch); window.removeEventListener('popstate', sync); };
  }, [router]);
  const previousRuntime = React.useRef<ReturnType<typeof installPublicWorkspaceTransport> | null>(null);
  const runtime = React.useMemo(() => { previousRuntime.current?.restore(); const next = route ? installPublicWorkspaceTransport(route.role, demoPlatformMode ?? 'brokers_only') : null; if (next && demoGuestMessages.length) next.store.tables.rotating_messages = demoGuestMessages; previousRuntime.current = next; return next; }, [route?.base, demoPlatformMode, demoGuestMessages]);
  const cache = React.useMemo(() => runtime ? new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 1000 } } }) : queryClient, [runtime, queryClient]);
  React.useEffect(() => () => { runtime?.restore(); if (runtime) cache.clear(); }, [runtime, cache]);
  // Saved super admin edits arrive after the first paint; refresh the demo screens once they do.
  React.useEffect(() => { let alive = true; void runtime?.ready.then(() => { if (alive) void cache.invalidateQueries(); }); return () => { alive = false; }; }, [runtime, cache]);
  React.useEffect(() => { if (!runtime) return; const refresh = () => void cache.invalidateQueries(); window.addEventListener('demo:photos-ready', refresh); return () => window.removeEventListener('demo:photos-ready', refresh); }, [runtime, cache]);
  if (route && !demoPlatformMode) return <div className="flex min-h-screen items-center justify-center"><RealtyzLoader size="lg" /></div>;
  return <PublicWorkspaceProvider key={route?.base ?? 'registered'} store={runtime?.store ?? null}><QueryClientProvider client={cache}>
    <CreditRateSync>
    <DirectionProvider dir="rtl">
      <TooltipProvider>
          <HelmetProvider>
          <PlatformMetadata />
          <AccessibilityEffects />
          <RouteScrollRestoration />
          <AuthProvider>
          <AccountPageLoading>
          <PersonalLanguageProvider>
          <EarningsFeedback />
          <Sonner />
            <WorkspaceProvider>
            <WhiteLabelProvider>
            <DemoModeProvider>
            <RitaCallUpdates />
            <BulkModeRunner />
            <ProfileSavedRefresh />
            <BuyerSearchProgress />
            <CreditsUpgradeDialog />
            <ElectionTypeProvider>
            <MandateProvider>
            <Suspense fallback={<PageLoader />}>
            <DemoViewBar />
            <ReferralCapture />
            <WorkspaceSelectorModal />
            <InitialDemoWorkspaceChoice enabled={route?.choose ?? false} />
            <PostSignupWelcome />
            <AdminBrokerFirstEntry><ImportedLicenseGate><WorkspaceScope>
            <div className="app-route-pages">
            <PendingMessageResume />
            <BrokerDemoRouteGate><Outlet /></BrokerDemoRouteGate>
            </div>
            </WorkspaceScope></ImportedLicenseGate></AdminBrokerFirstEntry>
            </Suspense>
            <AppFooter />
            <FaqHost />
            <SocialDraftChargeDialog />
            <InactiveYad2ImportDialog />
            <InventoryComingSoonHost />
            </MandateProvider>
            </ElectionTypeProvider>
            </DemoModeProvider>
            </WhiteLabelProvider>
            </WorkspaceProvider>
          </PersonalLanguageProvider>
          </AccountPageLoading>
           </AuthProvider>
          </HelmetProvider>
      </TooltipProvider>
    </DirectionProvider>
    </CreditRateSync>
  </QueryClientProvider></PublicWorkspaceProvider>;
}

/** A new office logo, profile photo or office detail shows everywhere at once: every screen reloads its data after a save. */
function ProfileSavedRefresh() {
  const qc = useQueryClient();
  React.useEffect(() => {
    const refresh = () => { void qc.invalidateQueries(); };
    window.addEventListener('realtyz:profile-saved', refresh);
    return () => window.removeEventListener('realtyz:profile-saved', refresh);
  }, [qc]);
  return null;
}
