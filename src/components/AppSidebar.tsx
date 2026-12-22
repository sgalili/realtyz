import { useRecordingMode } from '@/lib/recordingMode';
import { cn } from "@/lib/utils";
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { BROKER_NAV_PATHS } from '@/lib/brokerNavigation';
import { CLIENT_TYPE_NAVIGATION, clientTypeCountLabel } from '@/lib/clientTypePresentation';
import { Button } from '@/components/ui/button';
import { APP_TOUR_EVENT, appTourSeenKey } from '@/lib/appWalkthrough';
import { HelpHint } from "@/components/tutorial/TutorialHost";
import { useMemo } from 'react';
import {
  Megaphone,
  MessageCircle,
  Home,
  Building2,
  Handshake,
  Bell,
  HelpCircle,
  LogIn,
  UserPlus,
  Gift,
  Coins,
  Globe,
  Settings,
  Mail,
  Eye,
  type LucideProps, MessageSquare } from 'lucide-react';
import type { ComponentType } from 'react';
import { useEffect, useState } from 'react';
import { NavLink } from '@/components/NavLink';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { returnState } from '@/lib/returnNav';
import { useAuth } from '@/hooks/useAuth';
import { ADMIN_DEMO_RETURN_KEY, leaveDemoWorkspace } from '@/components/admin/DemoRoleSwitcher';
import { SidebarWalletIndicator } from '@/components/billing/SidebarWalletIndicator';
import { useUserRole } from '@/hooks/useUserRole';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { accountIdentity } from '@/lib/accountMode';
import { activityAudience } from '@/lib/activityAudience';
import { useWhiteLabel } from '@/hooks/useWhiteLabel';
import { supabase } from '@/integrations/supabase/client';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,

  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { SidebarIntelInput } from '@/components/SidebarIntelInput';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useTasksTotal } from '@/hooks/useTasksTotal';
import { friendlyUserDisplayName } from '@/lib/friendlyUserDisplayName';
import { WorkspaceSwitcher } from '@/components/workspace/WorkspaceSwitcher';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { AppModeSwitcher } from '@/components/header/AppModeSwitcher';
import { useAppMode } from '@/hooks/useAppMode';
import { AffiliateFlowchartIcon } from '@/components/icons/AffiliateFlowchartIcon';
import { useAccountIdentity } from '@/hooks/useAccountIdentity';
import { SidebarRitaChat } from '@/components/sidebar/SidebarRitaChat';
import { AccessibilityMenu } from '@/components/accessibility/AccessibilityMenu';
import { Accessibility, ArrowLeft, ChevronDown, FileSignature } from 'lucide-react';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { ENTITY_ICONS, type EntityIconKey } from '@/lib/entityIcons';
import { Megaphone as MyAdsIcon,  UserCog as BrokersIcon } from 'lucide-react';
import { ContactMenu } from '@/components/sidebar/ContactMenu';


type NavItem = {
  title: string;
  url: string;
  icon: ComponentType<LucideProps>;
  iconColor: string;
  badgeClass: string;
  aliases?: string[];
  badge?: string;
};

const OUR_CLIENTS_ITEM: NavItem = {
  title: 'הלקוחות שלנו',
  url: '/our-clients',
  icon: ENTITY_ICONS.clients.icon,
  iconColor: 'text-primary',
  badgeClass: 'bg-primary/10 text-primary ring-primary/20',
};

const MY_ADS_ITEM: NavItem = {
  title: 'המודעות שלי',
  url: '/my-ads',
  icon: MyAdsIcon,
  iconColor: 'text-primary',
  badgeClass: 'bg-primary/10 text-primary ring-primary/20',
};

const ALL_CLIENTS_ITEM: NavItem = {
  title: 'לקוחות',
  url: '/clients/all',
  icon: ENTITY_ICONS.clients.icon,
  iconColor: '!text-[hsl(var(--sale))]',
  badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  aliases: ['/clients/sellers', '/clients/buyers', '/clients/landlords', '/clients/renters'],
};

/** Super Admin only, in every workspace: brokers management, marked in red. */
const BROKERS_ITEM: NavItem = {
  title: 'מתווכים',
  url: '/super-admin?section=users',
  icon: BrokersIcon,
  iconColor: '!text-destructive',
  badgeClass: 'bg-red-50 text-red-700 ring-red-200',
};

/**
 * Each destination owns a unique semantic icon token independent of text inheritance.
 */
const NAV_ITEMS: NavItem[] = [
  {
    title: 'מטלות\n',
    url: '/command-center',
    icon: Bell,
    iconColor: '!text-[hsl(var(--tasks-purple))]', // tasks are always a purple bell
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    aliases: ['/tasks'],
  },
  {
    title: 'חתימות דיגיטליות',
    url: '/signatures',
    icon: FileSignature,
    iconColor: '!text-[hsl(var(--signature))]',
    badgeClass: 'bg-rose-50 text-rose-700 ring-rose-200',
  },
  {
    title: 'קמפיינים',
    url: '/campaigns',
    icon: Megaphone,
    iconColor: '!text-[hsl(var(--nav-posts))]', // orange-700
    badgeClass: 'bg-orange-50 text-orange-700 ring-orange-200',
    aliases: ['/broadcast', '/automations', '/campaign-strategy', '/approval-queue', '/calendar', '/sms-blast', '/ads'],
  },
  {
    title: 'ניהול נכסים',
    url: '/properties',
    icon: Home,
    iconColor: '!text-[hsl(var(--success))]',
    badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
    aliases: ['/property', '/listings'],
  },
  {
    title: 'יזמים',
    url: '/developers',
    icon: Building2,
    iconColor: '!text-[hsl(var(--nav-developers))]', // slate-700
    badgeClass: 'bg-slate-50 text-slate-700 ring-slate-200',
  },
  {
    title: 'צ׳אטים/קהילה',
    url: '/inbox',
    icon: MessageSquare,
    iconColor: '!text-[hsl(var(--nav-chats))]', // glowing blue, rectangular bubble
    badgeClass: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
    aliases: ['/communication'],
  },
  {
    title: 'עסקאות',
    url: '/deal-room',
    icon: Handshake,
    iconColor: '!text-[hsl(var(--nav-deals))]', // rose-700
    badgeClass: 'bg-rose-50 text-rose-700 ring-rose-200',
    aliases: ['/deals'],
  },
  {
    title: 'שיווק שותפים',
    url: '/affiliate-network',
    icon: AffiliateFlowchartIcon,
    iconColor: '!text-[hsl(var(--nav-partners))]', // violet-700
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-200',
  },
  {
    title: 'הזמן חברים',
    url: '/referral',
    icon: Gift,
    iconColor: '!text-[hsl(var(--nav-invite))]', // teal-700
    badgeClass: 'bg-teal-50 text-teal-700 ring-teal-200',
  },
];

/**
 * Partner ("שותף") mode navigation: only the affiliate surfaces — shared
 * listings to promote, the partner network and the referral/rewards screen.
 * Broker-only CRM tooling is hidden entirely.
 */
const PARTNER_NAV_ITEMS: NavItem[] = [
  {
    title: 'שיווק שותפים',
    url: '/affiliate-network',
    icon: AffiliateFlowchartIcon,
    iconColor: '!text-[hsl(var(--nav-partners))]', // violet-700
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-200',
  },
  {
    title: 'צ׳אטים/קהילה',
    url: '/partner/chats',
    icon: MessageSquare,
    iconColor: '!text-[hsl(var(--nav-chats))]', // glowing blue, rectangular bubble
    badgeClass: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  },
  {
    title: 'קמפיינים',
    url: '/posts',
    icon: Megaphone,
    iconColor: '!text-[hsl(var(--nav-properties))]', // amber-700
    badgeClass: 'bg-amber-50 text-amber-700 ring-amber-200',
  },
  {
    title: 'הזמן חברים',
    url: '/referral',
    icon: Gift,
    iconColor: '!text-[hsl(var(--nav-invite))]', // teal-700
    badgeClass: 'bg-teal-50 text-teal-700 ring-teal-200',
  },
];

/** Users who already got the automatic tour since the app was opened (a fresh entry shows it again until "הבנתי"). */
const appTourShownThisEntry = new Set<string>();

export function AppSidebar({ tutorialHighlightPath }: { tutorialHighlightPath?: string | null }) {
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar();

  /** Collapse the sidebar on both mobile (sheet) and desktop (offcanvas). */
  const closeSidebar = () => {
    setOpenMobile(false);
    setOpen(false);
  };
  const collapsed = state === 'collapsed';
  const location = useLocation();
  const navigate = useNavigate();
  const [clientsOpen, setClientsOpen] = useState<boolean | null>(null);
  const [propertiesOpen, setPropertiesOpen] = useState<boolean | null>(null);
  const { user } = useAuth();
  const { roles, isSuperAdmin, isAffiliateOnly, isPropertyOwnerOnly, isPropertySeekerOnly, isDeveloper, loading: roleLoading, error: roleError } = useUserRole();
  const { settings } = useWhiteLabel();
  const { data: counts } = useSidebarCounts();
  const tasksTotal = useTasksTotal();
  const { isPartnerMode } = useAppMode();
  const brokersOnly = useBrokersOnly();
  const demo = usePublicWorkspace();
  const recording = useRecordingMode();
  const [adminReturn, setAdminReturn] = useState<string | null>(null);
  useEffect(() => { if (!demo) return; try { setAdminReturn(window.sessionStorage.getItem(ADMIN_DEMO_RETURN_KEY)); } catch { setAdminReturn(null); } }, [demo]);
  const identity = useAccountIdentity();
  const { gender } = usePersonalLanguage();

  // Navigation follows the ACTIVE workspace: Rita's marketing workspace hides
  // properties, deals and partners; every other workspace shows them all.
  // In partner ("שותף") mode — or for an affiliate-only account — only the
  // affiliate screens are listed.
  const features = useWorkspaceFeatures();
  const access = usePropertyPageAccess();
  const affiliateOnlyNav = isAffiliateOnly || isPartnerMode;
  const audience = activityAudience(roles, isPartnerMode);
  const brokerMenu = audience === 'professional' && !access.projects;
  const allNavItems = useMemo(() => {
    if (roleLoading || roleError) return [];
    // Marketing companies manage marketing for several developers at once.
    if (roles.includes('marketing_company') && !isPartnerMode) {
      const pick = ['/campaigns', '/posts', '/inbox', '/referral'];
      return [OUR_CLIENTS_ITEM, MY_ADS_ITEM, ...pick.map(u => NAV_ITEMS.find(i => i.url === u)).filter((i): i is NavItem => !!i)];
    }
    if (audience !== 'professional') {
      const personal = NAV_ITEMS.filter(item => [...(audience === 'partner' ? [] : ['/properties']), '/command-center', '/deal-room', '/referral'].includes(item.url));
      const communications = audience === 'partner' ? PARTNER_NAV_ITEMS.filter(item => ['/posts', '/partner/chats'].includes(item.url)) : NAV_ITEMS.filter(item => ['/campaigns', '/inbox'].includes(item.url));
      return [...personal, ...communications];
    }
    // My Properties stays reachable for every signed-in account (owner login or Super Admin workspace entry).
    const invite = NAV_ITEMS.filter((item) => item.url === '/properties' || item.url === '/referral');
    // A broker-owned active workspace shows the broker menu even when the
    // viewer's own account is private/owner-only (identity follows the owner).
    const brokerWorkspace = access.properties;
    if (!brokerWorkspace && (isPropertySeekerOnly || accountIdentity(roles).label === 'פרטי')) return invite;
    if (!brokerWorkspace && isPropertyOwnerOnly) return invite; // owner properties live inside My Ads
    // Developers get the shared ecosystem (tasks, posts, contacts, chats, partners)
    // but broker-only tools (Yad2 broker inventory, deal room, developer directory)
    // are swapped for their own project management dashboard.
    if (access.projects) {
      const base = NAV_ITEMS.filter((i) => !['/deal-room', '/developers', '/dashboard', '/affiliate-network', '/signatures'].includes(i.url));
      const projects = NAV_ITEMS.find((i) => i.url === '/developers');
      return projects ? [{ ...projects, title: 'הפרויקטים שלנו', url: '/developer-dashboard' }, ...base] : base;
    }
    const availableItems = [...NAV_ITEMS, MY_ADS_ITEM, ...(brokersOnly ? [ALL_CLIENTS_ITEM] : [])];
    return BROKER_NAV_PATHS
      .map((path) => availableItems.find((item) => item.url === path))
      .filter((item): item is NavItem => {
        if (!item) return false;
        return true;
      });
  }, [audience, features, access.projects, access.properties, affiliateOnlyNav, roles, isPropertyOwnerOnly, isPropertySeekerOnly, isDeveloper, isSuperAdmin, roleLoading, roleError, identity.label, isPartnerMode, brokersOnly]);
  // Brokers-only SaaS hides partner/affiliate and referral-reward screens (code and data stay intact).
  const baseNavItems = useMemo(() => {
    const filtered = brokersOnly ? allNavItems.filter(i => (!demo || i.url !== '/referral') && (!['/affiliate-network', '/partner/chats', '/partner/contacts', '/sharing-pool', '/posts'].includes(i.url) || (i.url === '/posts' && !PARTNER_NAV_ITEMS.includes(i)))) : allNavItems;
    if (!brokersOnly) return filtered;
    const cleaned = filtered.map(i => i.url === '/inbox' ? { ...i, title: 'צ׳אטים' } : i);
    if (!brokerMenu) return cleaned;
    // Brokers-only: My Ads is hidden; the single entry opens Campaigns directly.
    const camp = cleaned.find(i => i.url === '/campaigns');
    const idx = cleaned.findIndex(i => i.url === '/campaigns' || i.url === '/my-ads');
    if (idx < 0) return cleaned;
    const rest = cleaned.filter(i => i.url !== '/campaigns' && i.url !== '/my-ads');
    const hub: NavItem = { ...(camp ?? MY_ADS_ITEM), title: 'קמפיינים', url: '/campaigns', aliases: ['/my-ads', '/publishing', ...(camp?.aliases ?? [])] };
    rest.splice(Math.min(idx, rest.length), 0, hub);
    // Tasks always lead the broker menu.
    const tasksAt = rest.findIndex(i => i.url === '/command-center');
    if (tasksAt > 0) rest.unshift(...rest.splice(tasksAt, 1));
    return rest;
  }, [allNavItems, brokersOnly, brokerMenu, demo]);
  // A Super Admin sees "מתווכים" in red right after the clients entry, whichever workspace is active.
  const navItems = useMemo(() => {
    // Properties sit right after clients, as one group (sale, rent, found), like the dashboard.
    const grouped = (() => {
      const ci = baseNavItems.findIndex(i => i.url === '/clients/all');
      if (ci < 0 || audience !== 'professional') return baseNavItems;
      const existing = baseNavItems.find(i => i.url === '/properties');
      const rest = baseNavItems.filter(i => i.url !== '/properties');
      const group: NavItem = { ...(existing ?? { icon: Home, iconColor: '!text-[hsl(var(--success))]', badgeClass: '', aliases: [] }), title: 'נכסים', url: '/properties', icon: ENTITY_ICONS.properties.icon, aliases: ['/property', '/listings', '/properties/found'] } as NavItem;
      rest.splice(rest.findIndex(i => i.url === '/clients/all') + 1, 0, group);
      return rest;
    })();
    if (!isSuperAdmin || !grouped.length) return grouped;
    const at = grouped.findIndex(i => i.url === '/properties' || i.url === '/clients/all');
    const out = [...grouped];
    out.splice(at >= 0 ? at + 1 : out.length, 0, BROKERS_ITEM);
    return out;
  }, [baseNavItems, isSuperAdmin, audience]);
  // A new account (first 14 days) sees the general tour on every entry, whether it came by invitation or by signing up, until it presses "הבנתי".
  // Closing it with the X or a tap outside only hides it until the next entry.
  useEffect(() => {
    if (!user?.id || roleLoading || roleError || !navItems.length) return;
    const created = Date.parse(user.created_at ?? '');
    if (appTourShownThisEntry.has(user.id)) return;
    try { if (!Number.isFinite(created) || Date.now() - created > 14 * 86400_000 || window.localStorage.getItem(appTourSeenKey(user.id))) return; } catch { return; }
    const userId = user.id;
    const timer = window.setTimeout(() => { appTourShownThisEntry.add(userId); window.dispatchEvent(new CustomEvent(APP_TOUR_EVENT, { detail: { menus: navItems.map(item => ({ path: item.url, title: item.title })), landing: navItems.some(item => item.url === '/clients/all') ? '/clients/all?view=properties' : undefined } })); }, 1500);
    return () => window.clearTimeout(timer);
  }, [user?.id, roleLoading, roleError, navItems.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const countFor = (url: string): number | undefined => {
    if (url === '/referral') return counts?.invitations ?? 0;
    if (!counts || audience !== 'professional') return undefined;
    switch (url) {
      case '/command-center': return tasksTotal;
      case '/properties': return counts.listings;
      case '/developer-dashboard': return counts.projects;
      case '/inbox': return counts.chats;
      case '/deal-room': return counts.deals;
      case '/campaigns': return counts.campaigns;
      case '/signatures': return counts.signatures;
      // Partner mode: live shared properties, and total invitations sent.
      case '/affiliate-network': return affiliateOnlyNav ? counts.sharedListings : undefined;
      default: return undefined;
    }
  };

  const formatCount = (n: number) =>
    n > 999 ? `${(n / 1000).toFixed(2).replace(/\.?0+$/, '')}k` : String(n);

  const handleNavClick = () => {
    closeSidebar();
  };

  const isActive = (item: NavItem) =>
    location.pathname === item.url ||
    item.aliases?.some((a) => location.pathname === a || location.pathname.startsWith(a + '/'));

  // The top identity area shows the signed-in user's profile avatar and keeps
  // the active workspace switcher next to it; identity clicks open a public profile.


  return (
    <Sidebar collapsible="offcanvas" className="realtyz-premium-sidebar border-l border-r-0 border-sidebar-border" side="right">
      <SidebarContent className="realtyz-sidebar-menu gap-0 pt-3">
        {!collapsed && demo && adminReturn && !recording && <button type="button" onClick={() => { leaveDemoWorkspace(); window.location.assign(adminReturn); }} className="-mt-3 mb-3 block w-full bg-primary px-3 py-2 text-center text-sm font-bold text-primary-foreground hover:bg-primary/90">חזרה לחשבון סופר אדמין</button>}
        {/* Demo bar: soft orange, with a clear exit back to the visitor home page. */}
        {!collapsed && demo && !recording && <div className={`${adminReturn ? '' : '-mt-3'} mb-3 flex w-full items-center justify-between gap-2 bg-orange-100 px-3 py-[7px] text-sm font-semibold text-orange-900`}><span>אתם צופים במרחב הדגמה</span><a href="/" onClick={leaveDemoWorkspace} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-orange-900 underline-offset-4 hover:bg-orange-200 hover:underline" aria-label="יציאה ממרחב ההדגמה וחזרה לדף הבית">יציאה<ArrowLeft className="h-4 w-4" aria-hidden="true" /></a></div>}
        {!collapsed && !demo && !user && brokersOnly && !recording && <div data-visitor-auth-actions className="mb-3 grid grid-cols-2 gap-2 px-3">
          <Button asChild className="min-h-12 gap-2 text-base"><NavLink to="/auth?mode=signup" onClick={handleNavClick}><UserPlus className="h-5 w-5" aria-hidden="true" />הרשמה חינם</NavLink></Button>
          <Button asChild variant="outline" className="min-h-12 gap-2 border-primary text-base text-primary hover:bg-primary/10"><NavLink to="/auth?mode=login" onClick={handleNavClick}><LogIn className="h-5 w-5" aria-hidden="true" />התחברות</NavLink></Button>
        </div>}
        {/* Demo: signup and login sit above the account card. */}
        {!collapsed && demo && !recording && <div className="mb-3 grid grid-cols-2 gap-2 px-3"><Button asChild className="btn-green-3d font-bold"><a href="/auth?mode=signup">הרשמה חינם</a></Button><Button asChild variant="outline" className="btn-metallic font-bold"><a href="/auth?mode=login">התחברות</a></Button></div>}
        {/* TOP: ACTIVE WORKSPACE identity + switcher (never the personal profile) */}
        {!collapsed && user && (
          <SidebarGroup className="p-0">
            <SidebarGroupContent
              role="button"
              tabIndex={0}
              title={brokersOnly ? 'הגדרות המשתמש' : 'פרופיל ציבורי'}
              onClick={() => {
                closeSidebar();
                navigate(brokersOnly ? '/profile' : `/broker/${user.id}`);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  closeSidebar();
                  navigate(brokersOnly ? '/profile' : `/broker/${user.id}`);
                }
              }}
              className="cursor-pointer px-3 py-3 transition-colors hover:bg-slate-50"
            >
              {/* Settings + Tutorial + broker/partner toggle share one row. */}
              {!brokersOnly && <div className={cn("mb-2 grid w-full items-stretch gap-1", identity.canSwitch ? "grid-cols-[1fr_1fr_1.8fr]" : "grid-cols-2")} dir="rtl" onClick={(e) => e.stopPropagation()}>
                {/* Settings shortcut: opens /profile and closes the sidebar.
                    Hidden in Rita's marketing workspace. */}
                {(
                  <Button
                    variant="outline"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeSidebar();
                      navigate('/profile');
                    }}
                    title="הגדרות"
                    aria-label="הגדרות"
                    className="h-9 w-full min-w-0 gap-1 px-1 text-[6px] font-semibold"
                  >
                    <Settings className="h-4 w-4 text-[hsl(var(--nav-settings))]" />
                    הגדרות
                  </Button>
                )}

                <Button variant="outline" type="button" disabled={roleLoading || roleError}
                  onClick={(e) => {
                    e.stopPropagation();
                    window.dispatchEvent(new Event(APP_TOUR_EVENT));
                    closeSidebar();
                  }}
                  title="הדרכה" aria-label="הדרכה"
                  className="h-9 w-full min-w-0 gap-1 px-1 text-[6px] font-semibold">
                  <HelpCircle className="h-4 w-4 text-[hsl(var(--nav-help))]" />הדרכה
                </Button>

                {identity.canSwitch && <AppModeSwitcher keepSidebarOpen className="w-full min-w-0 [&>button]:h-[31px] [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-0.5 [&>button]:!text-sm" />}
              </div>}
              <div onClick={(e) => e.stopPropagation()}>
                <WorkspaceSwitcher showSettings={brokersOnly} />
              </div>


            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {!collapsed && user && <SidebarWalletIndicator />}
        <SidebarGroup className="pt-3">
          <SidebarGroupContent>
            <SidebarMenu>
              {/* Shared public board: always the first menu entry. */}
              {!user && brokersOnly && <>
                <SidebarMenuItem><SidebarMenuButton asChild><NavLink to="/" onClick={handleNavClick} className="flex items-center gap-3 px-3 py-2.5"><Home className="h-4 w-4 text-primary" /><span className="text-sm font-medium">דף הבית</span></NavLink></SidebarMenuButton></SidebarMenuItem>
              </>}
              {!user && <SidebarMenuItem><SidebarMenuButton asChild>{brokersOnly ? <a href="/demo/broker/properties" className="flex items-center gap-3 px-3 py-2.5"><Eye className="h-4 w-4 text-primary" /><span className="text-sm font-medium">מרחב הדגמה</span></a> : <NavLink to="/demo" onClick={handleNavClick} className="flex items-center gap-3 px-3 py-2.5"><Eye className="h-4 w-4 text-primary" />{!collapsed && <span className="text-sm font-medium">מרחב הדגמה</span>}</NavLink>}</SidebarMenuButton></SidebarMenuItem>}
              {!user && brokersOnly && <SidebarMenuItem><SidebarMenuButton asChild><NavLink to="/faq" onClick={handleNavClick} className="flex items-center gap-3 px-3 py-2.5"><HelpCircle className="h-4 w-4 text-primary" /><span className="text-sm font-medium">שאלות ותשובות</span></NavLink></SidebarMenuButton></SidebarMenuItem>}
              {/* Brokers-only SaaS hides the shared public board entry (route and data stay for full_marketplace). */}
              {!brokersOnly && <SidebarMenuItem key="public-listings">
                <SidebarMenuButton asChild isActive={location.pathname === '/' || location.pathname.startsWith('/public-listings')}>
                  <NavLink
                    to="/public-listings"
                    data-walkthrough-path="/public-listings"
                    data-walkthrough-title="לוח נדל״ן שיתופי"
                    onClick={handleNavClick}
                    className="group flex items-center gap-3 px-3 pl-8 py-2.5 rounded-lg text-slate-900 hover:bg-slate-50 transition-all"
                    activeClassName="!bg-slate-100 !text-slate-900 font-semibold ring-1 ring-slate-200"
                  >
                    <Globe className="h-4 w-4 shrink-0 !text-[hsl(var(--nav-board))]" />
                    {!collapsed && <span className="text-sm font-medium">לוח השותפים של המדינה</span>}
                  </NavLink>
                </SidebarMenuButton>
                {!collapsed && <HelpHint path="/public-listings" className="absolute left-1 top-1/2 -translate-y-1/2" />}
              </SidebarMenuItem>}
              {user && audience === 'partner' && !brokersOnly && (
                <SidebarMenuItem key="partner-pool">
                  <SidebarMenuButton asChild><NavLink to="/sharing-pool" onClick={handleNavClick} className="flex items-center gap-3 px-3 py-2.5"><Home className="h-4 w-4 text-primary" />{!collapsed && <span className="text-sm font-medium">נכסים פתוחים לשיתוף</span>}</NavLink></SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {user && !brokerMenu && (
                <SidebarMenuItem key="my-ads">
                  <SidebarMenuButton asChild isActive={location.pathname.startsWith('/my-ads')}>
                    <NavLink to="/my-ads" data-walkthrough-path="/my-ads" data-walkthrough-title="המודעות שלי" onClick={handleNavClick}
                      className="group flex items-center gap-3 px-3 pl-8 py-2.5 rounded-lg text-slate-900 hover:bg-slate-50 transition-all"
                      activeClassName="!bg-slate-100 !text-slate-900 font-semibold ring-1 ring-slate-200">
                      <MyAdsIcon className="h-4 w-4 shrink-0 text-primary" />
                      {!collapsed && <span className="text-sm font-medium">המודעות שלי</span>}
                    </NavLink>
                  </SidebarMenuButton>
                  {!collapsed && <HelpHint path="/my-ads" className="absolute left-1 top-1/2 -translate-y-1/2" />}
                </SidebarMenuItem>
              )}
              {(brokersOnly && !user ? [] : navItems).map((item) => {
                const active = isActive(item);
                // Clients open a list: all clients and properties, then each client type, each with its count (clients/properties for owners).
                // Clients and properties open a short list, each entry with its own count, like the dashboard groups.
                if (item.url === '/clients/all' || (item.url === '/properties' && audience === 'professional')) {
                  const isClients = item.url === '/clients/all';
                  const shown = audience === 'professional' && !!counts;
                  const subs: { path: string; title: string; count?: number; entity: EntityIconKey }[] = isClients ? [
                    { path: '/clients/sellers?view=clients', title: 'מוכרים', entity: 'sellers' as EntityIconKey, count: counts?.sellerClients },
                    { path: '/clients/buyers', title: 'קונים', entity: 'buyers' as EntityIconKey, count: counts?.buyers },
                    { path: '/clients/landlords?view=clients', title: 'משכירים', entity: 'landlords' as EntityIconKey, count: counts?.landlordClients },
                    { path: '/clients/renters', title: 'שוכרים', entity: 'renters' as EntityIconKey, count: counts?.renters },
                  ] : [
                    { path: '/clients/sellers?view=properties', title: 'נכסים למכירה', entity: 'saleProperties' as EntityIconKey, count: counts?.sellers },
                    { path: '/clients/landlords?view=properties', title: 'נכסים להשכרה', entity: 'rentProperties' as EntityIconKey, count: counts?.landlords },
                    { path: '/properties/found', title: 'נכסים שמצאתי', entity: 'foundProperties' as EntityIconKey, count: counts?.foundListings },
                  ];
                  const total = isClients ? (counts?.clients ?? subs.reduce((a, b) => a + (b.count ?? 0), 0)) : subs.reduce((a, b) => a + (b.count ?? 0), 0);
                  const open = (isClients ? clientsOpen : propertiesOpen) ?? false;
                  const setOpen = isClients ? setClientsOpen : setPropertiesOpen;
                  const here = location.pathname + location.search;
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton asChild isActive={active && collapsed}>
                        <button type="button" aria-expanded={open} data-walkthrough-path={item.url} data-walkthrough-title={item.title.trim()} onClick={() => collapsed ? navigate(subs[0].path, { state: { sidebarDirect: true } }) : setOpen(!open)} className={`group flex w-full items-center gap-3 px-3 pl-8 py-2.5 rounded-lg text-slate-900 hover:bg-slate-50 transition-all ${tutorialHighlightPath === item.url || item.aliases?.includes(tutorialHighlightPath ?? '') ? 'realtyz-tutorial-nav-glow' : ''}`}>
                          <item.icon className={`h-4 w-4 shrink-0 ${item.iconColor}`} />
                          {!collapsed && <span className="flex items-center text-sm font-medium">{item.title}<ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /></span>}
                          {!collapsed && shown && <span className="ms-auto text-xs font-semibold leading-none text-muted-foreground">({formatCount(total)})</span>}
                        </button>
                      </SidebarMenuButton>
                      {!collapsed && open && <ul className="mt-0.5 space-y-0.5 border-s border-slate-200 ms-5 ps-2">
                        {subs.map(sub => <li key={sub.path}>
                          <NavLink to={sub.path} state={{ sidebarDirect: true }} onClick={handleNavClick} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 ${here === sub.path ? '!bg-slate-100 !text-slate-900 font-semibold' : ''}`}>
                            {(() => { const E = ENTITY_ICONS[sub.entity]; return <E.icon className={`h-3.5 w-3.5 shrink-0 ${E.color}`} aria-hidden />; })()}
                            <span>{sub.title}</span>
                            {shown && <span className="ms-auto text-xs font-semibold leading-none tabular-nums text-muted-foreground">({formatCount(sub.count ?? 0)})</span>}
                          </NavLink>
                        </li>)}
                      </ul>}
                    </SidebarMenuItem>
                  );
                }
                const tutorialActive =
                  tutorialHighlightPath === item.url ||
                  item.aliases?.includes(tutorialHighlightPath ?? '');
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={active}>
                      <NavLink
                        to={item.url}
                        state={item.url === '/developer-dashboard' ? returnState() : item.url.startsWith('/clients/') ? { sidebarDirect: true } : undefined}
                        data-walkthrough-path={item.url}
                        data-walkthrough-title={item.title.trim()}
                        end={item.url === '/command-center'}
                        onClick={handleNavClick}
                        className={`group flex items-center gap-3 px-3 pl-8 py-2.5 rounded-lg text-slate-900 hover:bg-slate-50 transition-all ${tutorialActive ? 'realtyz-tutorial-nav-glow' : ''}`}
                        activeClassName="!bg-slate-100 !text-slate-900 font-semibold ring-1 ring-slate-200"
                      >
                        <item.icon className={`h-4 w-4 shrink-0 ${item.iconColor}`} />
                        {!collapsed && <span className={`text-sm font-medium ${item === BROKERS_ITEM ? 'text-destructive' : ''}`}>{gender === 'female' && item.title === 'הזמן חברים' ? 'הזמיני חברים' : item.title}</span>}
                        {!collapsed && item.badge && (
                          <span className="ms-auto rounded-full bg-background px-2.5 py-0.5 text-xs font-bold leading-none text-foreground ring-1 ring-border">
                            {item.badge}
                          </span>
                        )}
                        {!collapsed && !item.badge && (() => {
                          const c = countFor(item.url);
                          if (c === undefined) return null;
                          return (
                            <span className="ms-auto text-xs font-semibold leading-none text-muted-foreground" aria-label={`${c} פריטים`}>
                              ({formatCount(c)})
                            </span>
                          );
                        })()}
                      </NavLink>
                    </SidebarMenuButton>
                    {!collapsed && <HelpHint path={item.url} className="absolute left-1 top-1/2 -translate-y-1/2" />}
                  </SidebarMenuItem>
                );
              })}
              <SidebarMenuItem key="contact"><ContactMenu key={state} onRita={() => { closeSidebar(); window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: true } })); }} onHuman={closeSidebar} onFeedback={closeSidebar} /></SidebarMenuItem>
              <SidebarMenuItem key="accessibility">
                <AccessibilityMenu trigger={
                  <SidebarMenuButton
                    type="button"
                    aria-label="פתיחת תפריט נגישות"
                    className="group flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-900 hover:bg-slate-50 transition-all"
                  >
                    <Accessibility className="h-4 w-4 shrink-0 text-[#1e90ff]" />
                    {!collapsed && <span className="text-sm font-medium">נגישות</span>}
                  </SidebarMenuButton>
                } />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>
      {!collapsed && user && <SidebarFooter className="shrink-0 gap-0 border-t border-border bg-background p-0 shadow-none">
        <SidebarRitaChat />
      </SidebarFooter>}
    </Sidebar>
  );
}
