import { useEffect } from 'react';
import { safeChannel, removeChannelSafe } from '@/lib/safeRealtime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Tooltip as UiTooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Building2, Flame, CalendarCheck2, Trophy, MapPin, HelpCircle, Eye, MessageCircle, Home, AlertCircle, Sparkles, Users, Megaphone, Bell, Wallet, UserSearch, Sun, CalendarRange, Hourglass, CalendarX2, CircleCheckBig, MessageSquare, BellRing, UserPlus, CalendarCheck } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { DashboardHomeTiles } from '@/components/dashboard/DashboardHomeTiles';
import { useTasksTotal } from '@/hooks/useTasksTotal';
import { useCreditWallet } from '@/hooks/useSubscription';
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { format, formatDistanceToNow, startOfMonth, subHours } from 'date-fns';
import { he } from 'date-fns/locale';
import { useAuth } from '@/hooks/useAuth';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { TERMINAL_LISTING_STATUSES } from '@/lib/publicationSettings';
import { PendingListingsCard } from '@/components/PendingListingsCard';
import { CollapsibleSection } from '@/components/dashboard/CollapsibleSection';


import { MatchProgressCard } from '@/components/dashboard/MatchProgressCard';
import { AutoMatchesCard } from '@/components/dashboard/AutoMatchesCard';
import { ListingVisibilityManagerCard } from '@/components/listings/ListingVisibilityManagerCard';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { RecruitmentDashboard } from '@/components/dashboard/RecruitmentDashboard';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { ilsToCredits } from '@/lib/credits';
import { useUserRole } from '@/hooks/useUserRole';
import { useAppMode } from '@/hooks/useAppMode';
import { activityAudience } from '@/lib/activityAudience';
import MyAds from '@/pages/MyAds';
import PartnerActivityProperties from '@/components/public/PartnerActivityProperties';
import { CRM_IMPORT_TASK, CRM_PLATFORM_LABEL, type CrmImportRow } from '@/lib/crmImport';
import { summarizeWorkspaceTasks, type WorkspaceTaskSummary } from '@/lib/workspaceTaskSummary';
import { isClosedTaskStatus } from '@/lib/crmImport';
import { useScheduledToursCountQuery } from '@/components/dashboard/ScheduledToursCard';
import { useIncomingLeadsCountQuery } from '@/components/tasks/IncomingLeadsPanel';
import { DashboardChatsPanel, DashboardCampaignsPanel, DashboardCreditsPanel } from '@/components/dashboard/DashboardActivityPanels';


/* ────────────────────────────────────────────────────────────────────
   TORAFF — Real-Estate Dashboard
   KPI widgets, neighborhood pie chart, real-estate activity feed.
   No campaign / political widgets.
   ──────────────────────────────────────────────────────────────────── */

const PIE_COLORS = [
  'hsl(201 100% 40%)', // primary
  'hsl(201 100% 55%)',
  'hsl(134 61% 41%)', // success
  'hsl(38 52% 58%)',  // gold accent
  'hsl(213 40% 65%)',
  'hsl(0 0% 55%)',
];

const MONTHLY_DEAL_GOAL = 5;

interface ActivityFeedItem {
  id: string;
  type: 'inquiry' | 'showing' | 'contract' | 'reply';
  title: string;
  detail: string;
  at: string;
  leadId?: string | null;
}

const RealEstateDashboard = () => {
  const navigate = useNavigate();
  const { listingsEnabled } = useWorkspaceFeatures();
  const access = usePropertyPageAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  /* ───── Realtime: new listings (Yad2 injections) ───── */
  useEffect(() => {
    if (!user?.id) return;
    const channel = safeChannel(`listings-inserts-${user.id}`)
      .on(
        'postgres_changes' as any,
        { event: 'INSERT', schema: 'public', table: 'listings' },
        (payload: any) => {
          const row = payload?.new ?? {};
          const isYad2 = row.source === 'yad2';
          const isSmart = !!row.is_investment_opportunity;
          const title = row.property_title || row.address || 'נכס חדש';
          const city = row.city ? ` · ${row.city}` : '';
          // Notification policy: no toast for routine ingestion events.
          void isYad2; void isSmart; void title; void city;

          queryClient.invalidateQueries({ queryKey: ['pending-listings', user.id] });
          queryClient.invalidateQueries({ queryKey: ['kpi-active-listings', user.id] });
        },
      )
      .subscribe();
    return () => { removeChannelSafe(channel); };
  }, [user?.id, queryClient]);

  /* ───── KPIs ───── */
  const brokersOnly = useBrokersOnly();
  const ownerId = useActiveWorkspaceOwnerId();
  const { data: activeListings, isLoading: loadingListings } = useQuery({
    queryKey: ['kpi-active-listings', user?.id, brokersOnly, ownerId],
    enabled: !!user?.id && (!brokersOnly || !!ownerId),
    queryFn: async () => {
      // Brokers-only counts the workspace catalog, never public-board publication.
      if (brokersOnly) {
        const { count } = await supabase.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ownerId!).is('canonical_duplicate_of', null).not('status', 'in', `(${TERMINAL_LISTING_STATUSES.join(',')})`);
        return count ?? 0;
      }
      const { count } = await supabase
        .from('listings')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user!.id)
        .eq('is_published', true);
      return count ?? 0;
    },
    staleTime: 60_000,
  });

  const { data: hotLeads, isLoading: loadingHot } = useQuery({
    queryKey: ['kpi-hot-leads', user?.id, ownerId],
    enabled: !!user?.id && !!ownerId,
    queryFn: async () => {
      const since = subHours(new Date(), 24).toISOString();
      const { count } = await (supabase as any)
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_owner_id', ownerId)
        .gte('last_interaction_at', since);
      return count ?? 0;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const { data: scheduledMeetings, isLoading: loadingMeetings } = useQuery({
    queryKey: ['kpi-scheduled-meetings', user?.id, ownerId],
    enabled: !!user?.id && !!ownerId,
    queryFn: async () => {
      const { count } = await (supabase as any)
        .from('meetings')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_owner_id', ownerId)
        .eq('user_id', user!.id)
        .eq('status', 'scheduled')
        .gte('starts_at', new Date().toISOString());
      return count ?? 0;
    },
    staleTime: 30_000,
  });

  const { data: closedDeals, isLoading: loadingDeals } = useQuery({
    queryKey: ['kpi-closed-deals', user?.id, ownerId],
    enabled: !!user?.id && !!ownerId,
    queryFn: async () => {
      const monthStart = startOfMonth(new Date()).toISOString();
      const { count } = await (supabase as any)
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_owner_id', ownerId)
        .eq('lead_stage', 'closed')
        .gte('last_interaction_at', monthStart);
      return count ?? 0;
    },
    staleTime: 60_000,
  });

  /* ───── Leads-by-Neighborhood Pie ───── */
  const { data: neighborhoodData } = useQuery({
    queryKey: ['leads-by-neighborhood', ownerId],
    enabled: !!ownerId,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('leads')
        .select('city')
        .eq('workspace_owner_id', ownerId)
        .not('city', 'is', null);
      const counts: Record<string, number> = {};
      (data ?? []).forEach((row: { city: string | null }) => {
        const city = (row.city || '').trim();
        if (!city) return;
        counts[city] = (counts[city] ?? 0) + 1;
      });
      return Object.entries(counts)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 6);
    },
    staleTime: 5 * 60_000,
  });

  /* ───── Real-Estate Activity Feed ─────
     Built from: contact_submissions (inquiries), meetings (showings),
     closing_documents (contracts), messages (lead replies). */
  const { data: activityFeed } = useQuery<ActivityFeedItem[]>({
    queryKey: ['real-estate-activity-feed', user?.id, ownerId],
    enabled: !!user?.id && !!ownerId,
    queryFn: async () => {
      const items: ActivityFeedItem[] = [];

      const [inquiries, showings, contracts, replies, importedActivities] = await Promise.all([
        (supabase as any)
          .from('contact_submissions')
          .select('id, full_name, phone_number, message, created_at, lead_id')
          .eq('workspace_owner_id', ownerId)
          .order('created_at', { ascending: false })
          .limit(8),
        (supabase as any)
          .from('meetings')
          .select('id, title, lead_name, starts_at, created_at')
          .eq('workspace_owner_id', ownerId)
          .eq('user_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(8),
        (supabase as any)
          .from('closing_documents')
          .select('id, title, signer_name, sent_at, created_at')
          .eq('workspace_owner_id', ownerId)
          .eq('user_id', user!.id)
          .not('sent_at', 'is', null)
          .order('sent_at', { ascending: false })
          .limit(8),
        (supabase as any)
          .from('messages')
          .select('id, content, lead_id, sender_type, created_at, leads!inner(workspace_owner_id)')
          .eq('leads.workspace_owner_id', ownerId)
          .eq('sender_type', 'lead')
          .order('created_at', { ascending: false })
          .limit(8),
        (supabase as any)
          .from('interaction_activity_log')
          .select('id, action_type, platform, content, metadata, created_at')
          .eq('workspace_owner_id', ownerId)
          .eq('action_type', 'crm_import_activity')
          .order('created_at', { ascending: false })
          .limit(12),
      ]);

      (inquiries.data ?? []).forEach((r: any) => {
        items.push({
          id: `inq-${r.id}`,
          type: 'inquiry',
          title: 'פנייה חדשה לנכס',
          detail: [r.full_name || 'לקוח חדש', formatPhoneDisplay(r.phone_number)].filter(Boolean).join(' · '),
          at: r.created_at,
          leadId: r.lead_id,
        });
      });
      (showings.data ?? []).forEach((r: any) => {
        items.push({
          id: `show-${r.id}`,
          type: 'showing',
          title: 'נקבע סיור בנכס',
          detail: `${r.lead_name ?? 'ליד'} · ${r.title}`,
          at: r.created_at,
        });
      });
      (contracts.data ?? []).forEach((r: any) => {
        items.push({
          id: `con-${r.id}`,
          type: 'contract',
          title: 'חוזה נשלח לחתימה',
          detail: r.signer_name ? `${r.signer_name} · ${r.title}` : r.title,
          at: r.sent_at ?? r.created_at,
        });
      });
      (replies.data ?? []).forEach((r: any) => {
        items.push({
          id: `rep-${r.id}`,
          type: 'reply',
          title: 'ליד הגיב',
          detail: (r.content ?? '').slice(0, 60) || 'הודעה חדשה',
          at: r.created_at,
          leadId: r.lead_id,
        });
      });
      ((importedActivities.data ?? []) as CrmImportRow[]).forEach((row) => {
        const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata as Record<string, unknown> : {};
        items.push({
          id: `crm-${row.id}`,
          type: 'reply',
          title: `${CRM_PLATFORM_LABEL[row.platform ?? 'crm'] ?? 'CRM'}`,
          detail: (row.content ?? '').split('\n')[0]?.slice(0, 100) || 'פעילות',
          at: row.created_at,
          leadId: typeof metadata.lead_id === 'string' ? metadata.lead_id : null,
        });
      });

      return items
        .filter((i) => !!i.at)
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .slice(0, 10);
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  /* ───── Market Alerts (replaces Security Events) ───── */
  const { data: marketAlerts } = useQuery({
    queryKey: ['market-alerts', user?.id, ownerId],
    enabled: !!user?.id && !!ownerId,
    queryFn: async () => {
      const db = supabase as any;
      const { data } = await db
        .from('escalation_alerts')
        .select('id, severity, lead_message, channel, trigger_category, lead_id, created_at, status')
        .eq('user_id', user!.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(30);
      const rows = (data ?? []) as MarketAlertRow[];
      // Alerts are stored per user; keep only those whose lead belongs to the active workspace.
      const leadIds = [...new Set(rows.map((a) => a.lead_id).filter(Boolean))] as string[];
      const leads = new Map<string, string | null>();
      if (leadIds.length) {
        const { data: leadRows } = await db.from('leads').select('id, full_name').in('id', leadIds).eq('workspace_owner_id', ownerId);
        (leadRows ?? []).forEach((l: { id: string; full_name: string | null }) => leads.set(l.id, l.full_name));
      }
      return rows
        .filter((a) => (a.lead_id ? leads.has(a.lead_id) : ownerId === user!.id))
        .slice(0, 5)
        .map((a) => ({ ...a, lead_name: a.lead_id ? leads.get(a.lead_id) ?? null : null }));
    },
    refetchInterval: 60_000,
  });

  /* ───── Cockpit counters: the same sources as the sidebar, tasks page and wallet, so numbers always match. ───── */
  const { data: sidebarCounts } = useSidebarCounts();
  const tasksTotal = useTasksTotal();
  const { data: wallet } = useCreditWallet();
  const walletCredits = wallet ? Math.floor(ilsToCredits(wallet.balance)) : undefined;
  const { data: taskSummary } = useQuery({
    queryKey: ['workspace-task-summary', ownerId],
    enabled: !!ownerId,
    queryFn: async () => {
      const db = supabase as any;
      const [scheduled, imported] = await Promise.all([
        db.from('scheduled_items').select('status, scheduled_for, item_type').eq('workspace_owner_id', ownerId).limit(1000),
        db.from('interaction_activity_log').select('id, action_type, platform, content, metadata, created_at').eq('workspace_owner_id', ownerId).eq('action_type', CRM_IMPORT_TASK).limit(1000),
      ]);
      const reminders = (scheduled.data ?? []).filter((item: any) => ['reminder', 'follow_up'].includes(String(item.item_type ?? '')) && !isClosedTaskStatus(String(item.status ?? 'pending'))).length;
      return { ...summarizeWorkspaceTasks(scheduled.data ?? [], (imported.data ?? []) as CrmImportRow[]), reminders };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const toursCount = useScheduledToursCountQuery();
  const newClients = useIncomingLeadsCountQuery();

  const dealProgressPct = Math.min(
    100,
    Math.round(((closedDeals ?? 0) / Math.max(1, MONTHLY_DEAL_GOAL)) * 100),
  );

  return (
    <div className="realtyz-dashboard-scale space-y-6" dir="rtl">
      {/* Clean, light card like the rest of the app: a barely there silver diagonal, no dark gradient. */}
      <div className="dashboard-hero relative overflow-hidden rounded-2xl border border-border/70 px-3 pb-4 pt-3 text-center text-foreground shadow-sm sm:px-5 sm:pb-5 sm:pt-4">
        <h1 className="sr-only">לוח בקרה</h1>
        <DashboardHomeTiles
          tasks={taskSummary ? taskSummary.open + (toursCount.data ?? 0) : undefined}
          credits={walletCredits}
          panels={{ tasks: <TaskCubes summary={taskSummary} tours={toursCount.data} newClients={newClients.data} />, chats: <DashboardChatsPanel />, campaigns: <DashboardCampaignsPanel />, credits: <DashboardCreditsPanel /> }}
        />
      </div>


      {/* Listing management is hidden in broker-recruitment mode */}
      {listingsEnabled && (
        <>
          {/* One card for every automatic match (clients and properties), replacing the two older cards. */}
          <CollapsibleSection id="auto-matches" title="התאמות אוטומטיות" icon={<Sparkles />} tone="nav-properties">
            {brokersOnly ? <AutoMatchesCard /> : <div className="space-y-4"><PendingListingsCard /><MatchProgressCard /></div>}
          </CollapsibleSection>
          {!brokersOnly && <CollapsibleSection id="listing-visibility" title="ניהול חשיפת נכסים" description="נכסים מקודמים ומודגשים">
            <ListingVisibilityManagerCard />
          </CollapsibleSection>}
        </>
      )}



      {/* Market Alerts */}
      <CollapsibleSection
        id="market-alerts"
        title="התראות שוק"
        description="אירועים שדורשים את תשומת הלב שלך כעת"
        icon={<AlertCircle />}
        tone="warning"
        badge={marketAlerts?.length}
      >
      <Card>
        <CardContent className="pt-4">
          {!marketAlerts ? (
            <Skeleton className="h-24 w-full" />
          ) : marketAlerts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              אין התראות פתוחות. השוק שקט.
            </p>
          ) : (
            <div className="space-y-2">
              {marketAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-warning/30 bg-warning/5"
                >
                  <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground">{marketAlertTitle(alert)}</p>
                    {alert.lead_message && <p className="text-sm text-muted-foreground line-clamp-2">״{alert.lead_message}״</p>}
                    <p className="text-xs text-muted-foreground">
                      {[alert.lead_name, channelLabel(alert.channel), format(new Date(alert.created_at), 'dd/MM HH:mm', { locale: he })].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0" onClick={() => navigate(alert.lead_id ? `/lead-crm/${alert.lead_id}` : '/inbox')}>
                    {alert.lead_id ? 'לכרטיס הלקוח' : 'לצ׳אטים'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      </CollapsibleSection>

    </div>
  );
};

/* ─── Helpers ─── */

type MarketAlertRow = { id: string; severity: string | null; lead_message: string | null; channel: string | null; trigger_category: string | null; lead_id: string | null; created_at: string; status: string; lead_name?: string | null };

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: 'וואטסאפ', sms: 'SMS', email: 'אימייל', facebook: 'פייסבוק', messenger: 'מסנג׳ר', instagram: 'אינסטגרם',
  web: 'טופס באתר', form: 'טופס באתר', website: 'טופס באתר', phone: 'שיחת טלפון', voice: 'שיחת טלפון', ivr: 'שיחה קולית',
  deal_room: 'חדר עסקאות', inbox: 'צ׳אטים', rita: 'ריטה',
};
const CATEGORY_TITLES: Record<string, string> = {
  urgent: 'ליד מבקש מענה דחוף', complaint: 'ליד הביע אי שביעות רצון', legal: 'ליד העלה נושא משפטי',
  price: 'ליד שואל על מחיר או מיקוח', meeting: 'ליד מבקש לתאם פגישה', human: 'ליד מבקש לדבר עם מתווך',
  cancel: 'ליד שוקל לוותר', escalation: 'שיחה שדורשת את המעורבות שלך',
};
function channelLabel(channel: string | null) {
  if (!channel) return null;
  return CHANNEL_LABELS[channel.toLowerCase()] ?? null;
}
function marketAlertTitle(alert: MarketAlertRow) {
  const byCategory = alert.trigger_category ? CATEGORY_TITLES[alert.trigger_category.toLowerCase()] : undefined;
  if (byCategory) return byCategory;
  return alert.severity === 'high' || alert.severity === 'critical' ? 'ליד מחכה לתגובה דחופה ממך' : 'ליד מחכה לתגובה ממך';
}

function ActivityRow({ item, onOpen }: { item: ActivityFeedItem; onOpen: (leadId: string) => void }) {
  const config = {
    inquiry: { Icon: MessageCircle, color: 'text-primary', bg: 'bg-primary/10' },
    showing: { Icon: Eye, color: 'text-accent-foreground', bg: 'bg-accent/30' },
    contract: { Icon: HandSignature, color: 'text-orange-500', bg: 'bg-orange-500/10' },
    reply: { Icon: MessageCircle, color: 'text-foreground', bg: 'bg-muted' },
  }[item.type];
  const { Icon } = config;
  return (
    <button type="button" disabled={!item.leadId} onClick={() => item.leadId && onOpen(item.leadId)} className="flex w-full items-start gap-3 p-2.5 rounded-lg border border-border/40 text-right hover:bg-muted/30 transition-colors disabled:cursor-default">
      <div className={`shrink-0 w-8 h-8 rounded-full grid place-items-center ${config.bg}`}>
        <Icon className={`h-4 w-4 ${config.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.title}</p>
        <p className="text-[11px] text-muted-foreground truncate">{item.detail}</p>
      </div>
      <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
        {formatDistanceToNow(new Date(item.at), { addSuffix: true, locale: he })}
      </span>
    </button>
  );
}

/** Every task summary cube has its own icon and color; the purple bell stays reserved for tasks themselves. */
/**
 * The tasks panel under the מטלות tile: eight cubes, two per row on a phone, in working order
 * (today, the week, late, undated, tours, reminders, new clients, done). Each cube shows its own count.
 */
function TaskCubes({ summary, tours, newClients }: { summary?: WorkspaceTaskSummary & { reminders: number }; tours?: number; newClients?: number }) {
  const cubes: { key: string; icon: typeof Building2; label: string; value?: number; tooltip: string; accent: NonNullable<Parameters<typeof KpiCard>[0]['accent']>; to: string }[] = [
    { key: 'today', icon: Sun, label: 'משימות להיום', value: summary?.today, tooltip: 'המשימות שמועד היעד שלהן הוא היום.', accent: 'info', to: '/command-center?tab=tasks&filter=today' },
    { key: 'upcoming', icon: CalendarRange, label: '7 הימים הקרובים', value: summary?.upcoming, tooltip: 'משימות פתוחות מהיום ועד שבוע קדימה.', accent: 'teal', to: '/command-center?tab=tasks&filter=upcoming' },
    { key: 'overdue', icon: Hourglass, label: 'משימות באיחור', value: summary?.overdue, tooltip: 'משימות פתוחות שתאריך היעד שלהן עבר.', accent: 'danger', to: '/command-center?tab=tasks&filter=overdue' },
    { key: 'missing_date', icon: CalendarX2, label: 'ללא תאריך', value: summary?.missing_date, tooltip: 'משימות פתוחות שבהן תאריך היעד חסר ודורש השלמה.', accent: 'warning', to: '/command-center?tab=tasks&filter=missing_date' },
    { key: 'tours', icon: CalendarCheck, label: 'סיורים', value: tours, tooltip: 'סיורים בנכסים שנקבעו מהיום והלאה.', accent: 'orange', to: '/command-center?tab=tours' },
    { key: 'reminders', icon: BellRing, label: 'תזכורות', value: summary?.reminders, tooltip: 'תזכורות ומעקבים פתוחים ללקוחות.', accent: 'pink', to: '/command-center?tab=tasks&filter=open' },
    { key: 'new_clients', icon: UserPlus, label: 'לקוחות חדשים', value: newClients, tooltip: 'לקוחות שנכנסו ב30 הימים האחרונים ומחכים לטיפול ראשון.', accent: 'purple', to: '/clients/all' },
    { key: 'completed', icon: CircleCheckBig, label: 'הושלמו', value: summary?.completed, tooltip: 'משימות שסומנו כבוצעו או הושלמו.', accent: 'success', to: '/command-center?tab=tasks&filter=completed' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cubes.map((cube) => <KpiCard key={cube.key} icon={cube.icon} label={cube.label} value={cube.value ?? 0} loading={cube.value === undefined} tooltip={cube.tooltip} accent={cube.accent} to={cube.to} />)}
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  loading,
  tooltip,
  accent = 'primary',
  suffix,
  to,
}: {
  icon: typeof Building2;
  label: string;
  value: number;
  loading?: boolean;
  tooltip: string;
  accent?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'teal' | 'orange' | 'pink' | 'purple';
  suffix?: string;
  to?: string;
}) {
  const navigate = useNavigate();
  const accentColor = {
    primary: 'text-primary',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-destructive',
    info: 'text-[#0284c7]',
    teal: 'text-[#0d9488]',
    orange: 'text-sale',
    pink: 'text-[#ff5fa8]',
    purple: 'text-[hsl(var(--tasks-purple))]',
  }[accent];
  const accentStripe = {
    primary: 'before:bg-primary',
    success: 'before:bg-success',
    warning: 'before:bg-warning',
    danger: 'before:bg-destructive',
    info: 'before:bg-[#0284c7]',
    teal: 'before:bg-[#0d9488]',
    orange: 'before:bg-sale',
    pink: 'before:bg-[#ff5fa8]',
    purple: 'before:bg-[hsl(var(--tasks-purple))]',
  }[accent];

  return (
    <TooltipProvider delayDuration={120}>
      <UiTooltip>
        <Card
          dir="rtl"
          onClick={to ? () => navigate(to) : undefined}
          role={to ? 'button' : undefined}
          tabIndex={to ? 0 : undefined}
          onKeyDown={
            to
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(to);
                  }
                }
              : undefined
          }
          className={`relative overflow-hidden border border-border/80 bg-card shadow-xs before:absolute before:inset-x-0 before:top-0 before:h-1 ${accentStripe} ${
            to ? 'cursor-pointer transition-all hover:border-primary/50 hover:shadow-md focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring' : ''
          }`}
        >
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="מידע על המדד"
              onClick={(e) => e.stopPropagation()}
              className="absolute left-2 top-2 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <CardContent className="flex flex-col items-center gap-2 px-3 py-4 text-center sm:px-4">
            <Icon className={`h-7 w-7 ${accentColor}`} strokeWidth={1.8} aria-hidden />
            <p className="text-sm font-medium leading-none text-muted-foreground sm:text-[15px]">
              {label}
            </p>
            {loading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p
                className={`flex flex-wrap items-baseline justify-center gap-1 text-2xl font-black tabular-nums sm:text-[28px] ${accentColor}`}
                dir="rtl"
              >
                <span dir="ltr">{value.toLocaleString()}</span>
                {suffix && (
                  <span className="text-sm font-bold text-muted-foreground">{suffix}</span>
                )}
              </p>
            )}
          </CardContent>
        </Card>
        <TooltipContent side="top" align="center">
          <p className="max-w-56 text-center text-xs leading-relaxed">{tooltip}</p>
        </TooltipContent>
      </UiTooltip>
    </TooltipProvider>
  );
}

/**
 * Rita's marketing workspace gets the broker-acquisition dashboard; every
 * standard broker or affiliate workspace gets the full real-estate dashboard.
 */
const Dashboard = () => {
  const { isRitaWorkspace } = useWorkspaceFeatures();
  const { roles, loading } = useUserRole();
  const { isPartnerMode } = useAppMode();
  if (loading) return <p role="status" className="py-8 text-center">טוען פעילות…</p>;
  const audience = activityAudience(roles, isPartnerMode);
  if (audience !== 'professional') return <div dir="rtl" className="space-y-3"><h1 className="text-xl font-semibold">הפעילות שלי</h1>{audience === 'partner' ? <PartnerActivityProperties /> : <MyAds activityOnly />}</div>;
  return isRitaWorkspace ? <RecruitmentDashboard /> : <RealEstateDashboard />;
};

export default Dashboard;
