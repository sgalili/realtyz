import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { BrandImagesNudge } from '@/components/profile/BrandImagesNudge';
import { platformPresentation } from '@/lib/platformPresentation';
import { PublicListingPublisher } from '@/components/public/PublicListingPublisher';
import { FaqHost } from '@/components/faq/FaqDialog';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from '@/lib/router-compat';
import { Input } from '@/components/ui/input';
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/AppSidebar';
import { VisitorMenu } from '@/components/public/VisitorMenu';
import { PlatformBrand } from '@/components/branding/PlatformBrand';
import { shouldShowWelcome, WELCOME_REOPEN_EVENT } from '@/lib/welcomePreference';
import { Bot, Zap, Smartphone, CheckCircle2, Loader2, QrCode, ShieldAlert, MessageSquareText, Flame, Scale, EyeOff, Menu, LayoutDashboard } from "lucide-react";
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { useWhiteLabel } from '@/hooks/useWhiteLabel';
import { useWorkspace } from '@/hooks/useWorkspace';

import { MandateSelector } from '@/components/dashboard/MandateSelector';
import { MagicMandateSelector } from '@/components/dashboard/MagicMandateSelector';

import { RotatingHeadline } from '@/components/RotatingHeadline';

import NotificationCenter from '@/components/NotificationCenter';
import { DemoVisitTracker } from '@/components/demo/DemoVisitTracker';
import { GuestHeaderCta } from '@/components/public/GuestHeaderCta';
import HomeActivityPill from '@/components/public/HomeActivityPill';
import WalletLockGate from '@/components/billing/WalletLockGate';
import AiAgentDrawer from '@/components/AiAgentDrawer';
import { RitaAvatar } from '@/components/RitaAvatar';
import QuickActionDrawer from '@/components/QuickActionDrawer';
import { TutorialHost } from '@/components/tutorial/TutorialHost';
import { PersonalWaNudge } from '@/components/whatsapp/PersonalWaNudge';
import { AppTour } from '@/components/tutorial/AppTour';
import { DeveloperTerminology } from '@/components/DeveloperTerminology';
import { OnboardingWizard } from '@/components/OnboardingWizard';
import { RealtyzOnboardingWizard } from '@/components/RealtyzOnboardingWizard';
import { FirstTimeSyncDialog } from '@/components/onboarding/FirstTimeSyncDialog';
import { useSessionTimeout } from '@/hooks/useSessionTimeout';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DEMO_AUTH_REQUIRED_EVENT, DEMO_EXIT_PENDING_KEY, DEMO_UPGRADE_EVENT } from '@/lib/demoGuard';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useElectionType } from '@/hooks/useElectionType';
import { SuperAdminLeadAlert } from '@/components/admin/SuperAdminLeadAlert';
import { NewSignupsNotifier } from '@/components/admin/users/NewSignupsNotifier';
import { LiveActivityFeed } from '@/components/dashboard/LiveActivityFeed';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { DEMO_CANDIDATES, getDemoCandidateCrisisAlerts, type DemoCandidateId } from '@/lib/demoData';
import { TrialQuickStartWizard } from '@/components/TrialQuickStartWizard';
import { useTrialStatus } from '@/hooks/useTrialStatus';

import { resolveWorkspaceIdentity, workspaceInitial } from '@/lib/workspaceIdentity';
import { friendlyUserDisplayName } from '@/lib/friendlyUserDisplayName';


// DemoModeToggle removed from app
import { PageHero } from '@/components/PageHero';
import { PageLoadingRegion } from '@/components/ui/full-page-loading';
import { adminSectionFromParams } from '@/lib/superAdminViewState';
import { FacebookConnectionBanner } from '@/components/social/FacebookConnectionBanner';
import { FacebookConnectionDialog } from '@/components/social/FacebookConnectionDialog';
import { RitaVoiceFloating } from '@/components/rita/RitaVoiceFloating';

const DEMO_ARCHETYPES: DemoCandidateId[] = ['primary-single', 'primary-slate', 'national-small', 'national-mid', 'national-large'];



/** Re-opens the sidebar after a mode switch remounts the layout. */
function KeepSidebarOpenAfterModeSwitch() {
  const { setOpen, setOpenMobile, isMobile } = useSidebar();
  useEffect(() => {
    if (sessionStorage.getItem('realtyz:keep-sidebar-open') !== '1') return;
    sessionStorage.removeItem('realtyz:keep-sidebar-open');
    const t = window.setTimeout(() => (isMobile ? setOpenMobile(true) : setOpen(true)), 50);
    return () => window.clearTimeout(t);
  }, [isMobile, setOpen, setOpenMobile]);
  return null;
}

function HeaderProfileLink() {
  const { setOpen, setOpenMobile, isMobile } = useSidebar();

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={() => {
        if (isMobile) {
          setOpenMobile(true);
        } else {
          setOpen(true);
        }
      }}
      aria-label="החשבון שלי ותפריט"
      title="החשבון שלי ותפריט"
      data-walkthrough="menu"
      className="h-[46.8px] w-[46.8px] shrink-0 cursor-pointer rounded-md text-foreground/80 hover:bg-muted hover:text-foreground"
    >
      <Menu className="!h-[26px] !w-[26px]" strokeWidth={2} aria-hidden="true" />
    </Button>
  );
}



function HeaderCrisisAlert() {
  const { user } = useAuth();
  const { isDemoMode, demoCandidateId } = useDemoMode();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [demoCounterOpen, setDemoCounterOpen] = useState(false);

  const { data: crisisAlerts } = useQuery({
    queryKey: ['header-crisis-alerts', user?.id],
    enabled: !!user?.id && !isDemoMode,
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await (supabase as any)
        .from('crisis_alerts')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(1);
      return data ?? [];
    },
    refetchInterval: 30_000,
  });

  const activeCrisisAlerts = isDemoMode ? getDemoCandidateCrisisAlerts(demoCandidateId) : crisisAlerts ?? [];
  const alert = activeCrisisAlerts[0];
  if (!alert) return null;

  const demoBotComments: Array<{
    text: string;
    explanation: string;
    href: string;
    actions: Array<{ label: string; href: string; variant?: 'default' | 'secondary' | 'destructive' | 'outline' }>;
  }> = [
    {
      text: 'אותו טקסט מועתק מ-12 חשבונות חדשים',
      explanation: 'זוהתה פעילות מתואמת: 12 חשבונות שנפתחו ב-72 השעות האחרונות מפרסמים את אותו טקסט מילה במילה. סימן מובהק לקמפיין בוטים.',
      href: '/sentiment?filter=coordinated',
      actions: [
        { label: 'הצג חשבונות', href: '/sentiment?filter=coordinated', variant: 'outline' },
        { label: 'דווח לפלטפורמה', href: '/sentiment?action=report_coordinated', variant: 'destructive' },
        { label: 'חסום אוטומטית', href: '/sentiment?action=block_coordinated', variant: 'default' },
      ],
    },
    {
      text: 'קישור חשוד חוזר בתגובות',
      explanation: 'אותו קישור קצר מופץ ב-37 תגובות בשעה האחרונה. מוביל לדומיין שאינו מזוהה והוא חשוד כפישינג או כדיסאינפורמציה.',
      href: '/approval?filter=suspicious_link',
      actions: [
        { label: 'בדוק קישור', href: '/approval?filter=suspicious_link', variant: 'outline' },
        { label: 'הסר תגובות', href: '/approval?action=remove_links', variant: 'destructive' },
        { label: 'פרסם הבהרה', href: '/approval?action=publish_clarification', variant: 'default' },
      ],
    },
    {
      text: 'תגובה אגרסיבית ללא פרטים או הקשר',
      explanation: 'משתמש פרסם תגובה תוקפנית ללא הקשר עובדתי. מומלץ לפנות בשיחה אישית לפני שהשיח מתלהט.',
      href: '/inbox?lead=demo-lead-1',
      actions: [
        { label: 'פתח בשיחה', href: '/inbox?lead=demo-lead-1', variant: 'outline' },
        { label: 'שלח תגובה ממלכתית', href: '/inbox?lead=demo-lead-1&template=statesman', variant: 'default' },
        { label: 'התעלם וסמן', href: '/inbox?lead=demo-lead-1&action=ignore', variant: 'secondary' },
      ],
    },
  ];

  const handleAct = (href: string) => {
    setOpen(false);
    navigate(href);
  };

  const handleActAll = () => {
    setOpen(false);
    toast.success('הופעל מענה אוטומטי לכל האזהרות');
    navigate('/sentiment?action=handle_all');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="פתח התראת משבר"
          aria-expanded={open}
            className="relative h-9 w-9 border-0 bg-transparent p-0 text-destructive shadow-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-destructive/40"
        >
          <ShieldAlert className="h-5 w-5" />
          <span className="absolute right-0 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            1
          </span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={10}
        className="w-[min(92vw,720px)] overflow-hidden rounded-md border border-destructive/25 bg-card p-0 text-card-foreground shadow-xl"
        dir="rtl"
      >
        <div className="space-y-4 p-4 text-right sm:p-5">
          <div className="space-y-1.5">
            <p className="text-lg font-bold text-destructive">{alert.title}</p>
            <p className="text-sm text-muted-foreground">{alert.summary}</p>
            <p className="text-xs text-muted-foreground">נושא: {alert.affected_topic || 'כללי'} · קהל: {alert.affected_segment || 'שיח ציבורי'}</p>
          </div>

          {isDemoMode && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-muted-foreground">אזהרות פעילות ({demoBotComments.length})</p>
                <Button size="sm" variant="default" onClick={handleActAll} className="h-7 text-[11px]">
                  <ShieldAlert className="h-3.5 w-3.5" /> טפל בכולן
                </Button>
              </div>
              <div className="space-y-2">
                {demoBotComments.map((c) => (
                  <details key={c.text} className="group rounded-md border border-border bg-muted/40 p-4 text-base">
                    <summary className="flex cursor-pointer items-center gap-3 list-none">
                      <Bot className="h-6 w-6 shrink-0 text-destructive" />
                      <span className="flex-1 font-semibold text-base">{c.text}</span>
                      <span className="text-xs text-muted-foreground group-open:hidden">הצג פרטים ←</span>
                      <span className="hidden text-xs text-muted-foreground group-open:inline">סגור ↑</span>
                    </summary>
                    <div className="mt-3 space-y-3 border-t border-border/50 pt-3">
                      <p className="text-sm leading-relaxed text-muted-foreground">{c.explanation}</p>
                      <div className="flex flex-wrap gap-2">
                        {c.actions.map((a) => (
                          <Button
                            key={a.label}
                            size="sm"
                            variant={a.variant ?? 'outline'}
                            className="h-9 text-xs"
                            onClick={() => handleAct(a.href)}
                          >
                            {a.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function HeaderCrisisOption({ icon: Icon, title, text }: { icon: typeof Flame; title: string; text?: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/40 p-3 text-right">
      <p className="flex items-center gap-1.5 text-xs font-bold"><Icon className="h-3.5 w-3.5 text-destructive" /> {title}</p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{text || 'ממתין להמלצת AI'}</p>
    </div>
  );
}

const DEMO_PEEK_KEY = 'realtyz-demo-sidebar-peeked';

function DemoSidebarPeek() {
  // Auto-open behavior intentionally disabled per product decision:
  // the sidebar must never open on its own when entering a page.
  return null;
}


export function AppLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { settings: brand, masterBrand } = useWhiteLabel();
  const { activeWorkspace, activeWorkspaceId, loading: workspaceLoading } = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const { isDemoMode, setDemoMode, demoCandidateId, setDemoCandidateId } = useDemoMode();
  useSessionTimeout();
  const queryClient = useQueryClient();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [trialWizardOpen, setTrialWizardOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const { isTrial } = useTrialStatus();
  const [candidatePickerOpen, setCandidatePickerOpen] = useState(false);
  const [whatsappInstanceId, setWhatsappInstanceId] = useState('');
  const [whatsappToken, setWhatsappToken] = useState('');
  const [connectingWhatsApp, setConnectingWhatsApp] = useState(false);

  // Auto-launch onboarding for new users
  const { data: onboarding } = useQuery({
    queryKey: ['onboarding-state', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase
        .from('onboarding_state')
        .select('completed_at')
        .eq('user_id', user.id)
        .maybeSingle();
      return data;
    },
  });

  const { data: headerUserProfile } = useQuery({
    queryKey: ['app-header-user-profile', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user.id)
        .maybeSingle();
      return (data as any) ?? null;
    },
  });

  useEffect(() => {
    if (localStorage.getItem(DEMO_EXIT_PENDING_KEY) === 'true' || quickConnectOpen) return;
    // Never auto-open the onboarding wizard on the subscription page — it
    // hides the entire calculator and creates the "narrow strip" complaint.
    if (location.pathname.startsWith('/subscription')) return;
    if (!user) return;

    // Admin override — force the trial wizard for QA/testing.
    if (localStorage.getItem(`realtyz-force-trial-wizard-${user.id}`) === '1') {
      setTrialWizardOpen(true);
      return;
    }

    if (onboarding !== undefined && !onboarding?.completed_at) {
      const dismissed = localStorage.getItem(`realtyz-onboarding-dismissed-${user.id}`);
      if (dismissed) return;
      // Trial users get the new 4-step Quick-Start; everyone else gets the legacy strategy wizard.
      if (isTrial) setTrialWizardOpen(true);
      else setWizardOpen(true);
    }
  }, [user, onboarding, quickConnectOpen, location.pathname, isTrial]);

  useEffect(() => {
    const handler = () => setWizardOpen(true);
    const trialHandler = () => setTrialWizardOpen(true);
    window.addEventListener('open-onboarding-wizard', handler);
    window.addEventListener('open-trial-wizard', trialHandler);
    return () => {
      window.removeEventListener('open-onboarding-wizard', handler);
      window.removeEventListener('open-trial-wizard', trialHandler);
    };
  }, []);

  useEffect(() => {
    const handler = () => setUpgradeOpen(true);
    const authHandler = () => navigate('/auth');
    window.addEventListener(DEMO_UPGRADE_EVENT, handler);
    window.addEventListener(DEMO_AUTH_REQUIRED_EVENT, authHandler);
    return () => {
      window.removeEventListener(DEMO_UPGRADE_EVENT, handler);
      window.removeEventListener(DEMO_AUTH_REQUIRED_EVENT, authHandler);
    };
  }, [navigate]);

  useEffect(() => {
    if (!user || localStorage.getItem(DEMO_EXIT_PENDING_KEY) !== 'true') return;
    localStorage.removeItem(DEMO_EXIT_PENDING_KEY);
  }, [user]);

  const connectWhatsApp = async () => {
    if (!user?.id) return;
    if (!whatsappInstanceId.trim() || !whatsappToken.trim()) {
      toast.error('יש למלא Instance ID ו-API Token');
      return;
    }
    setConnectingWhatsApp(true);
    const payload = {
      platform: 'whatsapp_green',
      display_name: 'Primary WhatsApp',
      credentials: { instance_id: whatsappInstanceId.trim(), token: whatsappToken.trim() },
      is_connected: true,
      created_by: user.id,
      last_test_status: 'success',
      last_test_message: 'Connected during fast onboarding',
      last_test_at: new Date().toISOString(),
    };
    const { data: existing } = await supabase
      .from('social_connections')
      .select('id')
      .eq('created_by', user.id)
      .eq('platform', 'whatsapp_green')
      .maybeSingle();
    const { error } = existing?.id
      ? await supabase.from('social_connections').update(payload).eq('id', existing.id)
      : await supabase.from('social_connections').upsert(payload, { onConflict: 'workspace_owner_id,platform' });
    setConnectingWhatsApp(false);
    if (error) {
      toast.error('חיבור WhatsApp נכשל');
      return;
    }
    toast.success('WhatsApp חובר ל-AI - המערכת מוכנה לפעולה');
    setQuickConnectOpen(false);
    navigate('/dashboard', { replace: true });
  };

  useEffect(() => {
    if (isDemoMode || !user?.id) return;
    queryClient.prefetchQuery({
      queryKey: ['executive-summary'],
      queryFn: async () => {
        const { supabase } = await import('@/integrations/supabase/client');
        const { data } = await supabase.functions.invoke('executive-summary');
        return data;
      },
      staleTime: 60_000,
    });
    queryClient.prefetchInfiniteQuery({
      queryKey: ['leads-infinite', '', 'all', 'all', 'all'],
      queryFn: async () => {
        const { supabase } = await import('@/integrations/supabase/client');
        const { data, count } = await supabase.from('leads').select('*', { count: 'exact' })
          .order('created_at', { ascending: false }).range(0, 49);
        return { rows: data ?? [], total: count ?? 0, page: 0 };
      },
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      staleTime: 5 * 60 * 1000,
    });
  }, [queryClient, isDemoMode, user?.id]);

  useEffect(() => {
    // Skip the transaction-selector popup on entering demo. Auto-pick a sensible
    // default listing so demo data loads immediately.
    if (isDemoMode && !demoCandidateId) {
      setDemoCandidateId('national-mid');
    }
  }, [isDemoMode, demoCandidateId, setDemoCandidateId]);

  useEffect(() => {
    if (new URLSearchParams(location.search).get('demo') === 'true' && !isDemoMode) setDemoMode(true);
  }, [isDemoMode, location.search, setDemoMode]);

  useEffect(() => {
    if (!isDemoMode) return;
    const key = 'realtyz-demo-session-id';
    let sessionId = window.localStorage.getItem(key);
    if (!sessionId || sessionId.length < 16) {
      sessionId = `demo-${crypto.randomUUID()}`;
      window.localStorage.setItem(key, sessionId);
    }
    const candidate = DEMO_CANDIDATES.find((item) => item.id === demoCandidateId);
    const route = `${location.pathname}${location.search}`.slice(0, 200);
    void (supabase as any).from('demo_sessions').upsert({
      session_id: sessionId,
      current_route: route,
      archetype: candidate?.name ?? null,
      referrer: document.referrer || null,
      user_agent: navigator.userAgent,
      last_seen_at: new Date().toISOString(),
      metadata: { demo: true },
    }, { onConflict: 'session_id' });
  }, [demoCandidateId, isDemoMode, location.pathname, location.search]);

  const chooseDemoCandidate = (candidateId: DemoCandidateId) => {
    setDemoCandidateId(candidateId);
    setCandidatePickerOpen(false);
    navigate('/dashboard');
    
  };

  // Workspace-first header identity. Both `activeWorkspace` (workspace list cache)
  // and `brand` (white-label cache) hydrate synchronously from localStorage, so the
  // workspace logo + name paint on the FIRST frame. The personal profile name and
  // avatar are NEVER used as shell branding.
  const headerIdentity = resolveWorkspaceIdentity(activeWorkspace, brand, masterBrand);
  const headerLogo = headerIdentity.logo || '';
  const brokersOnly = useBrokersOnly();
  const brokerGuestHome = brokersOnly && !user && location.pathname === '/';
  const isAdminImport = location.pathname.startsWith('/super-admin') && adminSectionFromParams(new URLSearchParams(location.search).get('section')) === 'import';
  const headerName = headerIdentity.name;
  const headerUserName = friendlyUserDisplayName({ user_metadata: { full_name: activeWorkspace && !activeWorkspace.is_self ? activeWorkspace.owner_full_name : headerUserProfile?.full_name, name: friendlyUserDisplayName(user, '') } }, 'ללא שם');


  return (
    <SidebarProvider className={brokerGuestHome ? '!min-h-0 !h-[calc(100dvh-var(--app-footer-space)-12px)] overflow-hidden' : undefined}>
      <KeepSidebarOpenAfterModeSwitch />
      <FacebookConnectionDialog />
      <RitaVoiceFloating />
      {/* A negative wallet locks the app until the balance is topped up. */}
      <WalletLockGate />
      <DemoVisitTracker />
      <div className={`realtyz-app-shell h-[calc(100dvh-var(--app-footer-space))] max-h-[calc(100dvh-var(--app-footer-space))] overflow-hidden flex w-full bg-background ${brokerGuestHome ? '!h-full !max-h-full' : ''}`}>
        {!(brokersOnly && !user) && <AppSidebar />}
        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          {/* RTL header, right to left: burger menu at the far right, then the
              workspace logo, then the workspace name with the signed-in user's
              full name directly below it (right-aligned). Rita and the other
              icon controls stay at the far left. No profile picture here. */}
          <header className="relative flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-[15px] pt-[env(safe-area-inset-top)] text-foreground z-30" dir="rtl">
            <div className="app-header-content flex w-full items-center justify-between gap-2">
            <div className="relative z-40 flex shrink-0 items-center gap-1">
              {brokersOnly && !user ? <VisitorMenu onSignup={() => navigate('/auth?mode=signup')} /> : <HeaderProfileLink />}
              {!(brokersOnly && !user) && <NotificationCenter />}
              {!brokersOnly && <HomeActivityPill />}
            </div>

            {/* Absolute screen center (fixed, so the sidebar width does not shift it). */}
            <Link
              to="/"
              onClick={() => { if (shouldShowWelcome('logo')) window.dispatchEvent(new Event(WELCOME_REOPEN_EVENT)); }}
              aria-label={`${headerName} - דף הבית`}
              className="pointer-events-auto fixed left-1/2 top-[env(safe-area-inset-top)] z-30 flex h-16 max-w-[calc(100vw-9rem)] -translate-x-1/2 items-center gap-1.5 overflow-hidden text-right leading-none"
            >
              {brokersOnly ? <span className="flex flex-col items-center gap-0.5"><PlatformBrand className="h-[24px]" /><span className="whitespace-nowrap text-[11px] font-semibold leading-none text-foreground sm:text-xs">{platformPresentation('brokers_only').tagline}</span></span> : <PlatformBrand className="h-[54px]" />}
            </Link>

            <div className="flex shrink-0 items-center gap-1">
              <HeaderCrisisAlert />
              {user && <SuperAdminLeadAlert />}{user && <NewSignupsNotifier />}
              {brokersOnly ? user ? <Link to="/dashboard" aria-label="לוח בקרה" title="לוח בקרה" className="grid h-10 w-10 place-items-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><LayoutDashboard className="h-6 w-6" /></Link> : <GuestHeaderCta /> : <PublicListingPublisher autoResume label="פרסום חינם" triggerClassName="!w-[88px] sm:!w-[114px] !px-1 !text-[17px] sm:!text-[20px]" />}
            </div>
            </div>
          </header>
          {!brokerGuestHome && <PageHero />}
          <div id="personal-wa-trial-bar" className="w-full shrink-0" />
          <PageLoadingRegion as="main" className={`realtyz-main-surface min-h-0 flex-1 overscroll-contain overflow-x-hidden px-[15px] ${isAdminImport || location.pathname.startsWith('/inbox') ? 'pt-0' : location.pathname.startsWith('/properties') || location.pathname.startsWith('/clients/') || location.pathname.startsWith('/monitoring') ? 'pt-0' : /^\/(broker|agency)\//.test(location.pathname) ? 'pt-[15px]' : location.pathname === '/profile' ? 'pt-0' : location.pathname.startsWith('/campaigns') && new URLSearchParams(location.search).get('view') === 'campaigns' ? 'pt-0' : location.pathname.startsWith('/campaigns') && new URLSearchParams(location.search).get('channel') === 'whatsapp' ? 'pt-[8px]' : 'pt-[8px]'} ${brokerGuestHome ? 'overflow-y-auto pb-6' : location.pathname === '/' || location.pathname === '/public-listings' || location.pathname.startsWith('/inbox') || location.pathname.startsWith('/communication') ? 'overflow-y-hidden pb-0' : 'overflow-y-auto pb-6'}`}>
            <div key={`${user?.id}:${activeWorkspaceId}`} className={`app-content-width w-full ${location.pathname === '/' || location.pathname === '/public-listings' ? '!flex h-full min-h-0 flex-col' : location.pathname.startsWith('/inbox') || location.pathname.startsWith('/communication') ? 'h-full' : ''}`}>
              <FacebookConnectionBanner />
              {/* One light nudge at a time: the personal WhatsApp promo first, the brand images reminder otherwise. */}
              {user && <PersonalWaNudge fallback={/^\/(properties|clients|dashboard)(\/|$)/.test(location.pathname) ? <div className="pt-2"><BrandImagesNudge /></div> : null} />}
              {user && workspaceLoading ? <div role="status" className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : children}
              <DemoSidebarPeek />
            </div>
          </PageLoadingRegion>
          {!(brokersOnly && !user) && <AiAgentDrawer key={`${user?.id}:${activeWorkspaceId}`} />}
          <QuickActionDrawer />
          <TutorialHost />
          <AppTour />
          <DeveloperTerminology />
          <Dialog open={upgradeOpen} onOpenChange={setUpgradeOpen}>
            <DialogContent dir="rtl" className="premium-auth-modal sm:max-w-md">
              <DialogHeader className="text-right">
                <DialogTitle>רוצה להתחיל באמת?</DialogTitle>
                <DialogDescription>
                  במצב הדגמה ניתן לצפות ביכולות, אך שליחה וניהול נתונים אמיתיים דורשים חשבון אישי. הצטרף עכשיו בחינם והתחל לנצח.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 sm:justify-start">
                <Button onClick={() => navigate('/auth')} className="w-full bg-primary text-primary-foreground hover:bg-primary-glow sm:w-auto">הרשמה עכשיו</Button>
                <Button variant="outline" onClick={() => setUpgradeOpen(false)} className="w-full sm:w-auto">המשך בדמו</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <MagicMandateSelector
            open={candidatePickerOpen}
            onComplete={() => {
              setCandidatePickerOpen(false);
              navigate('/dashboard');
            }}
          />
          <Dialog open={quickConnectOpen} onOpenChange={setQuickConnectOpen}>
            <DialogContent dir="rtl" className="premium-auth-modal sm:max-w-lg">
              <DialogHeader className="text-right">
                <DialogTitle className="flex items-center gap-2 text-primary"><Smartphone className="h-5 w-5" /> חבר את ה-WhatsApp (WBA) שלך ל-AI</DialogTitle>
                <DialogDescription>
                  שלב אחרון: סרוק את ה-QR ב-WBA, הזן Instance ID ו-API Token, והמערכת תהיה מבצעית תוך פחות מדקה.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4">
                <div className="rounded-lg border border-primary/15 bg-secondary p-4 text-center shadow-inner">
                  <div className="mx-auto mb-3 grid h-32 w-32 place-items-center rounded-md bg-background text-primary shadow-inner">
                    <QrCode className="h-20 w-20" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">פתח WBA → WhatsApp → QR וסרוק מהטלפון</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="quick-wa-instance">Instance ID</Label>
                  <Input id="quick-wa-instance" dir="ltr" value={whatsappInstanceId} onChange={(e) => setWhatsappInstanceId(e.target.value)} placeholder="1101820000" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="quick-wa-token">API Token</Label>
                  <Input id="quick-wa-token" dir="ltr" type="password" value={whatsappToken} onChange={(e) => setWhatsappToken(e.target.value)} placeholder="••••••••" />
                </div>
              </div>
              <DialogFooter className="gap-2 sm:justify-start">
                <Button onClick={connectWhatsApp} disabled={connectingWhatsApp} className="w-full bg-primary text-primary-foreground hover:bg-primary-glow sm:w-auto">
                  {connectingWhatsApp ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  אמת וחבר
                </Button>
                <Button variant="outline" onClick={() => { setQuickConnectOpen(false); navigate('/dashboard', { replace: true }); }} className="w-full sm:w-auto">דלג עכשיו</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <FirstTimeSyncDialog />
        </div>
        
      </div>
    </SidebarProvider>
  );
}
