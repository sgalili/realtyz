import { CreditCoins } from '@/components/icons/CreditCoins';
import { GoogleCalendarHeroButton } from '@/components/calendar/GoogleCalendarHeroButton';
import { LayoutDashboard, Database, Link2, Pencil, Phone, Upload, MessageSquare, Gift, HelpCircle, MessageSquareText, PenLine, Settings, Share2, Users, Info, ShieldCheck } from 'lucide-react';
import { CLIENT_IMPORT_SOURCES } from '@/components/import/ImportSourcesPanel';
import { BrandIcon } from '@/components/BrandIcon';
import { ToolCountBadge } from '@/components/tasks/TaskBellIcon';
import { useInboxFavorites } from '@/hooks/useInboxFavorites';
import { useHeroSearchEmpty } from '@/lib/heroSearchAvailability';
import { useCreditWallet } from '@/hooks/useSubscription';
import { fmtCompactCredits, ilsToCredits } from '@/lib/credits';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
/**
 * Unified Hero / Control Zone shown directly under the top header on every page.
 *
 * Layout (RTL):
 *   - Visual right: Burger / nav toggle (white)
 *   - Center:       Dynamic page title (white, bold)
 *   - Visual left:  Demo switch (DEMO label inside; green=ON, grey=OFF)
 *
 * Background: solid primary blue with the white RealtyzWave at the bottom.
 * Mounted once at the layout level to avoid per-route hero "jumps".
 */
import * as React from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "@/lib/router-compat";
import { Plus, Bell as TasksBell, CalendarCheck as ToursIcon, BellRing as TasksListIcon, NotebookPen as NotesIcon, MessagesSquare as CallsIcon,
  FileSpreadsheet,
  User,
  Check,
  ArrowLeft,
  History,
  CalendarDays,
  ArrowRight,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  DownloadCloud,
  Loader2,
  RefreshCw,
  Wallet,
  Bot,
  Megaphone,
  X,
  UserPlus,
  Search,
  Star,
  ScanSearch,
} from "lucide-react";
import { SuperAdminSectionSelect } from "@/components/admin/SuperAdminSectionSelect";
import { useHeroBackTarget } from "@/lib/heroBackStack";
import { ADD_PROPERTY_BACK_EVENT, useAddingProperty, useAddingPropertyTitle } from "@/lib/addPropertyState";
import { CampaignServiceIcon } from "@/components/campaigns/CampaignServiceIcon";
import { adminSectionFromParams } from "@/lib/superAdminViewState";
import { useRitaChatHero } from "@/lib/ritaChatHero";
import { UsersAutomationButton } from "@/components/admin/users/UsersAutomationButton";
import { useAffiliatePreferences } from "@/hooks/useAffiliate";
import { useAppMode } from "@/hooks/useAppMode";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { useTasksTotal, useTaskTabCountsLive } from '@/hooks/useTasksTotal';
import { FEEDBACK_TOPICS } from '@/lib/appFeedbackPolicy';
import { useHomelyConnection } from '@/hooks/useHomelyConnection';
import { RealtyzWave } from "@/components/RealtyzWave";
import { PublicListingPublisher } from "@/components/public/PublicListingPublisher";
// CreditBalancePill moved to /billing (Packages & Payments page).
import { Button } from "@/components/ui/button";
import { UsagePriceListButton } from '@/components/billing/UsagePriceListButton';
import { AffiliateProgramHelp } from '@/components/affiliate/AffiliateProgramHelp';
import { cn } from "@/lib/utils";
import { ENTITY_ICONS, type EntityIconKey } from "@/lib/entityIcons";
import { newCampaignSearch, campaignHeroCanCreate } from '@/lib/campaignEntry';
import { campaignChannelFromSearch, campaignChannelListUrl, campaignChannelTitle } from '@/lib/campaignChannels';
import { readReturn, type ReturnState } from "@/lib/returnNav";
import { takeCampaignChatReturn } from '@/lib/campaignChatReturn';
import { readClientChatNavigation } from '@/lib/clientChatNavigation';
import { CLIENT_TYPE_NAVIGATION, clientKindOptions, clientPageKindFromPath, clientTypeCountLabel, clientTypePresentation } from '@/lib/clientTypePresentation';
import { activityAudience } from '@/lib/activityAudience';
import VoterAvatar from '@/components/VoterAvatar';
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ClientHeroIdentity = {
  open: boolean;
  leadId: string;
  name: string;
  kindLabel: string;
  kind?: string;
  kinds?: string[];
  female?: boolean;
  avatarUrl: string | null;
  phone?: string | null;
  /** WhatsApp messages with this client, shown as a count on the hero's WhatsApp button. */
  chats?: number;
};

const SOURCE_LABELS_HE: Record<string, string> = {
  yad2: "יד2",
  "yad-2": "יד2",
  yad_2: "יד2",
  manual: "ידני",
};

/** The hero magnifier on every page: while its search is open a small X sits on its top right corner, and a click closes it. */
function HeroSearchToggle({ open, label, controls, onClick, emptyKey }: { open: boolean; label: string; controls?: string; onClick: () => void; emptyKey?: string }) {
  // Nothing to search yet (the page reported an empty list under emptyKey): no magnifier.
  const listEmpty = useHeroSearchEmpty(emptyKey);
  if (listEmpty) return null;
  return <div className="relative">
    <Button size="icon" variant="ghost" aria-label={open ? 'סגירת החיפוש' : label} title={open ? 'סגירת החיפוש' : label} aria-expanded={open} aria-controls={controls} className="h-9 w-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" onClick={onClick}><Search className="!h-5 !w-5" /></Button>
    <span aria-hidden className={`pointer-events-none absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary-foreground text-[hsl(var(--page-hero-bg))] shadow transition-all duration-500 ease-out ${open ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}><X className="!h-2.5 !w-2.5" strokeWidth={3.5} /></span>
  </div>;
}

/** A magnifier whose page reports its search state with '<prefix>:search-state' and answers '<prefix>:request-search-state'. */
function EventHeroSearchButton({ prefix, toggleEvent, label, controls, emptyKey = prefix }: { prefix: string; toggleEvent: string; label: string; controls?: string; emptyKey?: string }) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const onState = (event: Event) => setOpen((event as CustomEvent<{ open?: boolean }>).detail?.open === true);
    window.addEventListener(`${prefix}:search-state`, onState);
    window.dispatchEvent(new Event(`${prefix}:request-search-state`));
    return () => window.removeEventListener(`${prefix}:search-state`, onState);
  }, [prefix]);
  return <HeroSearchToggle open={open} label={label} controls={controls} emptyKey={emptyKey} onClick={() => window.dispatchEvent(new Event(toggleEvent))} />;
}

const PropertiesHeroSearchButton = () => <EventHeroSearchButton prefix="properties" toggleEvent="properties:toggle-search" label="חיפוש נכסים" controls="inventory-search-row" />;
/** Rita's chats and calls: the sort and filter button; the cards page answers with its current choice to light the button. */
const RitaChatsHeroSortButton = () => {
  const [active, setActive] = React.useState(false);
  React.useEffect(() => {
    const on = (e: Event) => setActive(!!(e as CustomEvent<{ active?: boolean }>).detail?.active);
    window.addEventListener('rita-chats:sort-state', on);
    window.dispatchEvent(new Event('rita-chats:request-sort-state'));
    return () => window.removeEventListener('rita-chats:sort-state', on);
  }, []);
  return <Button size="icon" variant="ghost" aria-label="מיון וסינון" title="מיון וסינון" onClick={() => window.dispatchEvent(new Event('rita-chats:toggle-sort'))} className={cn('h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground', active && 'bg-primary-foreground/20')}><ArrowUpDown className="!h-6 !w-6" strokeWidth={2.2} /></Button>;
};
const RitaChatsHeroSearchButton = () => <EventHeroSearchButton prefix="rita-chats" toggleEvent="rita-chats:toggle-search" label="חיפוש צ'אטים" controls="rita-chats-search" />;
const LeadsHeroSearchButton = () => <EventHeroSearchButton prefix="leads" toggleEvent="leads:toggle-search" label="חיפוש לקוחות" controls="lead-search-drawer" />;

function usePropertyHeroSuffix(pathname: string): string {
  const { connected } = useHomelyConnection();
  const match = pathname.match(/^\/properties\/([^/]+)/);
  const id = match?.[1];
  const { data } = useQuery({
    queryKey: ["property-hero-source", id],
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: row } = await supabase.from("listings").select("source").eq("id", id!).maybeSingle();
      return (row?.source as string | null) || "";
    },
  });
  if (!data) return "";
  const key = String(data).toLowerCase().trim();
  if (key === 'homely' && !connected) return '';
  return SOURCE_LABELS_HE[key] || data;
}

function PropertiesHeroAddButton() {
  const { connected } = useHomelyConnection();
  const brokersOnly = useBrokersOnly();
  const adding = useAddingProperty();
  // While a property is being added the plus becomes the way back through the steps.
  if (adding) return <Button size="icon" variant="ghost" onClick={() => window.dispatchEvent(new Event(ADD_PROPERTY_BACK_EVENT))} className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white" aria-label="חזרה בהוספת הנכס" title="חזרה"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.2} /></Button>;
  const dispatch = (action: "manual" | "yad2" | "import" | "homely") =>
    window.dispatchEvent(new CustomEvent("properties:add", { detail: { action } }));
  // Brokers: one tap opens manual entry; Yad2 lives under "ייבוא נכסים".
  if (brokersOnly) return (
    <Button size="icon" variant="ghost" onClick={() => dispatch("manual")} className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white" aria-label="הוספת נכס" title="הוספת נכס">
      <Plus className="!h-5 !w-5" strokeWidth={2.5} />
    </Button>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white"
          aria-label="הוספת נכס"
        >
          <Plus className="!h-5 !w-5" strokeWidth={2.5} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!brokersOnly && <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent("public-publisher:open"))} className="gap-2">
          <Megaphone className="h-4 w-4" /> הוספה מיד2 או ידנית (פרסום חינם)
        </DropdownMenuItem>}
        {brokersOnly ? <>
          <DropdownMenuItem onClick={() => dispatch("yad2")} className="gap-2">
            <Link2 className="h-4 w-4" /> ייבוא מיד2
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => dispatch("manual")} className="gap-2">
            <Plus className="h-4 w-4" /> הזנה ידנית
          </DropdownMenuItem>
        </> : <>
        <DropdownMenuItem onClick={() => dispatch("manual")} className="gap-2">
          <Plus className="h-4 w-4" /> הוספת נכס ידנית
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => dispatch("yad2")} className="gap-2">
          <Link2 className="h-4 w-4" /> ייבוא מיד2 (נכס אחד או כל הנכסים)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => dispatch("import")} className="gap-2">
          <FileSpreadsheet className="h-4 w-4" /> יבוא נכסים מאקסל
        </DropdownMenuItem>
        </>}
        {connected && !brokersOnly && <DropdownMenuItem onClick={() => dispatch("homely")} className="gap-2">
          <FileSpreadsheet className="h-4 w-4" /> סנכרון מלא מהומלי
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Sale or rent properties of a client type list: the plus adds properties only, from Yad2, another CRM or by hand. */
function OwnerPropertiesHeroAddButton({ deal }: { deal: 'sale' | 'rent' | undefined }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white" aria-label="הוספת נכס">
          <Plus className="!h-5 !w-5" strokeWidth={2.5} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('public-publisher:open', { detail: { entry: 'yad2', yad2Only: true, target: deal } }))} className="gap-2">
          <span className="flex h-4 w-4 items-center justify-center rounded bg-[#ff7100] text-[7px] font-black text-white">יד2</span> יד 2
        </DropdownMenuItem>
        {/* An ad seen on Yad2 and kept for buyers or renters, with no seller or landlord client behind it. */}
        <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('public-publisher:open', { detail: { entry: 'yad2', yad2Only: true, target: 'found' } }))} className="gap-2">
          {(() => { const E = ENTITY_ICONS.foundProperties; return <E.icon className={`h-4 w-4 ${E.color}`} />; })()} נכס שמצאתי ביד 2
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.dispatchEvent(new Event('properties:import-crm'))} className="gap-2">
          <Database className="h-4 w-4 text-[hsl(214_90%_48%)]" /> תוכנת CRM אחרת
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('public-publisher:open', { detail: { entry: 'manual', target: deal } }))} className="gap-2">
          <Pencil className="h-4 w-4" /> הזנה ידנית
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LeadsHeroAddButton() {
  const { connected } = useHomelyConnection();
  const location = useLocation();
  const lockedKind = clientPageKindFromPath(location.pathname);
  const copy = clientTypePresentation(lockedKind);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    const on = () => setBusy(true);
    const off = () => setBusy(false);
    window.addEventListener("leads:busy:on", on);
    window.addEventListener("leads:busy:off", off);
    return () => {
      window.removeEventListener("leads:busy:on", on);
      window.removeEventListener("leads:busy:off", off);
    };
  }, []);
  const dispatch = (action: "manual" | "import" | "homely" | "avatars") => {
    if (busy) return;
    window.dispatchEvent(new CustomEvent("leads:add", { detail: { action } }));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          disabled={busy}
          className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-100"
          aria-label={copy.addLabel}
        >
          {busy ? (
            <Loader2 className="!h-5 !w-5 animate-spin" strokeWidth={2.5} />
          ) : (
            <Plus className="!h-5 !w-5" strokeWidth={2.5} />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => dispatch("manual")} className="gap-2" disabled={busy}>
          <User className="h-4 w-4" /> {copy.addLabel}
        </DropdownMenuItem>
        {/* Import, with the same sources as the import button on the page. */}
        <DropdownMenuLabel className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"><Upload className="h-3.5 w-3.5" /> {copy.importLabel}</DropdownMenuLabel>
        {CLIENT_IMPORT_SOURCES.map(src => <DropdownMenuItem key={src.key} onClick={() => { if (!busy) window.dispatchEvent(new CustomEvent("leads:add", { detail: { action: "import-source", source: src.key } })); }} className="gap-2 ps-6" disabled={busy}>
          {src.title}
        </DropdownMenuItem>)}
        {connected && !lockedKind && <DropdownMenuItem onClick={() => dispatch("homely")} className="gap-2" disabled={busy}>
          <DownloadCloud className="h-4 w-4" /> משיכת לקוחות מ-Homely
        </DropdownMenuItem>}

      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CampaignsHeroAddButton() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const label = 'יצירת קמפיין חדש';
  // Opened from another screen (a property card, for example): back returns there, through every
  // step of the campaign (the steps change the address and drop the navigation state, so it is kept for the visit).
  const stateOrigin = readReturn(location.state);
  // The channel picker starts a fresh visit: an older origin no longer applies.
  // A channel's history (or one property's campaigns) is a step of its own: back returns where it was opened from.
  const historyView = searchParams.get('view') === 'campaigns' || (searchParams.get('tab') === 'published' && !!searchParams.get('feed'));
  React.useEffect(() => { if (!searchParams.get('channel') && !historyView && !stateOrigin) { try { window.sessionStorage.removeItem('campaign-return'); } catch { /* optional */ } } }, [searchParams, stateOrigin]);
  React.useEffect(() => { if (stateOrigin?.returnTo) { try { window.sessionStorage.setItem('campaign-return', JSON.stringify(stateOrigin)); } catch { /* optional */ } } }, [stateOrigin?.returnTo]);
  const origin = stateOrigin ?? (() => { if (!searchParams.get('channel') && !historyView) return null; try { return readReturn(JSON.parse(window.sessionStorage.getItem('campaign-return') ?? 'null')); } catch { return null; } })();
  if (historyView) {
    const back = () => {
      if (origin?.returnTo) { try { window.sessionStorage.removeItem('campaign-return'); } catch { /* optional */ } navigate(origin.returnTo, { state: { restoreScroll: origin.returnScroll ?? 0 } }); return; }
      const idx = (window.history.state as { idx?: number } | null)?.idx;
      if (typeof idx === 'number' && idx > 0) { navigate(-1); return; }
      const next = new URLSearchParams(searchParams); next.delete('view'); next.delete('listing'); if (next.get('tab') === 'published') next.set('tab', 'broadcast');
      navigate(`${location.pathname}?${next.toString()}`);
    };
    return <Button size="icon" variant="ghost" onClick={back} aria-label="חזרה" title="חזרה" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>;
  }
  // Inside a specific channel view the hero offers a back action to the channel picker.
  if (searchParams.get('channel')) {
    return (
      <Button
        size="icon"
        variant="ghost"
        onClick={() => { if (origin?.returnTo) { try { window.sessionStorage.removeItem('campaign-return'); } catch { /* optional */ } navigate(origin.returnTo, { state: { restoreScroll: origin.returnScroll ?? 0 } }); } else setSearchParams(newCampaignSearch(), { replace: true }); }}
        data-origin-return={origin?.returnTo?.startsWith('/monitoring') ? '' : undefined}
        aria-label={origin?.returnTo ? 'חזרה' : 'חזרה לבחירת ערוץ'}
        title={origin?.returnTo ? 'חזרה' : 'חזרה לבחירת ערוץ'}
        className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
      >
        <ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} />
      </Button>
    );
  }
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => setSearchParams(newCampaignSearch(), { replace: true })}
      aria-label={label}
      title={label}
      className="h-9 w-9 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
    >
      <Plus className="!h-5 !w-5" strokeWidth={2.5} />
    </Button>
  );
}

const ROUTE_TITLES: Array<{ match: RegExp; title: string }> = [
  { match: /^\/feedback(?:\/|$)/, title: "פידבק" },
  { match: /^\/$/, title: "לוח שיווק שותפים" },
  { match: /^\/public-listings/, title: "לוח שיווק שותפים" },
  { match: /^\/my-ads/, title: "המודעות שלי" },
  { match: /^\/sharing-pool/, title: "נכסים פתוחים לשיתוף" },
  { match: /^\/developer-dashboard/, title: "הפרויקטים שלנו" },
  { match: /^\/(command-center|tasks)/, title: "מטלות" },
  { match: /^\/signatures(?:\/|$)/, title: "חתימות דיגיטליות" },
  { match: /^\/dashboard$/, title: "לוח בקרה" },
  { match: /^\/referral/, title: "מזמינים ומרוויחים" },
  { match: /^\/clients\/all/, title: "לקוחות" },
  { match: /^\/clients\/sellers/, title: "מוכרים" },
  { match: /^\/clients\/buyers/, title: "קונים" },
  { match: /^\/clients\/landlords/, title: "משכירים" },
  { match: /^\/clients\/renters/, title: "שוכרים" },
  { match: /^\/lead-crm/, title: "כרטיס לקוח" },
  { match: /^\/inbox/, title: "צ׳אטים" },
  { match: /^\/communication/, title: "צ׳אטים" },
  { match: /^\/deal-room/, title: "עסקאות" },
  { match: /^\/properties\/found/, title: "נכסים שמצאתי" },
  { match: /^\/properties\/[^/]+/, title: "פרטי נכס" },
  { match: /^\/properties/, title: "ניהול נכסים" },
  { match: /^\/automations/, title: "סטודיו אוטומציות" },
  { match: /^\/campaigns/, title: "קמפיינים" },
  { match: /^\/monitoring/, title: "ניטור והתערבות בקבוצות" },
  { match: /^\/posts/, title: "קמפיינים" },
  { match: /^\/campaign-strategy/, title: "אסטרטגיית קמפיין" },
  { match: /^\/approval(-queue)?/, title: "אישור פרסומים" },
  { match: /^\/calendar/, title: "יומן תוכן" },
  { match: /^\/sms-blast/, title: "הפצת מסרונים" },
  { match: /^\/ads/, title: "מודעות" },
  { match: /^\/live-conversations/, title: "שיחות חיות" },
  { match: /^\/knowledge/, title: "מאגר הידע" },
  { match: /^\/ai-content/, title: "מחולל תוכן" },
  { match: /^\/sentiment/, title: "ניתוח רגש" },
  { match: /^\/conversation-analytics/, title: "ניתוח שיחות" },
  { match: /^\/insights/, title: "תובנות ביצועים" },
  { match: /^\/activity-log/, title: "יומן פעילות" },
  { match: /^\/subscription/, title: "ניהול חבילה" },
  { match: /^\/finance/, title: "חיובים וחשבוניות" },
  { match: /^\/social-connect/, title: "חיבור רשתות חברתיות" },
  { match: /^\/api-settings/, title: "הגדרות API ותשתיות" },
  { match: /^\/super-admin/, title: "ממשק ניהול על" },
  { match: /^\/security/, title: "אבטחה" },
  { match: /^\/about-toraff/, title: "מה זה TORAFF?" },
  { match: /^\/faq/, title: "שאלות ותשובות" },
  { match: /^\/terms/, title: "תנאי שימוש" },
  { match: /^\/privacy-policy/, title: "מדיניות פרטיות" },
  { match: /^\/commission-mechanism/, title: "מנגנון העמלות" },
  { match: /^\/privacy/, title: "פרטיות וציות" },
  { match: /^\/team/, title: "ניהול צוות" },
  { match: /^\/partner\/posts/, title: "קמפיינים" },
  { match: /^\/partner\/chats/, title: "צ׳אטים" },
  { match: /^\/partner\/contacts/, title: "לקוחות" },
  { match: /^\/affiliate-pricing/, title: "חבילות שותפים" },
  { match: /^\/affiliate-network/, title: "שיווק שותפים" },
  { match: /^\/affiliate$/, title: "שיווק שותפים" },

  { match: /^\/settings\/branding/, title: "מיתוג הסוכנות" },
  { match: /^\/settings\/system-health/, title: "תקינות המערכת" },
  { match: /^\/leads/, title: "פניות נכנסות" },
  { match: /^\/profile/, title: "הגדרות" },
  { match: /^\/whatsapp-scan/, title: "סריקת וואטסאפ ללידים" },
  { match: /^\/billing/, title: "חבילה וחשבוניות" },
  { match: /^\/wallet/, title: "הארנק שלי" },
  { match: /^\/auth/, title: "התחברות" },
];

/** Every page title in the hero carries its page icon, in white (pages with their own icon keep it). */
const ROUTE_ICONS: { match: RegExp; icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' }> }[] = [
  { match: /^\/inbox/, icon: MessageSquare },
  { match: /^\/partner\/chats/, icon: MessageSquare },
  { match: /^\/(?:referral|invite)/, icon: Gift },
  { match: /^\/faq/, icon: HelpCircle },
  { match: /^\/feedback/, icon: MessageSquareText },
  { match: /^\/(?:partner\/)?posts/, icon: Megaphone },
  { match: /^\/signatures/, icon: PenLine },
  { match: /^\/wallet/, icon: Wallet },
  { match: /^\/profile/, icon: Settings },
  { match: /^\/affiliate/, icon: Share2 },
  { match: /^\/team/, icon: Users },
  { match: /^\/about-toraff/, icon: Info },
  { match: /^\/(?:terms|privacy)/, icon: ShieldCheck },
];

function resolvePageTitle(pathname: string): string {
  const found = ROUTE_TITLES.find((r) => r.match.test(pathname))?.title ?? "";
  return found;
}

/** The property lists, switched between from the hero's title menu: moving between them shows no back arrow. */
const PROPERTY_LIST_PAGES = /^\/(?:properties(?:\/found)?\/?(?:\?|$)|clients\/(?:all|sellers|landlords)\/?\?(?:.*&)?view=properties)/;
const MAIN_PAGES = /^\/(?:demo\/[^/]+\/?)?(?:$|dashboard\/?$|properties\/?$|properties\/found\/?$|clients\/[^/]+\/?$|lead-crm\/?$|campaigns\/?$|inbox\/?$|command-center\/?$|tasks\/?$|wallet\/?$|posts\/?$|signatures\/?$|calendar\/?$|profile\/?$|referral\/?$|our-clients\/?$|public-listings\/?$)/;

export function PageHero() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const brokersOnly = useBrokersOnly();
  const clientChat = readClientChatNavigation(location.state, searchParams.get('lead'));
  const clientChatMode = brokersOnly && location.pathname.startsWith('/inbox') && !!clientChat;
  const { user } = useAuth();
  const communityUserId = location.pathname.match(/^\/broker\/([^/]+)$/)?.[1];
  const { isPartnerMode } = useAppMode();
  const isPublicBoard = location.pathname === "/" || location.pathname.startsWith("/public-listings");
  const isMyAdsPage = location.pathname.startsWith("/my-ads");
  const myListingsPath = "/my-ads";
  const { roles, isAffiliate, isTeamMember, isPropertyOwner } = useUserRole();
  const { activeWorkspaceId, setActiveWorkspace } = useWorkspace();
  const { data: ownerAds = [] } = useQuery({
    queryKey: ['my-ads-stats', user?.id, activeWorkspaceId],
    enabled: isPublicBoard && !!user && isPropertyOwner && !isAffiliate && !isTeamMember && !!activeWorkspaceId,
    queryFn: async () => { const { data, error } = await supabase.rpc('get_my_ads_stats'); if (error) throw error; return data ?? []; },
  });
  const canSeeMyAds = isAffiliate || isTeamMember || (isPropertyOwner && ownerAds.length > 0);
  const { preferences: affiliatePrefs } = useAffiliatePreferences();
  const automationAnyOn = Boolean(affiliatePrefs.rita_auto_mode || affiliatePrefs.auto_funnel_enabled);
  const access = usePropertyPageAccess();
  const addingProperty = useAddingProperty();
  const addingPropertyTitle = useAddingPropertyTitle();
  const title = addingProperty && /\/properties\/?$/.test(location.pathname) ? addingPropertyTitle : resolvePageTitle(location.pathname);
  const isFaqPage = location.pathname === '/faq';
  const isProfilePage = location.pathname.startsWith('/profile');
  const isPostsPage = location.pathname.startsWith("/campaigns") || location.pathname.startsWith("/posts");
  const isMonitoringPage = location.pathname.startsWith('/monitoring');
  const isPropertyDetail = /^\/properties\/[^/]+/.test(location.pathname) && !location.pathname.startsWith("/properties/found");
  const isCrmPage = location.pathname.startsWith("/lead-crm") || location.pathname.startsWith("/clients/");
  // A client card opened from a client-type list shows a hero back arrow to that list.
  const [clientCardOpen, setClientCardOpen] = React.useState(false);
  const [clientHeroIdentity, setClientHeroIdentity] = React.useState<ClientHeroIdentity | null>(null);
  const [clientPhotoOpen, setClientPhotoOpen] = React.useState(false);
  const heroRootRef = React.useRef<HTMLDivElement>(null);
  const clientAvatarRef = React.useRef<HTMLElement>(null);
  const clientNameRef = React.useRef<HTMLDivElement>(null);
  const clientStripRef = React.useRef<HTMLDivElement>(null);
  const clientTrashRef = React.useRef<HTMLButtonElement>(null);
  const [clientNameEditing, setClientNameEditing] = React.useState(false);
  const [clientNameDraft, setClientNameDraft] = React.useState('');
  React.useEffect(() => {
    const onState = (e: Event) => setClientCardOpen((e as CustomEvent<boolean>).detail === true);
    const onIdentity = (e: Event) => {
      const detail = (e as CustomEvent<ClientHeroIdentity | null>).detail;
      // A re-publish of the same client (new photo, label) keeps an open photo or name edit as it is.
      setClientHeroIdentity(prev => {
        if (prev?.leadId !== (detail?.open ? detail.leadId : undefined)) {
          setClientPhotoOpen(false);
          setClientNameEditing(false);
          setClientNameDraft(detail?.name ?? '');
        }
        return detail?.open ? detail : null;
      });
    };
    window.addEventListener('client-card:state', onState);
    window.addEventListener('client-card:hero', onIdentity);
    const timer = window.setTimeout(() => window.dispatchEvent(new Event('client-card:request-hero')), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('client-card:state', onState);
      window.removeEventListener('client-card:hero', onIdentity);
    };
  }, []);
  // While the client card scrolls up, the photo shrinks into the blue band (8px above and below) and the name rises with
  // the content, keeping 8px under the band; a white strip under the band hides the content sliding beneath the name.
  React.useEffect(() => {
    if (!clientHeroIdentity) { document.documentElement.style.removeProperty('--client-sticky-top'); return; }
    // NAME_BELOW: once scrolled, the name sits 3px under the band (5px higher than the photo's 8px margin).
    const START = 16, SIZE = 80, GAP = 4, BELOW = 8, NAME_BELOW = 3, TO_TOOLBAR = 2;
    // Learned once the toolbar is held, so later frames start right instead of jumping back.
    let correction = 0;
    const apply = (scrollTop: number) => {
      const root = heroRootRef.current, avatar = clientAvatarRef.current, name = clientNameRef.current, strip = clientStripRef.current;
      if (!root || !avatar || !name || !strip) return;
      const band = root.offsetHeight, nameHeight = name.offsetHeight || 28;
      const nameStart = START + SIZE + GAP, nameEnd = band + NAME_BELOW;
      const travel = Math.max(1, nameStart - nameEnd);
      const p = Math.min(1, Math.max(0, scrollTop / travel));
      const size = SIZE + (band - 2 * BELOW - SIZE) * p;
      avatar.style.transformOrigin = 'top center';
      avatar.style.transform = `translateY(${(BELOW - START) * p}px) scale(${size / SIZE})`;
      // The name follows the content one to one, so the gap to the toolbar never changes.
      name.style.transform = `translateY(${-travel * p}px)`;
      const trash = clientTrashRef.current;
      if (trash) { trash.style.top = `${nameStart + (nameHeight - 32) / 2}px`; trash.style.transform = name.style.transform; }
      const nameBottom = nameStart + nameHeight - travel * p;
      strip.style.height = `${Math.max(0, nameBottom + TO_TOOLBAR - band)}px`;
      // The toolbar sticks right under the name. Its final place is read from the name itself on screen (where it will
      // rest once fully scrolled), against the element that really scrolls (main on some phones, the window on others).
      const toolbar = document.querySelector<HTMLElement>('[role="toolbar"][aria-label="פעולות לקוח"]');
      const sticky = toolbar?.parentElement ?? null;
      let scroller: HTMLElement | null = sticky?.parentElement ?? null;
      // Any clipping box (auto, scroll or hidden) is what a sticky element measures its top from.
      while (scroller && !/(auto|scroll|hidden)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
      const nameRect = name.getBoundingClientRect();
      const finalNameBottom = nameRect.bottom - travel * (1 - p);
      const top = Math.max(0, Math.round(finalNameBottom + TO_TOOLBAR - scrollerTop) + correction);
      document.documentElement.style.setProperty('--client-sticky-top', `${top}px`);
      lastTop = top;
      requestAnimationFrame(align);
    };
    let lastTop = 0;
    // Measured on screen after every scroll, whatever scrolls (main, the window or an app frame): once the toolbar is
    // held, its first button must sit 10px under the name, and the white strip reaches down to it so nothing shows between.
    const align = () => {
      const name = clientNameRef.current, strip = clientStripRef.current, root = heroRootRef.current;
      const toolbar = document.querySelector<HTMLElement>('[role="toolbar"][aria-label="פעולות לקוח"]');
      const sticky = toolbar?.parentElement ?? null;
      if (!name || !toolbar || !sticky) return;
      const before = sticky.previousElementSibling;
      const held = !!before && before.getBoundingClientRect().bottom < sticky.getBoundingClientRect().top - 1;
      const button = toolbar.querySelector('button');
      if (held && button) {
        const drift = Math.round(button.getBoundingClientRect().top - (name.getBoundingClientRect().bottom + 10));
        if (Math.abs(drift) >= 1) {
          correction -= drift;
          lastTop = Math.max(0, lastTop - drift);
          document.documentElement.style.setProperty('--client-sticky-top', `${lastTop}px`);
        }
      }
      if (strip && root) {
        const bandBottom = root.getBoundingClientRect().bottom;
        const gapBottom = sticky.getBoundingClientRect().top;
        const needed = Math.ceil(gapBottom - bandBottom);
        if (held && needed > strip.offsetHeight) strip.style.height = `${needed}px`;
      }
    };
    const onAnyScroll = () => requestAnimationFrame(align);
    window.addEventListener('scroll', onAnyScroll, { capture: true, passive: true });
    window.addEventListener('resize', onAnyScroll, { passive: true });
    const onScroll = (e: Event) => apply(Number((e as CustomEvent<number>).detail) || 0);
    window.addEventListener('client-card:scroll', onScroll);
    const frame = requestAnimationFrame(() => apply(0));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('client-card:scroll', onScroll);
      window.removeEventListener('scroll', onAnyScroll, { capture: true });
      window.removeEventListener('resize', onAnyScroll);
      document.documentElement.style.removeProperty('--client-sticky-top');
    };
  }, [clientHeroIdentity?.leadId, Boolean(clientHeroIdentity)]);
  React.useEffect(() => {
    setClientCardOpen(false);
    setClientHeroIdentity(null);
    setClientPhotoOpen(false);
    setClientNameEditing(false);
    setClientNameDraft('');
  }, [location.pathname]);
  // Inside a multi step screen (campaign steps, connecting personal WhatsApp...) the hero back arrow goes to the
  // previous step, exactly like that screen's own "הקודם" button, and only leaves the screen from its first step.
  React.useEffect(() => {
    const root = heroRootRef.current;
    if (!root) return;
    const onClick = (event: MouseEvent) => {
      const back = (event.target as HTMLElement | null)?.closest('button[aria-label^="חזרה"], a[aria-label^="חזרה"]');
      if (!back || !root.contains(back)) return;
      // Opened from the group monitoring page: back returns straight there, not step by step.
      if (back.hasAttribute('data-origin-return')) return;
      const step = Array.from(document.querySelectorAll<HTMLElement>('[data-step-back], button[aria-label="לשלב הקודם"]'))
        .find(el => !root.contains(el) && el.offsetParent !== null && !(el as HTMLButtonElement).disabled && !el.closest('[role="dialog"]'));
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      step.click();
    };
    root.addEventListener('click', onClick, true);
    return () => root.removeEventListener('click', onClick, true);
  });
  // Never more than one back arrow in the hero: the leftmost one stays, any other is hidden.
  React.useEffect(() => {
    const root = heroRootRef.current;
    if (!root) return;
    const apply = () => {
      const backs = Array.from(root.querySelectorAll<HTMLElement>('button[aria-label^="חזרה"], a[aria-label^="חזרה"]'))
        .filter(el => !el.closest('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]'));
      let kept = false;
      // A specific back arrow wins: the general one hides whenever another is visible.
      const general = backs.find(el => el.dataset.generalBack);
      if (general) {
        const other = backs.some(el => el !== general && !el.dataset.dupBack && el.offsetParent !== null);
        general.style.display = other ? 'none' : '';
      }
      for (const el of backs.filter(el => !el.dataset.generalBack || el.style.display !== 'none').reverse()) {
        if (el.dataset.dupBack) { el.style.display = ''; delete el.dataset.dupBack; }
        if (kept) { el.dataset.dupBack = '1'; el.style.display = 'none'; continue; }
        if (el.offsetParent !== null) kept = true;
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  });
  const isAdminImport = location.pathname.startsWith('/super-admin') && adminSectionFromParams(searchParams.get('section')) === 'import';
  const isAdminUsers = location.pathname === '/super-admin' && adminSectionFromParams(searchParams.get('section')) === 'users';
  // Remember where the user came from for this page, even after in-page
  // query changes (tabs) drop router state.
  const [origin, setOrigin] = React.useState<{ path: string; ret: ReturnState } | null>(null);
  React.useEffect(() => {
    const ret = readReturn(location.state);
    if (ret) setOrigin({ path: location.pathname, ret });
    else setOrigin((o) => (o && o.path === location.pathname ? o : null));
  }, [location.pathname, location.state]);
  React.useEffect(() => {
    const y = (location.state as ReturnState | null)?.restoreScroll;
    if (typeof y !== "number") return;
    const ts = [50, 300, 800].map((d) => window.setTimeout(() => window.scrollTo({ top: y }), d));
    return () => ts.forEach(clearTimeout);
  }, [location.key]);
  const ritaChatHero = useRitaChatHero();
  // Rita's chats list (no conversation on screen): its search on the right and its sort inside the section switcher.
  const ritaChatsList = location.pathname.startsWith('/super-admin') && searchParams.get('section') === 'rita-chats' && !ritaChatHero && !searchParams.get('user');
  // Any page reached from another page in the app offers a way back to it; a more specific back arrow, when there is one, wins.
  const heroBackTarget = useHeroBackTarget(location.pathname, typeof location.search === 'string' ? location.search : JSON.stringify(location.search ?? ''));
  // Main pages (dashboard, lists, sections) never show the general back arrow: they are reached from the menu or the dashboard.
  const showGeneralBack = !!heroBackTarget && !MAIN_PAGES.test(location.pathname);
  const crmChatReturn = (() => { if (!/^\/(lead-crm|broker)\/[^/]+/.test(location.pathname)) return null; const v = (location.state as { crmReturnTo?: unknown } | null)?.crmReturnTo; return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : null; })();
  const dashboardDestination = origin?.ret.returnTo?.split('?')[0] === '/dashboard' ? location.pathname : null;
  const goBackToOrigin = async () => {
    if (!origin) return;
    const currentIndex = location.state?.__TSR_index;
    if (dashboardDestination && typeof origin.ret.returnHistoryIndex === 'number' && typeof currentIndex === 'number' && origin.ret.returnHistoryIndex < currentIndex) {
      navigate(origin.ret.returnHistoryIndex-currentIndex);
      return;
    }
    const previousWorkspaceId = (location.state as { previousWorkspaceId?: string } | null)?.previousWorkspaceId;
    if (previousWorkspaceId && previousWorkspaceId !== activeWorkspaceId) await setActiveWorkspace(previousWorkspaceId);
    if (origin.ret.returnTo) navigate(origin.ret.returnTo, { state: { restoreScroll: origin.ret.returnScroll ?? 0 } });
  };
  const propertySuffix = usePropertyHeroSuffix(location.pathname);
  const campaignsTab = searchParams.get("tab") ?? "published";
  const isCampaignsCreate = isPostsPage && campaignsTab === "create";
  const isCampaignsCalendar = isPostsPage && campaignsTab === "calendar";
  // Property-detail title renders strictly as "פרטי נכס" — no external source
  // suffix (Homely/Webtiv/Yad2/etc.) is appended.
  void propertySuffix;
  void isPropertyDetail;
  // Inside a channel the title names it ("קמפיינים בוואטסאפ שלי") and counts only its campaigns.
  // The demo can keep the channel only in the browser's own address, so it is read from there too.
  // The demo changes the address outside the router, so the hero follows the live address (back included) and never keeps a stale channel title.
  const [liveSearch, setLiveSearch] = React.useState(() => typeof window !== "undefined" ? window.location.search : "");
  React.useEffect(() => {
    const sync = () => setLiveSearch(current => current === window.location.search ? current : window.location.search);
    window.addEventListener("popstate", sync); const timer = window.setInterval(sync, 300);
    return () => { window.removeEventListener("popstate", sync); window.clearInterval(timer); };
  }, []);
  const campaignChannel = isPostsPage && location.pathname.startsWith("/campaigns")
    ? campaignChannelFromSearch(searchParams) ?? campaignChannelFromSearch(new URLSearchParams(liveSearch))
    : null;
  const { data: sidebarCounts } = useSidebarCounts();
  // Email and SMS have no published feed of their own, yet their page is titled by the channel too.
  const composeChannel = isPostsPage && location.pathname.startsWith("/campaigns") && !campaignChannel ? (searchParams.get("channel") ?? new URLSearchParams(liveSearch).get("channel")) : null;
  const composeTitle = composeChannel === "email" ? "קמפיינים בדואר אלקטרוני" : composeChannel === "sms" ? "קמפיינים במסרונים" : null;
  // Rita's WhatsApp is the official Meta line, so its icon is Meta's.
  const heroChannelIcon = campaignChannel ? (campaignChannel === "whatsapp-official" ? "whatsapp_official" : campaignChannel.startsWith("whatsapp") ? "whatsapp" : campaignChannel) : composeTitle ? composeChannel : null;
  const displayTitle = campaignChannel ? campaignChannelTitle(campaignChannel) : composeTitle ? composeTitle : isCampaignsCreate ? "קמפיינים" : isPostsPage && location.pathname.startsWith("/campaigns") && campaignsTab === "published" ? "כל הקמפיינים" : isCampaignsCalendar ? "פרסומים מתוזמנים" : brokersOnly && (title === "מנגנון העמלות" || location.pathname === '/pricing') ? "מחירים וקרדיטים" : brokersOnly && location.pathname === '/contact' ? 'צרו קשר' : location.pathname.startsWith('/clients/all') ? 'לקוחות' : title;
  const clientPageKind = clientPageKindFromPath(location.pathname);
  const tasksTotal = useTasksTotal();
  const taskTabLive = useTaskTabCountsLive();
  const isTasksPage = /^\/(command-center|tasks)/.test(location.pathname);
  const tasksTab = isTasksPage ? searchParams.get('tab') ?? '' : '';
  const TASK_TAB_LABELS: Record<string, string> = { tours: 'סיורים', tasks: 'משימות', calls: 'שיחות', notes: 'הערות', leads: 'לקוחות', demos: 'הדגמות' };
  const categoryCountKey = location.pathname.startsWith('/clients/all') ? 'clients'
    : location.pathname.startsWith('/clients/sellers') ? 'sellers'
    : location.pathname.startsWith('/clients/buyers') ? 'buyers'
      : location.pathname.startsWith('/clients/landlords') ? 'landlords'
        : location.pathname.startsWith('/clients/renters') ? 'renters' : null;
  // People, not properties: the hero, the type dropdown and the side menu count the same clients
  // (the page's own properties tab shows the number of properties).
  const categoryCount = categoryCountKey ? (categoryCountKey === 'sellers' ? sidebarCounts?.sellerClients : categoryCountKey === 'landlords' ? sidebarCounts?.landlordClients : sidebarCounts?.[categoryCountKey])
    : /^\/(command-center|tasks)/.test(location.pathname) ? (activityAudience(roles, isPartnerMode) === 'professional' ? tasksTotal : undefined)
      : location.pathname.startsWith('/inbox') || location.pathname.startsWith('/communication') ? sidebarCounts?.chats
        : isPostsPage ? (campaignChannel ? sidebarCounts?.campaignChannels?.[campaignChannel] ?? 0 : sidebarCounts?.campaigns)
          : location.pathname.startsWith('/signatures') ? sidebarCounts?.signatures : undefined;
  const tasksTitleCount = tasksTab ? taskTabLive?.counts[tasksTab] : categoryCount;
  const displayTitleWithCount = isTasksPage
    ? `${tasksTab ? TASK_TAB_LABELS[tasksTab] ?? 'מטלות' : 'כל המטלות'}${typeof tasksTitleCount === 'number' ? ` (${tasksTitleCount})` : ''}`
    : location.pathname.startsWith('/feedback') ? (searchParams.get('topic') ?? 'משוב כללי')
    // A properties page under a client type (?view=properties) is titled and counted as properties only.
    : categoryCountKey && searchParams.get('view') === 'properties' ? (categoryCountKey === 'sellers' ? `נכסים למכירה (${sidebarCounts?.sellers ?? 0})` : categoryCountKey === 'landlords' ? `נכסים להשכרה (${sidebarCounts?.landlords ?? 0})` : `נכסים (${(sidebarCounts?.sellers ?? 0) + (sidebarCounts?.landlords ?? 0) + (sidebarCounts?.foundListings ?? 0)})`)
    : categoryCountKey ? `${displayTitle} (${clientTypeCountLabel(categoryCountKey === 'clients' ? 'all' : categoryCountKey === 'sellers' ? 'seller' : categoryCountKey === 'buyers' ? 'buyer' : categoryCountKey === 'landlords' ? 'landlord' : 'renter', sidebarCounts)})`
    : location.pathname.startsWith('/properties/found') ? `${displayTitle} (${sidebarCounts?.foundListings ?? 0})`
    : typeof categoryCount === 'number' ? `${displayTitle} (${categoryCount})` : displayTitle;
  const [inboxSearchOpen, setInboxSearchOpen] = React.useState(false);
  const inboxSection = searchParams.get('section') === 'community' || searchParams.has('community') ? 'community' : 'leads';
  React.useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<{ section: string; open: boolean }>).detail;
      if (detail?.section === inboxSection) setInboxSearchOpen(detail.open);
    };
    setInboxSearchOpen(false);
    window.addEventListener('inbox:search-state', update);
    window.dispatchEvent(new Event('inbox:request-search-state'));
    return () => window.removeEventListener('inbox:search-state', update);
  }, [inboxSection]);
  const [inboxChatOpen, setInboxChatOpen] = React.useState(
    location.pathname.startsWith('/inbox') && !!(searchParams.get('chat') || searchParams.get('lead') || searchParams.get('waChat') || searchParams.get('community') || searchParams.get('group')),
  );

  React.useEffect(() => {
    if (!location.pathname.startsWith('/inbox')) {
      setInboxChatOpen(false);
      return;
    }
    setInboxChatOpen(!!(searchParams.get('chat') || searchParams.get('lead') || searchParams.get('waChat') || searchParams.get('community') || searchParams.get('group')));
    const update = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setInboxChatOpen(detail?.open === true);
    };
    window.addEventListener('realtyz:inbox-chat-state', update);
    return () => window.removeEventListener('realtyz:inbox-chat-state', update);
  }, [location.pathname, searchParams]);

  const inboxFavorites = useInboxFavorites();
  const inboxListEmpty = useHeroSearchEmpty('inbox');
  const inboxLeadChatSlots = location.pathname.startsWith('/inbox') && inboxChatOpen && !clientChat && !searchParams.get('waChat') && !searchParams.get('community') && !searchParams.get('group') && inboxSection === 'leads';

  // On /campaigns with a lead context, CampaignCenter renders its own
  // avatar+name hero — skip the default hero to avoid a stacked duplicate.
  // The shared board has no blue title banner; the header carries its actions.
  if (communityUserId || location.pathname.startsWith('/agency/')) return null;
  if (isPublicBoard || /^\/affiliate(-network)?(\/|$)/.test(location.pathname)) return null;
  // Never render an empty blue strip: profile/FAQ hide their row, and untitled pages have no hero.
  if (!displayTitle && !location.pathname.startsWith('/super-admin') && !location.pathname.startsWith('/inbox')) return null;
  if (
    isPostsPage &&
    (searchParams.get("lead") || searchParams.get("client") || searchParams.get("voter"))
  ) {
    return null;
  }

  return (
    <div
      ref={heroRootRef}
      dir="rtl"
      data-page-hero
      className={cn("relative mb-0 w-full shrink-0 bg-[hsl(var(--page-hero-bg))] text-primary-foreground print:hidden", clientHeroIdentity ? "overflow-visible" : "overflow-hidden")}
    >
      {/* 3-zone toolbar — title is absolutely centered to the viewport so it
          stays perfectly centered regardless of side controls' widths. */}
      <div
        className={cn("app-header-content relative z-10 flex min-h-[56px] items-center justify-between gap-2 px-4 py-[10px] sm:px-6 lg:px-0")}
      >
        {/* Visual right (RTL flex start): Burger / nav toggle + AI response + optional history */}
        <div className="flex items-center gap-1">
          {/* Chats: the search and the saved favorites (their count inside the star) sit on the right side of the hero. */}
          {location.pathname.startsWith('/inbox') && !clientChatMode && !inboxChatOpen && inboxSection === 'leads' && !inboxListEmpty && <Button variant="ghost" size="icon" className="h-[46.8px] w-[46.8px] text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" aria-label={inboxSearchOpen ? 'סגירת חיפוש שיחות' : 'חיפוש שיחות'} title={inboxSearchOpen ? 'סגירת חיפוש' : 'חיפוש שיחות'} onClick={() => window.dispatchEvent(new Event('inbox:toggle-search'))}>{inboxSearchOpen ? <X className="!h-6 !w-6" /> : <Search className="!h-6 !w-6" />}</Button>}
          {location.pathname.startsWith('/inbox') && !clientChatMode && !inboxChatOpen && inboxSection === 'leads' && (inboxFavorites.data?.length ?? 0) > 0 && <Button variant="ghost" size="icon" className="h-[46.8px] w-[46.8px] text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" aria-label={`מועדפי שיחות, ${(inboxFavorites.data?.length ?? 0)} שמורים`} title="מועדפים" onClick={() => window.dispatchEvent(new Event('inbox:open-favorites'))}><span className="relative inline-flex"><Star className="!h-6 !w-6" strokeWidth={1.8} /><span aria-hidden className="absolute -right-2 -top-1.5 text-[12px] font-bold tabular-nums leading-none">{(inboxFavorites.data?.length ?? 0) > 99 ? '99+' : (inboxFavorites.data?.length ?? 0)}</span></span></Button>}
          {/* The open client chat's menu, on the hero's right. */}
          {inboxLeadChatSlots && <div id="inbox-chat-hero-actions" className="flex items-center text-primary-foreground" />}
          {/* Inside a channel's campaign pages, on the hero's right: the channel's campaign history and reports (sent, queued, scheduled). */}
          {campaignChannel && !(searchParams.get('view') === 'campaigns' || (campaignChannel !== 'whatsapp-personal' && searchParams.get('tab') === 'published')) && (
            <Button size="icon" variant="ghost" aria-label="דוחות והיסטוריית הקמפיינים בערוץ" title="דוחות והיסטוריית הקמפיינים"
              className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"
              onClick={() => navigate(campaignChannelListUrl(campaignChannel))}>
              <History className="!h-6 !w-6" strokeWidth={2.2} />
            </Button>
          )}
          {/* Dashboard: the credits balance as a wallet on the hero's right; a tap opens the credits panel under the tiles. */}
          {location.pathname === '/dashboard' && <DashboardHeroWallet />}
          {/* Wallet: the price list button on the hero's right. */}
          {location.pathname.startsWith('/wallet') && <UsagePriceListButton />}
          {/^\/(command-center|tasks)/.test(location.pathname) && <div id="tasks-hero-actions" className="flex items-center text-primary-foreground [&_button]:text-primary-foreground [&_button:hover]:bg-primary-foreground/15" />}
          {/* All campaigns: the schedule calendar sits in the hero's right side. */}
          {isPostsPage && location.pathname.startsWith("/campaigns") && campaignsTab === "published" && !campaignChannel && !composeTitle && (
            <Button size="icon" variant="ghost" aria-label="תצוגת לוח שנה" title="תצוגת לוח שנה" className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"
              onClick={() => window.dispatchEvent(new Event('rz:open-schedule-calendar'))}>
              <CalendarDays className="!h-6 !w-6" strokeWidth={2.2} />
            </Button>
          )}
          {/* Scheduled posts: the Google Calendar mark, to connect or open the synced calendar. */}
          {isCampaignsCalendar && location.pathname.startsWith("/campaigns") && !campaignChannel && !composeTitle && <GoogleCalendarHeroButton />}
          {/* Super Admin users: one automation button with the current state; it opens all the users automations together. */}
          {isAdminUsers && <HeroSearchToggle open={false} label="חיפוש משתמשים" controls="admin-users-search" emptyKey="admin-users" onClick={() => window.dispatchEvent(new Event('admin-users:search'))} />}
          {isAdminImport && <EventHeroSearchButton prefix="admin-broker-import" toggleEvent="admin-broker-import:search" label="חיפוש בייבוא ובשליחות" />}
          {access.projects && location.pathname === '/developer-dashboard' && <HeroSearchToggle emptyKey="developer-projects" open={searchParams.get('search') === '1'} label="חיפוש פרויקטים" controls="developer-project-search" onClick={() => setSearchParams(current => { const next = new URLSearchParams(current); if (next.get('search') === '1') next.delete('search'); else next.set('search', '1'); return next; }, { replace: true })} />}
          {access.properties && /^\/properties(\/found)?\/?$/.test(location.pathname) && !addingProperty && <PropertiesHeroSearchButton />}
          {(location.pathname === '/affiliate' || location.pathname.startsWith('/affiliate-network')) && <AffiliateProgramHelp />}
          {false && isMyAdsPage && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => navigate("/public-listings")}
              aria-label="חזרה ללוח שיווק שותפים"
              title="חזרה ללוח שיווק שותפים"
              className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="!h-5 !w-5 -scale-x-100" strokeWidth={2.5} />
            </Button>
          )}
          {/^\/clients\/(sellers|landlords|all)\/?$/.test(location.pathname) && searchParams.get('view') !== 'clients' && !searchParams.get('lead') && !clientCardOpen
            ? !addingProperty && <PropertiesHeroSearchButton />
            : /^\/clients\/(all|buyers|sellers|landlords|renters)\/?$/.test(location.pathname) && !searchParams.get('lead') && !clientCardOpen && !addingProperty && <LeadsHeroSearchButton />}
          {ritaChatsList && <RitaChatsHeroSearchButton />}
          {/* The global Rita on/off switch was removed from the hero on every page: automation is set per client card. */}
          {/* A user's chat in Super Admin: Rita's mode for this person, the same size and place as Rita's button elsewhere in the hero. */}
          {location.pathname.startsWith('/super-admin') && ritaChatHero?.extra && <span className="grid h-11 w-11 shrink-0 place-items-center">{ritaChatHero.extra}</span>}
          {/* Calling the client lives in the band, white, on the right, opposite the back arrow: one tap dials. */}
          {/* The client's WhatsApp chats: white logo beside the phone, with the number of WhatsApp messages; opens the chat panel in the card. */}
          {clientHeroIdentity?.phone && <button type="button" aria-label={`צ׳אט וואטסאפ עם ${clientHeroIdentity.name}`} title="צ׳אט וואטסאפ" onClick={() => window.dispatchEvent(new Event('client-card:chats'))} className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15"><BrandIcon name="whatsapp" className="h-6 w-6 [&_path]:fill-white" />{(clientHeroIdentity.chats ?? 0) > 0 && <ToolCountBadge count={clientHeroIdentity.chats ?? 0} />}</button>}
          {clientHeroIdentity?.phone && <a href={`tel:${clientHeroIdentity.phone}`} aria-label={`חיוג אל ${clientHeroIdentity.name}`} title="חיוג ללקוח" className="inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15"><Phone className="h-6 w-6" strokeWidth={2.2} /></a>}
          {/* An open chat: the back arrow sits on the right, pointing right; the chat menu moves to the left. */}
          {location.pathname.startsWith('/inbox') && inboxChatOpen && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                const campaignReturn = takeCampaignChatReturn(searchParams.get('waChat'));
                if (campaignReturn) { navigate(campaignReturn.returnTo); return; }
                if (clientChat) {
                  navigate(clientChat.returnTo, { state: { restoreScroll: clientChat.returnScroll ?? 0, ...(clientChat.profileReturnLeadId ? { profileReturnLeadId: clientChat.profileReturnLeadId } : {}) } });
                  return;
                }
                window.dispatchEvent(new Event('realtyz:inbox-back'));
                navigate('/inbox', { replace: true });
              }}
              aria-label={clientChat ? 'חזרה לכרטיס הלקוח' : 'חזרה לרשימת השיחות'}
              title={clientChat ? 'חזרה לכרטיס הלקוח' : 'חזרה לרשימת השיחות'}
              className="h-9 w-9 rounded-full text-white hover:bg-white/15 hover:text-white"
            >
              <ArrowRight className="!h-6 !w-6" strokeWidth={2.2} />
            </Button>
          )}
          {/* Yad2 scraping balance — owners / super admins, and ONLY on /properties. */}
          {isPublicBoard && user && canSeeMyAds && (
            <Button
              asChild
              variant="link"
              className="h-auto gap-0 p-0 text-sm font-semibold text-white hover:text-white/90"
            >
              <Link to={myListingsPath}>
                <ChevronRight className="!h-4 !w-4" strokeWidth={2.5} />
                המודעות שלי
              </Link>
            </Button>
          )}
        </div>

        {/* Absolute-centered page title — locked to screen center. On Super
            Admin the section switcher takes the title's place. */}
        {location.pathname.startsWith('/super-admin') && ritaChatHero ? (
          <div className="absolute left-1/2 top-1/2 flex max-w-[60vw] -translate-x-1/2 -translate-y-1/2 items-center gap-2">
            {/* Photo and name together open the person's own CRM card; its back arrow returns to this chat. */}
            {ritaChatHero.onAvatar
              ? <button type="button" onClick={ritaChatHero.onAvatar} aria-label={`כרטיס הלקוח של ${ritaChatHero.name}`} title="כרטיס הלקוח" className="flex min-w-0 items-center gap-2 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary-foreground/60"><VoterAvatar fullName={ritaChatHero.name} profilePictureUrl={ritaChatHero.avatarUrl} className="h-9 w-9 shrink-0" fallbackClassName="bg-primary-foreground text-primary" textClassName="text-xs" /><span className="truncate text-lg font-bold tracking-tight text-primary-foreground sm:text-xl">{ritaChatHero.name}</span></button>
              : <><VoterAvatar fullName={ritaChatHero.name} profilePictureUrl={ritaChatHero.avatarUrl} className="h-9 w-9 shrink-0" fallbackClassName="bg-primary-foreground text-primary" textClassName="text-xs" /><h1 className="truncate text-lg font-bold tracking-tight text-primary-foreground sm:text-xl">{ritaChatHero.name}</h1></>}
          </div>
        ) : location.pathname.startsWith('/super-admin') ? (
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            {/* An action of the section sits over the switcher's end, so its drop down arrow steps aside. */}
            <SuperAdminSectionSelect hideChevron={isAdminUsers || isAdminImport || ritaChatsList} start={isAdminUsers ? <UsersAutomationButton compact /> : undefined} />
          </div>
        ) : location.pathname.startsWith('/inbox') ? (
          <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1">
            {inboxLeadChatSlots ? <div id="inbox-chat-hero-title" className="flex max-w-[60vw] items-center gap-2" /> : clientChat ? <div className="flex max-w-[52vw] items-center gap-2"><VoterAvatar fullName={clientChat.name} profilePictureUrl={clientChat.avatarUrl ?? null} className="h-9 w-9 shrink-0" fallbackClassName="bg-primary-foreground text-primary" textClassName="text-xs" /><h1 className="truncate text-lg font-bold tracking-tight text-primary-foreground sm:text-xl">{clientChat.name}</h1></div> : <h1 className="whitespace-nowrap text-xl font-bold text-primary-foreground sm:text-2xl">{displayTitleWithCount}</h1>}
          </div>
        ) : true ? (
          // The wallet balance sits on the right of the band, clear of the price list and the back arrow.
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            {clientHeroIdentity ? null : addingProperty && !/\/properties\/?$/.test(location.pathname) ? (
              // The add property panel open on any page: the header names what is on screen.
              <h1 className="whitespace-nowrap text-center text-xl font-bold tracking-tight text-primary-foreground sm:text-2xl">{addingPropertyTitle}</h1>
            ) : location.pathname.startsWith('/feedback') ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <h1 className="whitespace-nowrap text-center tracking-tight text-primary-foreground">
                    <button type="button" className="inline-flex items-center gap-1 rounded-md text-xl font-bold outline-hidden focus-visible:ring-0 sm:text-2xl" aria-label={`בחירת נושא המשוב, הנוכחי ${displayTitleWithCount}`}>
                      {displayTitleWithCount}<ChevronDown className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </h1>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="border-0 shadow-lg">
                  {FEEDBACK_TOPICS.map(topic => <DropdownMenuItem key={topic} onSelect={() => setSearchParams(current => { const next = new URLSearchParams(current); next.set('topic', topic); return next; }, { replace: true })} className={cn('text-base', displayTitleWithCount === topic && 'font-bold')}>{topic}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : isTasksPage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <h1 className="whitespace-nowrap text-center tracking-tight text-primary-foreground">
                    <button type="button" className="inline-flex items-center gap-1 rounded-md text-xl font-bold outline-hidden focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-0 sm:text-2xl" aria-label={`מעבר בין סוגי המטלות, הנוכחי ${displayTitleWithCount}`}>
                      {displayTitleWithCount}<ChevronDown className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </h1>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="border-0 shadow-lg">
                  {([['', 'כל המטלות'], ...((taskTabLive?.tabs ?? ['tours', 'tasks', 'calls', 'notes']).map(tab => [tab, TASK_TAB_LABELS[tab] ?? tab]))] as Array<[string, string]>).map(([tab, label]) => {
                    const count = tab ? taskTabLive?.counts[tab] : tasksTotal;
                    const TabIcon = tab === 'tours' ? ToursIcon : tab === 'tasks' ? TasksListIcon : tab === 'notes' ? NotesIcon : tab === 'calls' ? CallsIcon : TasksBell;
                    const tone = tab === 'tours' ? 'text-sale' : tab === 'tasks' ? 'text-[hsl(270_70%_55%)]' : tab === 'notes' ? 'text-[#0b3982]' : tab === 'calls' ? 'text-lead-phone' : 'text-[hsl(var(--tasks-purple))]';
                    return <DropdownMenuItem key={label} onSelect={() => navigate(tab ? `/tasks?tab=${tab}` : '/tasks')} className={cn('min-w-52 justify-between gap-6 text-base', tasksTab === tab && 'font-bold')}><span className="flex items-center gap-2"><TabIcon className={cn('h-5 w-5', tone)} />{label}</span>{typeof count === 'number' && <span className="font-bold tabular-nums">{count}</span>}</DropdownMenuItem>;
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : location.pathname.startsWith('/clients/all') ? (
              // All clients and all properties: the title and count only, no drop down (the labels below filter in place).
              <h1 className="inline-flex items-center gap-1 whitespace-nowrap text-center text-xl font-bold tracking-tight text-primary-foreground sm:text-2xl">
                {(() => { const E = ENTITY_ICONS[searchParams.get('view') === 'properties' ? 'properties' : 'clients']; return <E.icon className="ms-0.5 h-5 w-5 shrink-0 text-white sm:h-6 sm:w-6" aria-hidden="true" />; })()}{displayTitleWithCount}
              </h1>
            ) : clientPageKind || location.pathname.startsWith('/properties/found') ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <h1 className="whitespace-nowrap text-center tracking-tight text-primary-foreground">
                    <button type="button" className="inline-flex items-center gap-1 rounded-md text-xl font-bold outline-hidden focus:outline-hidden focus-visible:outline-hidden focus-visible:ring-0 sm:text-2xl" aria-label={`מעבר בין סוגי לקוחות, הנוכחי ${displayTitleWithCount}`}>
                      {(() => {
                        // The page's own icon from the menu, in white, before the title.
                        const props = searchParams.get('view') === 'properties';
                        const p = location.pathname;
                        const entity: EntityIconKey = p.startsWith('/properties/found') ? 'foundProperties'
                          : p.startsWith('/clients/sellers') ? (props ? 'saleProperties' : 'sellers')
                          : p.startsWith('/clients/landlords') ? (props ? 'rentProperties' : 'landlords')
                          : p.startsWith('/clients/buyers') ? 'buyers'
                          : p.startsWith('/clients/renters') ? 'renters'
                          : props ? 'properties' : 'clients';
                        const E = ENTITY_ICONS[entity];
                        return <E.icon className="ms-0.5 h-5 w-5 shrink-0 text-white sm:h-6 sm:w-6" aria-hidden="true" />;
                      })()}{displayTitleWithCount}<ChevronDown className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </h1>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" className="min-w-60 border-0 shadow-lg">
                  {/* The same two groups, icons and colors as the side menu: clients and their types, then properties. */}
                  {(() => {
                    const view = searchParams.get('view');
                    const here = (path: string) => { const [p, q] = path.split('?'); if (location.pathname !== p) return false; const want = new URLSearchParams(q ?? '').get('view'); return !want || want === (view ?? 'clients'); };
                    const groups: { title: string; path: string; entity: EntityIconKey; count: number | undefined; subs: { title: string; path: string; entity: EntityIconKey; count: number | undefined }[] }[] = [
                      { title: 'לקוחות', path: '/clients/all', entity: 'clients', count: sidebarCounts?.clients, subs: [
                        { title: 'מוכרים', path: '/clients/all?kind=seller', entity: 'sellers', count: sidebarCounts?.sellerClients },
                        { title: 'קונים', path: '/clients/all?kind=buyer', entity: 'buyers', count: sidebarCounts?.buyers },
                        { title: 'משכירים', path: '/clients/all?kind=landlord', entity: 'landlords', count: sidebarCounts?.landlordClients },
                        { title: 'שוכרים', path: '/clients/all?kind=renter', entity: 'renters', count: sidebarCounts?.renters },
                      ] },
                      { title: 'נכסים', path: '/clients/all?view=properties', entity: 'properties', count: undefined, subs: [
                        { title: 'נכסים למכירה', path: '/clients/all?view=properties&deal=sale', entity: 'saleProperties', count: sidebarCounts?.sellers },
                        { title: 'נכסים להשכרה', path: '/clients/all?view=properties&deal=rent', entity: 'rentProperties', count: sidebarCounts?.landlords },
                        { title: 'נכסים שמצאתי', path: '/clients/all?view=properties&deal=found', entity: 'foundProperties', count: sidebarCounts?.foundListings },
                      ] },
                    ];
                    // Each page shows only its own family: properties pages the three property kinds, client pages the clients.
                    const onProperties = view === 'properties' || location.pathname.startsWith('/properties/found');
                    return groups.filter(g => (g.entity === 'properties') === onProperties).map((g, gi) => {
                      const total = g.count ?? g.subs.reduce((a, b) => a + (b.count ?? 0), 0);
                      const GE = ENTITY_ICONS[g.entity];
                      return <div key={g.title}>
                        {gi > 0 && <DropdownMenuSeparator />}
                        {g.entity !== 'properties' && <DropdownMenuItem onSelect={() => navigate(g.path)} className={cn('gap-2 text-base font-semibold', g.path === '/clients/all' && location.pathname === '/clients/all' && 'font-bold')}>
                          <GE.icon className={cn('h-5 w-5 shrink-0', GE.color)} aria-hidden /><span>{g.title}</span>
                          <span dir="ltr" className="ms-auto tabular-nums text-muted-foreground">({total.toLocaleString('he-IL')})</span>
                        </DropdownMenuItem>}
                        {g.subs.map(sub => { const E = ENTITY_ICONS[sub.entity]; return (
                          <DropdownMenuItem key={sub.path} onSelect={() => navigate(sub.path)} className={cn('gap-2 text-base', g.entity === 'properties' ? 'ps-2' : 'ps-7', here(sub.path) && 'font-bold')}>
                            <E.icon className={cn('h-5 w-5 shrink-0', E.color)} aria-hidden /><span>{sub.title}</span>
                            <span dir="ltr" className="ms-auto tabular-nums text-muted-foreground">({(sub.count ?? 0).toLocaleString('he-IL')})</span>
                          </DropdownMenuItem>); })}
                      </div>;
                    });
                  })()}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <h1 className="whitespace-nowrap text-center text-xl font-bold tracking-tight text-primary-foreground sm:text-2xl">
                {location.pathname.startsWith('/wallet') ? <WalletHeroBalance fallback={displayTitle} /> : location.pathname.startsWith('/campaigns') ? (
                  <button type="button" className="rounded-md outline-hidden hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary-foreground/60" aria-label={`צפייה ב${displayTitleWithCount}`} onClick={() => navigate(campaignChannelListUrl(campaignChannel))}><span className="inline-flex items-center gap-2">{heroChannelIcon ? <span className="grid h-7 w-7 place-items-center rounded-md bg-white"><CampaignServiceIcon channel={heroChannelIcon} className="h-5 w-5" /></span> : <Megaphone className="h-5 w-5 shrink-0 text-white sm:h-6 sm:w-6" strokeWidth={2} aria-hidden="true" />}{displayTitleWithCount}</span></button>
                ) : location.pathname === '/dashboard' ? (
                  <span className="inline-flex items-center gap-1.5"><LayoutDashboard className="h-5 w-5 shrink-0 text-white sm:h-6 sm:w-6" strokeWidth={2} aria-hidden="true" />{displayTitleWithCount}</span>
                ) : (() => { const PageIcon = ROUTE_ICONS.find(row => row.match.test(location.pathname.replace(/^\/demo\/[^/]+/, '')))?.icon; return PageIcon ? <span className="inline-flex items-center gap-1.5"><PageIcon className="h-5 w-5 shrink-0 text-white sm:h-6 sm:w-6" strokeWidth={2} aria-hidden="true" />{displayTitleWithCount}</span> : displayTitleWithCount; })()}
              </h1>
            )}
          </div>
        ) : null}

        {/* Visual left (RTL flex end): page-specific action button */}
        <div className="relative z-30 flex items-center justify-end gap-2" style={{ marginLeft: "-5px" }}>
          {ritaChatsList && <RitaChatsHeroSortButton />}
          {isTasksPage && tasksTab && <Button size="icon" variant="ghost" onClick={() => navigate('/tasks')} aria-label="חזרה לכל המטלות" title="חזרה לכל המטלות" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          
          {location.pathname === '/signatures' && <Button size="icon" variant="ghost" aria-label="מסמך חדש לחתימה" title="מסמך חדש לחתימה" className="h-9 w-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" onClick={() => window.dispatchEvent(new Event('signatures:new'))}><Plus className="h-5 w-5" /></Button>}
          {isAdminUsers && <Button size="icon" variant="ghost" aria-label="הוסף משתמש" title="הוסף משתמש" className="h-9 w-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" onClick={() => window.dispatchEvent(new Event('admin-users:add'))}><UserPlus className="h-5 w-5" /></Button>}
          {isAdminImport && <Button size="icon" variant="ghost" aria-label="איתור וייבוא" title="איתור וייבוא" className="h-9 w-9 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" onClick={() => window.dispatchEvent(new Event('admin-broker-import:new'))}><ScanSearch className="h-5 w-5" /></Button>}
          {location.pathname.startsWith('/inbox') && !clientChatMode && !inboxChatOpen && <Button variant="ghost" size="icon" className="h-[46.8px] w-[46.8px] text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" aria-label="הוסף צ׳אט" title="הוסף צ׳אט" onClick={() => window.dispatchEvent(new Event('inbox:add-user'))}><UserPlus className="!h-[26px] !w-[26px]" /></Button>}
          {/* Wallet top up: a green button at the top of the page itself. */}
          {isPublicBoard && !user && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                navigate('/auth', {
                  state: { returnTo: location.pathname + location.search },
                })
              }
              aria-label="הרשמה או התחברות"
              className="h-8 border-0 bg-transparent px-1 text-sm font-semibold text-primary-foreground shadow-none hover:bg-transparent hover:text-primary-foreground/80"
            >
              הרשמה / התחברות
            </Button>
          )}
          {/^\/affiliate(\/|$)/.test(location.pathname) || location.pathname.startsWith("/affiliate-network") ? (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => navigate("/wallet", { state: { walletReturnTo: location.pathname + location.search } })}
              aria-label="הארנק שלי"
              title="הארנק שלי"
              className="h-9 w-9 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
            >
              <Wallet className="!h-5 !w-5" strokeWidth={2.5} />
            </Button>
          ) : null}
          {/* The open chat's menu, on the left of the band. */}
          {clientChatMode && <div id="client-chat-hero-actions" className="flex items-center text-primary-foreground" />}
          {access.properties && location.pathname === "/properties" && <PropertiesHeroAddButton />}
          {location.pathname.startsWith('/campaigns') && searchParams.get('view') === 'campaigns' && searchParams.get('channel') === 'whatsapp' && searchParams.get('wa') !== 'official' && (
            <Button size="icon" variant="ghost" aria-label="חזרה ליצירת קמפיין" title="חזרה ליצירת קמפיין"
              className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"
              onClick={() => navigate('/campaigns?tab=broadcast&channel=whatsapp&wa=personal')}>
              <ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} />
            </Button>
          )}
          {access.projects && location.pathname === "/developer-dashboard" && (
            <Button size="icon" variant="ghost" aria-label="הוספת פרויקט" title="הוספת פרויקט"
              className="h-9 w-9 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
              onClick={() => window.dispatchEvent(new Event('developer-projects:add'))}>
              <Plus className="!h-5 !w-5" strokeWidth={2.5} />
            </Button>
          )}
          {!dashboardDestination && origin && location.pathname === '/developer-dashboard' && (
            <Button size="icon" variant="ghost" onClick={() => void goBackToOrigin()} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>
          )}
          {/* The add property panel open outside /properties: the plus becomes the way back through its steps. */}
          {addingProperty && location.pathname !== '/properties' && <Button size="icon" variant="ghost" onClick={() => window.dispatchEvent(new Event(ADD_PROPERTY_BACK_EVENT))} className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white" aria-label="חזרה בהוספת הנכס" title="חזרה"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {isCrmPage && !clientCardOpen && !addingProperty && !/^\/lead-crm\/[^/]+/.test(location.pathname) && (searchParams.get('view') === 'properties'
            ? <OwnerPropertiesHeroAddButton deal={clientPageKindFromPath(location.pathname) === 'seller' || searchParams.get('deal') === 'sale' ? 'sale' : clientPageKindFromPath(location.pathname) === 'landlord' || searchParams.get('deal') === 'rent' ? 'rent' : undefined} />
            : <LeadsHeroAddButton />)}
          {/* CRM back appears only for an explicit internal origin; direct sidebar entry has none. */}
          {location.pathname.startsWith('/clients/') && clientCardOpen && <Button size="icon" variant="ghost" onClick={() => window.dispatchEvent(new Event('client-card:back'))} aria-label="חזרה לרשימה" title="חזרה לרשימה" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {ritaChatHero?.onBack && location.pathname.startsWith('/super-admin') && <Button size="icon" variant="ghost" onClick={ritaChatHero.onBack} aria-label={ritaChatHero.backLabel ?? "חזרה לצ'אטים ושיחות עם ריטה"} title={ritaChatHero.backLabel ?? "חזרה לצ'אטים ושיחות עם ריטה"} className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {crmChatReturn && <Button size="icon" variant="ghost" onClick={() => { const st = (location.state as { crmReturnState?: unknown } | null)?.crmReturnState; navigate(crmChatReturn, st && typeof st === 'object' ? { state: st as never } : undefined); }} aria-label="חזרה לשיחה" title="חזרה לשיחה" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {/* A client card always offers a way back, however it was reached: the saved origin, else browser history, else the clients list. */}
          {/^\/lead-crm\/[^/]+/.test(location.pathname) && !crmChatReturn && !dashboardDestination && <Button size="icon" variant="ghost" onClick={() => { if (origin) { void goBackToOrigin(); return; } const index = (location.state as { __TSR_index?: number } | null)?.__TSR_index; if ((typeof index === 'number' && index > 0) || window.history.length > 1) navigate(-1); else navigate('/clients/buyers'); }} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {isPostsPage && <div id="campaign-hero-back" className="flex items-center" />}
          {isPostsPage && (searchParams.get('view') === 'campaigns' || campaignHeroCanCreate(searchParams, sidebarCounts ? sidebarCounts.campaigns > 0 : undefined)) && <CampaignsHeroAddButton />}
          {isMonitoringPage && <Button size="icon" variant="ghost" onClick={() => { const currentIndex = location.state?.__TSR_index; if (typeof currentIndex === 'number' && currentIndex > 0) navigate(-1); else navigate('/campaigns?tab=create'); }} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 rounded-full text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} /></Button>}
          {!dashboardDestination && origin && !(ritaChatHero && location.pathname.startsWith('/super-admin')) && !isCrmPage && !clientChatMode && !isPropertyDetail && !isPostsPage && !isMonitoringPage && !location.pathname.startsWith('/developer-dashboard') && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void goBackToOrigin()}
              aria-label="חזרה למסך הקודם"
              title="חזרה למסך הקודם"
              className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} />
            </Button>
          )}
          {!dashboardDestination && isPropertyDetail && (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
                navigate(returnTo || "/properties");
              }}
              aria-label="חזרה למסך הקודם"
              className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"
            >
              <ArrowLeft className="!h-7 !w-7" strokeWidth={2.5} />
            </Button>
          )}
          {dashboardDestination === location.pathname && <Button size="icon" variant="ghost" aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground" onClick={() => void goBackToOrigin()}><ArrowLeft className="!h-7 !w-7" /></Button>}
          {/* The general way back, leftmost and pointing left; any specific back arrow wins over it. */}
          {/* The Yad2 finds page: a way back to the dashboard. */}
          {/\/properties\/found\/?$/.test(location.pathname) && !addingProperty && heroBackTarget && !PROPERTY_LIST_PAGES.test(heroBackTarget) && <Button size="icon" variant="ghost" onClick={() => navigate(heroBackTarget)} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.2} /></Button>}
          {showGeneralBack && !addingProperty && <Button size="icon" variant="ghost" data-general-back="1" onClick={() => navigate(heroBackTarget!)} aria-label="חזרה למסך הקודם" title="חזרה למסך הקודם" className="h-10 w-10 rounded-full text-white hover:bg-white/15 hover:text-white"><ArrowLeft className="!h-7 !w-7" strokeWidth={2.2} /></Button>}
        </div>
      </div>
      {clientHeroIdentity && (
        <div ref={clientStripRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full z-[35] bg-background" style={{ height: 78 }} />
      )}
      {clientHeroIdentity && (
        <div className="absolute left-1/2 top-4 z-40 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center text-foreground">
          {clientHeroIdentity.avatarUrl ? (
            <button
              ref={clientAvatarRef as React.RefObject<HTMLButtonElement>}
              type="button"
              aria-label={`פתיחת תמונת הפרופיל של ${clientHeroIdentity.name}`}
              title="פתיחת תמונת הפרופיל במסך מלא"
              className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setClientPhotoOpen(true)}
            >
              <VoterAvatar fullName={clientHeroIdentity.name} profilePictureUrl={clientHeroIdentity.avatarUrl} className="h-20 w-20 border-4 border-background" fallbackClassName="bg-muted text-foreground" textClassName="text-xl" />
            </button>
          ) : <span ref={clientAvatarRef as React.RefObject<HTMLSpanElement>} className="shrink-0"><VoterAvatar fullName={clientHeroIdentity.name} className="h-20 w-20 border-4 border-background" fallbackClassName="bg-muted text-foreground" textClassName="text-xl" /></span>}
          <div ref={clientNameRef} data-client-hero-name className="mt-1 flex min-h-7 max-w-full items-center justify-center">
            {clientNameEditing ? <form className="flex min-w-0 items-center gap-1" onSubmit={event => { event.preventDefault(); const name = clientNameDraft.trim(); if (!name) return; window.dispatchEvent(new CustomEvent('client-card:rename', { detail: { leadId: clientHeroIdentity.leadId, name } })); setClientNameEditing(false); }}>
              <input autoFocus aria-label="שם הלקוח המלא" value={clientNameDraft} onChange={event => setClientNameDraft(event.target.value)} className="h-9 w-[38vw] max-w-48 rounded-md border border-border bg-background px-2 text-base font-bold text-foreground" />
              <button type="submit" aria-label="שמירת שם הלקוח" title="שמירת שם הלקוח" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-success hover:bg-success/10"><Check className="h-5 w-5" /></button>
              <button type="button" aria-label="ביטול עריכת השם" title="ביטול" onClick={() => { setClientNameDraft(clientHeroIdentity.name); setClientNameEditing(false); }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted"><X className="h-5 w-5" /></button>
            </form> : <h1 className="whitespace-nowrap text-center text-lg font-bold tracking-tight text-foreground sm:text-xl"><button type="button" aria-label={`עריכת שם הלקוח ${clientHeroIdentity.name}`} title="עריכת שם הלקוח" onClick={() => { setClientNameDraft(clientHeroIdentity.name); setClientNameEditing(true); }}>{clientHeroIdentity.name}</button><button type="button" aria-label="עריכת השם המלא" title="עריכת השם המלא" className="ms-1 inline-flex h-7 w-7 items-center justify-center rounded-md align-middle text-muted-foreground/40 hover:bg-muted hover:text-foreground" onClick={() => { setClientNameDraft(clientHeroIdentity.name); setClientNameEditing(true); }}><Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /></button><DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><button type="button" aria-label={`שינוי סוג הלקוח, כרגע ${clientHeroIdentity.kindLabel}`} title="שינוי סוג הלקוח" className="ms-1 align-middle text-base font-semibold leading-tight hover:opacity-80" style={{ color: 'hsl(var(--primary))', borderBottom: '1.5px solid currentColor' }}>{clientHeroIdentity.kindLabel}</button></DropdownMenuTrigger><DropdownMenuContent align="center" className="min-w-44"><DropdownMenuLabel className="text-sm font-semibold text-muted-foreground">אפשר לסמן יותר מסוג אחד</DropdownMenuLabel>{clientKindOptions(Boolean(clientHeroIdentity.female), brokersOnly).map(option => { const on = (clientHeroIdentity.kinds?.length ? clientHeroIdentity.kinds : [clientHeroIdentity.kind]).includes(option.kind); return <DropdownMenuCheckboxItem key={option.kind} checked={on} onSelect={event => { event.preventDefault(); window.dispatchEvent(new CustomEvent('client-card:set-kind', { detail: { leadId: clientHeroIdentity.leadId, kind: option.kind } })); }} className={cn('text-base', on && 'font-bold text-primary')}>{option.label}</DropdownMenuCheckboxItem>; })}</DropdownMenuContent></DropdownMenu></h1>}
          </div>
        </div>
      )}
      {false && location.pathname.startsWith('/profile') && (
        <div id="profile-hero-tabs" className="relative z-20 mx-auto w-full max-w-4xl px-4 py-[10px] sm:px-6" />
      )}
      {isFaqPage && (
        <div id="faq-hero-tabs" className="relative z-20 mx-auto w-full max-w-3xl px-4 py-[10px] sm:px-6" />
      )}
      {clientHeroIdentity?.avatarUrl && (
        <Dialog open={clientPhotoOpen} onOpenChange={setClientPhotoOpen}>
          <DialogContent dir="rtl" className="fixed left-0 top-0 grid h-dvh w-screen max-w-none translate-x-0 translate-y-0 place-items-center border-0 bg-background p-16 sm:rounded-none [&>div.sticky]:hidden" aria-label={`תמונת הפרופיל של ${clientHeroIdentity.name}`}>
            <DialogHeader className="sr-only">
              <DialogTitle>תמונת הפרופיל של {clientHeroIdentity.name}</DialogTitle>
              <DialogDescription>התמונה מוצגת במסך מלא. לסגירה יש ללחוץ על כפתור הסגירה.</DialogDescription>
            </DialogHeader>
            <DialogClose aria-label="סגירת התמונה" title="סגירה" className="absolute end-4 top-[max(1rem,env(safe-area-inset-top))] z-[60] flex h-12 w-12 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-lg">
              <X className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            </DialogClose>
            <img src={clientHeroIdentity.avatarUrl} alt={`תמונת הפרופיל של ${clientHeroIdentity.name}`} className="max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-2rem)] object-contain" onClick={() => setClientPhotoOpen(false)} />
          </DialogContent>
        </Dialog>
      )}

      {/* Decorative wave at the bottom edge — fill matches the page surface
          (#f1f5f9) so the wave melts seamlessly into the content below. */}
    </div>
  );
}

export default PageHero;


/** Live wallet balance as the wallet page title: the credits centred, "יתרתך:" beside them. */
/** The dashboard's credits balance in the hero: a white wallet and the number; opens the credits panel on the page. */
function DashboardHeroWallet() {
  const { data: wallet } = useCreditWallet();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const onState = (e: Event) => setOpen((e as CustomEvent<boolean>).detail === true);
    window.addEventListener('dashboard:credits-open', onState);
    return () => window.removeEventListener('dashboard:credits-open', onState);
  }, []);
  const credits = wallet ? Math.floor(ilsToCredits(wallet.balance ?? 0)) : undefined;
  return (
    <button type="button" aria-expanded={open} aria-label="יתרת קרדיטים" title="יתרת קרדיטים"
      onClick={() => window.dispatchEvent(new Event('dashboard:toggle-credits'))}
      className="-ms-1 inline-flex h-10 items-center gap-1 rounded-full px-1 text-white transition hover:bg-white/15">
      <CreditCoins className="h-[22px] w-[22px] shrink-0" strokeWidth={2} aria-hidden />
      <span className="text-base font-bold tabular-nums">{credits === undefined ? '·' : credits.toLocaleString('he-IL')}</span>
      <span className="text-xs font-normal text-white/85">קרדיטים</span>
    </button>
  );
}

function WalletHeroBalance({ fallback }: { fallback: string }) {
  const { data: wallet, isLoading } = useCreditWallet();
  if (isLoading || !wallet) return <>{fallback}</>;
  // The whole balance, daily bonus included. The credits sit in the exact middle of the screen, "יתרתך:" just to their right.
  return <span dir="rtl" className="relative inline-block whitespace-nowrap leading-tight">
    <span>{fmtCompactCredits(ilsToCredits(wallet.balance ?? 0), 2)}</span>
    <span className="absolute left-full top-1/2 ms-0 -translate-y-1/2 pl-1.5 text-sm font-normal text-primary-foreground/80">יתרתך:</span>
  </span>;
}
