import { useEffect, useRef, useState } from 'react';
import { brandNudgeText, useBrandImages } from '@/hooks/useBrandImages';
import { safeChannel, removeChannelSafe } from '@/lib/safeRealtime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Bell, AlertTriangle, ExternalLink, Wallet, MessageCircle, CalendarClock, Trash2, UserPlus, Settings, X, Mail, MailOpen } from 'lucide-react';
import { Bot as BotIcon } from 'lucide-react';
import { useNotificationStates } from '@/hooks/useNotificationStates';
import NotificationPreferencesPanel from './NotificationPreferencesPanel';
import { useNotificationPreferences, panelCategoryEnabled } from '@/hooks/useNotificationPreferences';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDistanceToNow } from 'date-fns';
import { he } from 'date-fns/locale';
import VoterAvatar from '@/components/VoterAvatar';
import { RitaAvatar } from '@/components/RitaAvatar';
import { cn } from '@/lib/utils';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { phoneLast9, phoneLast9Pattern } from '@/lib/personalReplyRouting';
import { toast } from 'sonner';
import { anonymizeLearnedText } from '../../supabase/functions/_shared/ritaLearning';

const BRAND_KEY = 'brand-images';


const ALERT_KEYWORDS = ['עצבני', 'שקר', 'תפסיקו', 'כועס', 'מתנגד', 'עזבו', 'נמאס'];

const SERVICE_LABELS: Record<string, string> = {
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  voice: 'שיחה קולית AI',
  meta_ads: 'מודעות Meta',
  ai_touchpoint: 'נקודת מגע AI',
};

// One-time cleanup of stale demo notifications stored on the device.
try { localStorage.removeItem('realtyz_demo_notifications'); } catch { /* noop */ }

export default function NotificationCenter() {
  // Property-tour notifications exist only in workspaces that manage properties.
  const { listingsEnabled } = useWorkspaceFeatures();
  const navigate = useNavigate();
  const { user } = useAuth();
  // HARD ISOLATION: every notification query below is filtered by the ACTIVE
  // workspace, so switching workspaces never shows another workspace's items.
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const scope = workspaceOwnerId ?? user?.id ?? null;
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { data: preferences } = useNotificationPreferences();
  const allows = (category: Parameters<typeof panelCategoryEnabled>[1]) => panelCategoryEnabled(preferences, category);
  // Read / deleted state lives in the database so it never resets on refresh.
  const { readKeys: viewedIds, deletedKeys, markRead, markUnread, remove } = useNotificationStates();
  const [dismissedBudgets, setDismissedBudgets] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('realtyz_dismissed_budgets');
      return new Set(stored ? JSON.parse(stored) : []);
    } catch { return new Set(); }
  });

  // Budget threshold alerts: ≥80% of monthly limit per service
  const { data: budgetAlerts = [] } = useQuery({
    queryKey: ['budget-alerts', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const [{ data: limits }, { data: events }] = await Promise.all([
        supabase.from('budget_limits').select('service_type, monthly_limit, hard_stop').eq('user_id', user!.id),
        supabase.from('usage_events')
          .select('service_type, total_cost')
          .eq('user_id', user!.id)
          .gte('created_at', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
      ]);
      const spendByService: Record<string, number> = {};
      (events ?? []).forEach((e: any) => {
        spendByService[e.service_type] = (spendByService[e.service_type] || 0) + Number(e.total_cost || 0);
      });
      const alerts: Array<{ service: string; limit: number; spent: number; pct: number; hardStop: boolean }> = [];
      (limits ?? []).forEach((l: any) => {
        const limit = Number(l.monthly_limit);
        if (!limit) return;
        const spent = spendByService[l.service_type] || 0;
        const pct = (spent / limit) * 100;
        if (pct >= 80) alerts.push({ service: l.service_type, limit, spent, pct: Math.round(pct), hardStop: l.hard_stop });
      });
      return alerts;
    },
    refetchInterval: 120_000,
  });

  // Flagged inbound messages (negative-sentiment keywords) — active workspace only
  const { data: alerts = [] } = useQuery({
    queryKey: ['notification-alerts', scope],
    enabled: !!scope,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('chat_history')
        .select('id, content, created_at, lead_id, role, leads!inner(id, assigned_to)')
        .eq('role', 'user')
        .eq('leads.assigned_to', scope!)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      const flagged = ((data ?? []) as any[]).filter(m =>
        m.content && ALERT_KEYWORDS.some(kw => m.content!.includes(kw))
      );
      return flagged.slice(0, 20) as any[];
    },
    refetchInterval: 60_000,
  });

  const voterIds = [...new Set(alerts.map((a: any) => a.lead_id).filter(Boolean))];
  const { data: voterMap = {} } = useQuery({
    queryKey: ['notif-leads', scope, voterIds.join(',')],
    queryFn: async () => {
      if (!voterIds.length) return {};
      const { data } = await supabase
        .from('leads')
        .select('id, full_name')
        .eq('assigned_to', scope!)
        .in('id', voterIds as string[]);
      return Object.fromEntries((data ?? []).map(v => [v.id, v.full_name]));
    },
    enabled: voterIds.length > 0 && !!scope,
  });

  // ---- Inbound WhatsApp / client messages (near real-time via short polling;
  // Realtime stays disabled on `messages` for privacy) ----
  const { data: inbound = [] } = useQuery({
    queryKey: ['notif-inbound-messages', scope],
    enabled: !!scope,
    refetchInterval: 5_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('messages')
        .select('id, content, created_at, lead_id, channel, platform, sender_type, leads!inner(id, full_name, assigned_to, profile_picture_url, phone_number)')
        .eq('sender_type', 'voter')
        .eq('leads.assigned_to', scope!)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const { data: ritaSmsReplies = [] } = useQuery({
    queryKey: ['notif-rita-sms-replies', scope],
    enabled: !!scope,
    refetchInterval: 5_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('notifications')
        .select('id, lead_id, title, body, deep_link, created_at, user_id, delivery_result')
        .eq('user_id', scope!)
        .eq('event_type', 'rita_sms_reply')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  // ---- New property tour bookings (Realtime enabled on property_tours) ----
  const brandImages = useBrandImages();
  const brandStatus = typeof window !== 'undefined' && window.location.pathname.startsWith('/demo') ? null : brandImages.data && (brandImages.data.avatarMissing || brandImages.data.logoMissing) ? brandImages.data : null;
  const { data: visitorAlerts = [] } = useQuery({
    queryKey: ['visitor-whatsapp-alerts', user?.id], enabled: !!user?.id, refetchInterval: 5_000,
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase.from('notifications').select('id, title, body, created_at, event_type, deep_link, delivery_result')
        .eq('user_id', user.id).in('event_type', ['visitor_whatsapp', 'template_approved', 'human_handoff', 'app_feedback', 'green_instance_alert', 'brightdata_balance', 'rita_team_question']).order('created_at', { ascending: false }).limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });

  // People named in Rita's visitor alerts (body lines: name, phone, message), matched by the last 9 digits.
  const visitorPhones = [...new Set(visitorAlerts.filter(n => n.event_type === 'visitor_whatsapp').map(n => phoneLast9(parseVisitorBody(n.body).phone)).filter(Boolean))];
  const { data: visitorPeople = {} } = useQuery({
    queryKey: ['notif-visitor-people', user?.id, visitorPhones.join(',')],
    enabled: !!user?.id && visitorPhones.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [profiles, leads, sessions] = await Promise.all([
        supabase.from('profiles').select('id, full_name, avatar_url, phone').or(visitorPhones.map(d => `phone.ilike.${phoneLast9Pattern(d)}`).join(',')).limit(60),
        supabase.from('leads').select('id, full_name, profile_picture_url, phone_number').eq('assigned_to', user!.id).or(visitorPhones.map(d => `phone_number.ilike.${phoneLast9Pattern(d)}`).join(',')).limit(60),
        // The WhatsApp number Rita talks with often differs from the profile's phone (a number from the listing): her chat links it to the user.
        supabase.from('rita_live_sessions').select('user_id, phone').not('user_id', 'is', null).or(visitorPhones.map(d => `phone.ilike.${phoneLast9Pattern(d)}`).join(',')).order('last_message_at', { ascending: false }).limit(60),
      ]);
      const sessionUser: Record<string, string> = {};
      for (const row of (sessions.data ?? []) as any[]) { const k = phoneLast9(row.phone); if (k && row.user_id && !sessionUser[k]) sessionUser[k] = row.user_id; }
      const out: Record<string, NotifPerson> = {};
      for (const p of (profiles.data ?? []) as any[]) {
        const k = phoneLast9(p.phone);
        if (k && !out[k]) out[k] = { profileId: p.id, name: p.full_name, avatarUrl: p.avatar_url };
      }
      for (const [k, profileId] of Object.entries(sessionUser)) if (!out[k]?.profileId) out[k] = { ...(out[k] ?? {}), profileId };
      for (const l of (leads.data ?? []) as any[]) {
        const k = phoneLast9(l.phone_number);
        if (!k) continue;
        const e = out[k] ?? {};
        out[k] = { ...e, leadId: e.leadId ?? l.id, name: e.name || l.full_name, avatarUrl: e.avatarUrl || l.profile_picture_url };
      }
      return out;
    },
  });

  // The client each Rita SMS reply was sent to.
  const smsLeadIds = [...new Set(ritaSmsReplies.map((n: any) => n.lead_id).filter(Boolean))] as string[];
  const { data: smsLeads = {} } = useQuery({
    queryKey: ['notif-sms-leads', scope, smsLeadIds.join(',')],
    enabled: !!scope && smsLeadIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from('leads').select('id, full_name, profile_picture_url, phone_number').eq('assigned_to', scope!).in('id', smsLeadIds);
      return Object.fromEntries(((data ?? []) as any[]).map(l => [l.id, l])) as Record<string, any>;
    },
  });

  const { data: tours = [] } = useQuery({
    queryKey: ['notif-tours', scope],
    enabled: !!scope && listingsEnabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('property_tours')
        .select('id, client_name, client_phone, property_title, scheduled_at, created_at, status, owner_id')
        .eq('owner_id', scope!)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  // ---- Brand-new incoming leads (near real-time, active workspace only) ----
  const { data: newLeads = [] } = useQuery({
    queryKey: ['notif-new-leads', scope],
    enabled: !!scope,
    refetchInterval: 20_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('leads')
        .select('*')
        .eq('assigned_to', scope!)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      // Client cards opened in bulk by the super admin are not incoming leads.
      return ((data ?? []) as any[]).filter(l => !l.created_by_bulk).slice(0, 20);
    },
  });

  const queryClient = useQueryClient();
  // Global Super Admin alerts: deliberately NOT workspace-scoped, so they stay
  // visible whichever workspace the Super Admin is viewing. Role is re-checked
  // server-side (has_role) and RLS only returns rows to super_admin.
  const { data: isSuperAdmin = false } = useQuery({
    queryKey: ['notif-is-super-admin', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('has_role', { _user_id: user!.id, _role: 'super_admin' });
      if (error) return false;
      return data === true;
    },
  });
  const { data: adminPending = [] } = useQuery({
    queryKey: ['notif-admin-pending-licenses', user?.id],
    enabled: !!user?.id && isSuperAdmin,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('broker_upgrade_requests')
        .select('id, license_number, created_at').eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(20);
      if (error) return [];
      return data ?? [];
    },
  });
  const visibleAdminPending = adminPending.filter((r: any) => !deletedKeys.has(`admin-lic-${r.id}`));
  const unviewedAdminPending = visibleAdminPending.filter((r: any) => !viewedIds.has(`admin-lic-${r.id}`));

  useEffect(() => {
    if (!user?.id || !listingsEnabled) return;
    const channel = safeChannel('notif-tours-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'property_tours' }, () => {
        queryClient.invalidateQueries({ queryKey: ['notif-tours', user.id] });
      })
      .subscribe();
    return () => { removeChannelSafe(channel); };
  }, [user?.id, queryClient, listingsEnabled]);

  // Toast policy: only a brand-new notification that arrives while the app is
  // open produces a toast, and only once ever. Everything already present on
  // mount (or older than a couple of minutes) is silently baselined.
  const TOASTED_KEY = 'realtyz_toasted_notifs';
  const FRESH_WINDOW_MS = 2 * 60 * 1000;
  const seenRef = useRef<{ ready: boolean; ids: Set<string> }>({ ready: false, ids: new Set() });
  const baselinedRef = useRef(false);
  useEffect(() => {
    if (!seenRef.current.ready) {
      let stored: string[] = [];
      try { stored = JSON.parse(localStorage.getItem(TOASTED_KEY) || '[]'); } catch { /* noop */ }
      seenRef.current = { ready: true, ids: new Set(stored) };
    }
    // Consecutive messages from the SAME contact are merged into ONE alert:
    // only the newest message of each chat toasts, with a counter for the rest.
    const inboundByLead = new Map<string, { row: any; count: number; ids: string[] }>();
    inbound.forEach((m: any) => {
      const key = String(m.lead_id ?? m.id);
      const existing = inboundByLead.get(key);
      if (!existing) inboundByLead.set(key, { row: m, count: 1, ids: [m.id] });
      else { existing.count += 1; existing.ids.push(m.id); }
    });
    const items = [
      ...[...inboundByLead.values()].map((g) => ({
        id: g.row.id,
        at: g.row.created_at,
        // Every message id of the chat is baselined, so the older ones in the
        // same burst can never produce a second toast later.
        alsoSeen: g.ids,
        link: g.row.lead_id ? `/inbox?chat=${g.row.lead_id}&message=${g.row.id}` : null,
        msg: g.count > 1
          ? `${g.count} הודעות חדשות מ${g.row.leads?.full_name || 'לקוח'}`
          : `הודעה חדשה מ${g.row.leads?.full_name || 'לקוח'}`,
      })),
      ...ritaSmsReplies.map((n: any) => ({ id: `rita-${n.id}`, at: n.created_at, msg: n.title || 'ריטה השיבה ב-SMS' })),
      ...visitorAlerts.filter(n => n.event_type === 'template_approved' || n.event_type === 'app_feedback').map(n => ({ id: n.event_type === 'app_feedback' ? `visitor-${n.id}` : `template-${n.id}`, at: n.created_at, msg: n.title })),
      ...tours.map((t: any) => ({ id: t.id, at: t.created_at, msg: `סיור חדש נקבע: ${t.client_name || 'לקוח'}` })),
      ...newLeads.map((l: any) => ({ id: `lead-${l.id}`, at: l.created_at, msg: `לקוח חדש נכנס: ${l.full_name || 'לקוח חדש'}` })),
    ];
    // First pass after mount: remember everything without notifying.
    const baseline = !baselinedRef.current;
    if (items.length > 0 || inbound.length + tours.length + newLeads.length > 0) baselinedRef.current = true;

    let changed = false;
    items.forEach((i: any) => {
      if (!i.id || seenRef.current.ids.has(i.id)) return;
      seenRef.current.ids.add(i.id);
      (i.alsoSeen ?? []).forEach((extra: string) => seenRef.current.ids.add(extra));
      changed = true;
      if (baseline) return;
      const ts = i.at ? new Date(i.at).getTime() : 0;
      if (!ts || Date.now() - ts > FRESH_WINDOW_MS) return;
      const category = i.id.startsWith('rita-') ? 'rita_sms_reply' : i.id.startsWith('lead-') ? 'new_lead' : tours.some((tour: any) => tour.id === i.id) ? 'tour' : 'inbound';
      // A Super Admin visiting another broker's workspace gets no pop-up for that broker's clients:
      // those alerts belong to the workspace owner and stay in the bell's workspace tab.
      if (!i.id.startsWith('template-') && isSuperAdmin && !!workspaceOwnerId && workspaceOwnerId !== user?.id) return;
      if (i.id.startsWith('template-') || allows(category)) toast(i.msg, i.link ? { action: { label: 'פתיחה', onClick: () => navigate(i.link) } } : undefined);
    });
    if (changed) {
      try {
        // keep the tail bounded so the key never grows without limit
        const all = [...seenRef.current.ids].slice(-300);
        seenRef.current.ids = new Set(all);
        localStorage.setItem(TOASTED_KEY, JSON.stringify(all));
      } catch { /* noop */ }
    }
  }, [inbound, ritaSmsReplies, tours, newLeads, preferences, visitorAlerts, isSuperAdmin, workspaceOwnerId, user?.id]);



  // Group inbound messages per contact: only the newest message from each
  // contact is shown, with a counter for the rest, so repeated replies from the
  // same person never flood the drawer.
  const groupedInbound = (() => {
    const byLead = new Map<string, { row: any; count: number; extraIds: string[] }>();
    inbound.forEach((m: any) => {
      const key = String(m.lead_id ?? m.id);
      const existing = byLead.get(key);
      if (!existing) {
        byLead.set(key, { row: m, count: 1, extraIds: [] });
        return;
      }
      existing.count += 1;
      // `inbound` is ordered newest first, so the first row stays as the head.
      existing.extraIds.push(m.id);
    });
    return [...byLead.values()];
  })();

  const visibleAlerts = alerts.filter((a: any) => allows('critical') && !deletedKeys.has(a.id));
  const visibleInbound = groupedInbound.filter((g) => allows('inbound') && !deletedKeys.has(g.row.id));
  const visibleTours = tours.filter((t: any) => allows('tour') && !deletedKeys.has(t.id));
  const visibleLeads = newLeads.filter((l: any) => allows('new_lead') && !deletedKeys.has(`lead-${l.id}`));
  const visibleRitaSmsReplies = ritaSmsReplies.filter((n: any) => allows('rita_sms_reply') && !deletedKeys.has(`rita-${n.id}`));

  const unviewedAlerts = visibleAlerts.filter((a: any) => !viewedIds.has(a.id));
  const unviewedInbound = visibleInbound.filter((g) => !viewedIds.has(g.row.id));
  const unviewedTours = visibleTours.filter((t: any) => !viewedIds.has(t.id));
  const unviewedLeads = visibleLeads.filter((l: any) => !viewedIds.has(`lead-${l.id}`));
  const unviewedRitaSmsReplies = visibleRitaSmsReplies.filter((n: any) => !viewedIds.has(`rita-${n.id}`));
  const visibleVisitors = visitorAlerts.filter(n => !deletedKeys.has(`visitor-${n.id}`));
  const showBrand = !!brandStatus && !deletedKeys.has(BRAND_KEY);
  const activeBudgetAlerts = budgetAlerts.filter(b => allows('budget') && !dismissedBudgets.has(`${b.service}-${new Date().getMonth()}`));
  const badgeCount =
    unviewedAdminPending.length + unviewedAlerts.length + unviewedInbound.length + unviewedTours.length + unviewedLeads.length + unviewedRitaSmsReplies.length + activeBudgetAlerts.length + visibleVisitors.filter(n => !viewedIds.has(`visitor-${n.id}`)).length + (showBrand && !viewedIds.has(BRAND_KEY) ? 1 : 0);

  // A Super Admin inside someone else's workspace gets two separate tabs: what that workspace's user sees, and their own.
  const split = isSuperAdmin && !!workspaceOwnerId && workspaceOwnerId !== user?.id;
  const [panelTab, setPanelTab] = useState<'workspace' | 'admin'>('workspace');
  const showWorkspace = !split || panelTab === 'workspace';
  const showAdmin = !split || panelTab === 'admin';
  const adminKeys = [...visibleAdminPending.map((r: any) => `admin-lic-${r.id}`), ...visibleVisitors.map(n => `visitor-${n.id}`)];
  const adminUnread = unviewedAdminPending.length + activeBudgetAlerts.length + visibleVisitors.filter(n => !viewedIds.has(`visitor-${n.id}`)).length;
  const workspaceUnread = badgeCount - adminUnread;
  /** Every workspace key in the drawer. */
  const workspaceKeys = [
    ...visibleAlerts.map((a: any) => a.id),
    ...visibleInbound.flatMap((g) => [g.row.id, ...g.extraIds]),
    ...visibleTours.map((t: any) => t.id),
    ...visibleLeads.map((l: any) => `lead-${l.id}`),
    ...visibleRitaSmsReplies.map((n: any) => `rita-${n.id}`),
  ];
  /** Every key currently rendered in the drawer (only the open tab's when split). */
  const allKeys = split ? (panelTab === 'admin' ? adminKeys : workspaceKeys) : [...adminKeys, ...workspaceKeys];

  const markViewed = (id: string) => markRead([id]);

  const dismissBudget = (service: string) => {
    const key = `${service}-${new Date().getMonth()}`;
    const next = new Set(dismissedBudgets);
    next.add(key);
    setDismissedBudgets(next);
    localStorage.setItem('realtyz_dismissed_budgets', JSON.stringify([...next]));
  };

  const markAllRead = () => markRead(allKeys);

  const deleteOne = (keys: string[]) => remove(keys);

  const deleteAll = () => {
    remove(allKeys);
    if (showAdmin) budgetAlerts.forEach((b) => dismissBudget(b.service));
  };

  const getMatchedKeyword = (content: string) =>
    ALERT_KEYWORDS.find(kw => content.includes(kw)) || '';

  /** Opens a target: inside the app through the router, an external address in a new tab. */
  const go = (target: string) => {
    setOpen(false);
    if (/^https?:\/\//i.test(target)) window.open(target, '_blank', 'noopener,noreferrer');
    else navigate(target);
  };

  /** Shared props of one card: read state toggles both ways, open goes to its page and marks it read. */
  const rowProps = (keys: string[], target: string | null, at?: string | null) => {
    const unread = keys.some((k) => !viewedIds.has(k));
    return {
      unread,
      at,
      onDelete: () => deleteOne(keys),
      onToggleRead: () => (unread ? markRead(keys) : markUnread(keys)),
      onOpen: target ? () => { markRead(keys); go(target); } : undefined,
    };
  };

  const visitorTarget = (n: any): string | null => {
    if (n.event_type === 'visitor_whatsapp') {
      const person = visitorPeople[phoneLast9(parseVisitorBody(n.body).phone)];
      // Straight to that conversation, opened and pinned at the top of the chats page.
      if (person?.profileId) return `/super-admin?section=rita-chats&user=${encodeURIComponent(person.profileId)}`;
      if (person?.leadId) return `/inbox?chat=${person.leadId}`;
      return '/super-admin?section=rita-chats';
    }
    if (n.event_type === 'rita_team_question') return null;
    if (n.event_type === 'app_feedback') return n.deep_link?.startsWith('/contact?feedback=') || n.deep_link?.startsWith('/feedback?feedback=') ? n.deep_link.replace('/contact?', '/feedback?') : null;
    if (n.event_type === 'template_approved') return '/campaigns?tab=broadcast&channel=whatsapp';
    return n.deep_link || null;
  };

  // The bell only exists while something is actually unread.
  if (!user || (badgeCount === 0 && !open && !settingsOpen)) return null;

  return (
    <><Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="מרכז התראות"
          className={`relative h-9 w-9 p-0 ${badgeCount > 0 ? 'text-destructive hover:bg-destructive/10 hover:text-destructive' : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'}`}
        >
          <Bell className="!h-[18.4px] !w-[18.4px]" />
          {badgeCount > 0 && (
            <span dir="ltr" className="absolute -right-1 -top-0.5 h-[18px] min-w-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold tabular-nums leading-none flex items-center justify-center">
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="realtyz-notification-drawer w-[min(24rem,calc(100vw-1rem))] p-0 overflow-hidden data-[state=closed]:zoom-out-100 data-[state=closed]:slide-out-to-top-8 data-[state=closed]:duration-300 data-[state=closed]:ease-in" align="end" dir="rtl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-primary/15">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="הגדרות התראות" title="הגדרות התראות" onClick={() => { setOpen(false); setSettingsOpen(true); }}><Settings className="h-4 w-4" /></Button>
            {(split ? (panelTab === 'admin' ? adminUnread : workspaceUnread) : badgeCount) > 0 && (
              <Button variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={markAllRead}>
                סמן הכל כנקרא
              </Button>
            )}
            {allKeys.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs h-6 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={deleteAll}
              >
                מחק הכל
              </Button>
            )}
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" aria-label="סגירת ההתראות" title="סגירה" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
        </div>

        {split && <div role="tablist" aria-label="סוג ההתראות" className="m-2 flex rounded-full bg-muted p-1">
          {([['workspace', 'של המרחב', workspaceUnread], ['admin', 'סופר אדמין', adminUnread]] as const).map(([key, label, n]) => (
            <button key={key} type="button" role="tab" aria-selected={panelTab === key} onClick={() => setPanelTab(key)} className={`h-8 flex-1 rounded-full text-sm font-bold transition ${panelTab === key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>
              {label}{n > 0 ? ` (${n})` : ''}
            </button>
          ))}
        </div>}
        {/* Radix renders the viewport child as display:table, which lets long text push past the edge; block keeps it inside. */}
        <div data-notification-scroll className="max-h-[calc(100dvh-13rem)] min-h-[6rem] overflow-y-auto overscroll-contain bg-muted/40 [-webkit-overflow-scrolling:touch] [touch-action:pan-y]">
          <div className="space-y-2 p-2">
          {showAdmin && visibleAdminPending.length > 0 && (
            <NotifRow {...rowProps(visibleAdminPending.map((r: any) => `admin-lic-${r.id}`), '/super-admin', visibleAdminPending[0]?.created_at)}>
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm group-data-[unread=true]:font-bold">{visibleAdminPending.length} בקשות רישיון תיווך ממתינות לאישור</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">אימות ידני של רישיונות ותעודות, גלוי בכל מרחבי העבודה</p>
                </div>
              </div>
            </NotifRow>
          )}
          {showAdmin && activeBudgetAlerts.map(b => (
            <div
              key={b.service}
              className={cn('flex min-w-0 items-start gap-2.5 rounded-xl border p-3 shadow-sm', b.pct >= 100 ? 'border-destructive/30 bg-destructive/5' : 'border-amber-500/30 bg-amber-50')}
            >
              <Wallet className={`h-4 w-4 mt-0.5 shrink-0 ${b.pct >= 100 ? 'text-destructive' : 'text-amber-600'}`} />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold">
                    {b.pct >= 100 ? 'חרגת מהתקציב' : 'אזהרת תקציב'}: {SERVICE_LABELS[b.service] || b.service}
                  </span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    b.pct >= 100 ? 'bg-destructive text-destructive-foreground' : 'bg-amber-500 text-white'
                  }`}>
                    {b.pct}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  ₪{b.spent.toFixed(0)} מתוך ₪{b.limit.toFixed(0)} {b.hardStop && '· עצירה אוטומטית פעילה'}
                </p>
                <div className="flex gap-2 mt-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[10px] px-2"
                    onClick={() => { setOpen(false); navigate('/subscription'); }}
                  >
                    נהל תקציב
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 text-[10px] px-2 text-muted-foreground"
                    onClick={() => dismissBudget(b.service)}
                  >
                    הסתר החודש
                  </Button>
                </div>
              </div>
            </div>
          ))}

          {showWorkspace && showBrand && brandStatus && (
            <NotifRow key={BRAND_KEY} {...rowProps([BRAND_KEY], '/profile')}>
              <p className="text-sm group-data-[unread=true]:font-bold">{brandNudgeText(brandStatus).title}</p>
              <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{brandNudgeText(brandStatus).body}</p>
            </NotifRow>
          )}
          {showAdmin && visibleVisitors.map(n => {
            const key = `visitor-${n.id}`;
            const props = rowProps([key], visitorTarget(n), n.created_at);
            if (n.event_type === 'rita_team_question') return (
              <NotifRow key={key} {...props}>
                <RitaTeamAnswer notification={n} onDone={() => markViewed(key)} />
              </NotifRow>
            );
            if (n.event_type === 'visitor_whatsapp') {
              const v = parseVisitorBody(n.body);
              const person = visitorPeople[phoneLast9(v.phone)];
              return (
                <NotifRow key={key} {...props}>
                  <div className="flex min-w-0 items-start gap-2.5">
                    <RitaSquareAvatar semi={isSemiMode(n.delivery_result)} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <PersonLine name={person?.name || v.name} phone={v.phone} avatarUrl={person?.avatarUrl} />
                      {v.message && <p className="whitespace-pre-wrap text-sm text-foreground/80">{v.message}</p>}
                    </div>
                  </div>
                </NotifRow>
              );
            }
            return (
              <NotifRow key={key} {...props}>
                <p className="text-sm group-data-[unread=true]:font-bold">{n.title}</p>
                {n.body && <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{n.body}</p>}
              </NotifRow>
            );
          })}
          {showWorkspace && visibleLeads.map((l: any) => {
            const key = `lead-${l.id}`;
            return (
              <NotifRow key={key} {...rowProps([key], `/lead-crm/${l.id}`, l.created_at)}>
                <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />לקוח חדש
                </div>
                <div className="mt-1.5">
                  <PersonLine name={l.full_name || 'לקוח חדש'} phone={l.phone_number} avatarUrl={l.profile_picture_url} />
                </div>
                {l.interest_tag && <p className="mt-1 text-xs text-muted-foreground">{l.interest_tag}</p>}
              </NotifRow>
            );
          })}

          {showWorkspace && visibleTours.map((t: any) => (
            <NotifRow key={t.id} {...rowProps([t.id], '/command-center', t.created_at)}>
              <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-primary">
                <CalendarClock className="h-3.5 w-3.5 shrink-0" />סיור חדש
              </div>
              <div className="mt-1.5">
                <PersonLine name={t.client_name || 'לקוח'} phone={t.client_phone} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t.property_title || 'נכס'}
                {t.scheduled_at ? ` · ${new Date(t.scheduled_at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
              </p>
            </NotifRow>
          ))}

          {showWorkspace && visibleInbound.map(({ row: m, count, extraIds }) => (
            <NotifRow key={m.lead_id ?? m.id} {...rowProps([m.id, ...extraIds], m.lead_id ? `/inbox?chat=${m.lead_id}&message=${m.id}` : null, m.created_at)}>
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <PersonLine name={m.leads?.full_name || 'לקוח'} phone={m.leads?.phone_number} avatarUrl={m.leads?.profile_picture_url} />
                </div>
                {count > 1 && (
                  <span className="shrink-0 rounded-full bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    {count}
                  </span>
                )}
              </div>
              {m.content && <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/80">{m.content}</p>}
            </NotifRow>
          ))}

          {showWorkspace && visibleRitaSmsReplies.map((n: any) => {
            const key = `rita-${n.id}`;
            const lead = smsLeads[n.lead_id];
            return (
              <NotifRow key={key} {...rowProps([key], n.deep_link || (n.lead_id ? `/inbox?chat=${n.lead_id}` : null), n.created_at)}>
                <div className="flex min-w-0 items-start gap-2.5">
                  <RitaSquareAvatar semi={isSemiMode(n.delivery_result)} />
                  <div className="min-w-0 flex-1 space-y-1">
                    {lead ? <PersonLine name={lead.full_name || 'לקוח'} phone={lead.phone_number} avatarUrl={lead.profile_picture_url} /> : null}
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"><MessageCircle className="h-3 w-3 shrink-0" />השיבה בהודעת SMS</p>
                    {n.body && <p className="whitespace-pre-wrap text-sm text-foreground/80">{n.body}</p>}
                  </div>
                </div>
              </NotifRow>
            );
          })}

          {showWorkspace && visibleAlerts.map((a: any) => {
            const keyword = a.content ? getMatchedKeyword(a.content) : '';
            return (
              <NotifRow key={a.id} {...rowProps([a.id], a.lead_id ? `/inbox?chat=${a.lead_id}&message=${a.id}` : null, a.created_at)}>
                <div className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                  <span className="min-w-0 text-sm group-data-[unread=true]:font-bold">{voterMap[a.lead_id ?? ''] || 'לקוח'}</span>
                  {keyword && (
                    <span className="shrink-0 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                      {keyword}
                    </span>
                  )}
                </div>
                {a.content && <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/80">{a.content}</p>}
              </NotifRow>
            );
          })}

          {allKeys.length === 0 && (!showAdmin || (activeBudgetAlerts.length === 0 && visibleAdminPending.length === 0)) && (
            <p className="py-8 text-center text-sm text-muted-foreground">אין התראות</p>
          )}
          </div>
        </div>
      </PopoverContent>
    </Popover><Dialog open={settingsOpen} onOpenChange={setSettingsOpen}><DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-md"><DialogHeader><DialogTitle>הגדרות התראות</DialogTitle><DialogDescription>סוגי הודעות וערוצי קבלה</DialogDescription></DialogHeader><NotificationPreferencesPanel compact onSaved={() => setSettingsOpen(false)} /></DialogContent></Dialog></>
  );
}

type NotifPerson = { profileId?: string; leadId?: string; name?: string | null; avatarUrl?: string | null };

/** Rita's visitor alert body: name, phone and the message, one per line. */
function parseVisitorBody(body: string | null | undefined) {
  const lines = String(body ?? '').split('\n');
  const name = lines[0]?.trim() || 'מבקר/ת';
  const phoneLike = /^\+?[\d\s-]{8,16}$/.test(lines[1]?.trim() ?? '');
  return { name, phone: phoneLike ? lines[1]!.trim() : '', message: lines.slice(phoneLike ? 2 : 1).join('\n').trim() };
}

/** Semi automatic when the notification says so; anything else (or nothing) counts as automatic. */
function isSemiMode(meta: unknown): boolean {
  const m = (meta ?? {}) as { mode?: string; rita_mode?: string };
  return ['semi', 'copilot'].includes(String(m.mode ?? m.rita_mode ?? ''));
}

/** Rita as a small square photo with no frame; the robot in the corner is green for automatic and orange for semi automatic. */
function RitaSquareAvatar({ semi }: { semi: boolean }) {
  return (
    <span className="relative inline-flex shrink-0" title={semi ? 'ריטה, חצי אוטומט' : 'ריטה, טייס אוטומטי'}>
      <RitaAvatar className="h-9 w-9 rounded-md ring-0" />
      <BotIcon aria-hidden="true" className="absolute -right-2 -top-2 h-3.5 w-3.5" style={{ color: semi ? '#f97316' : '#00e640' }} strokeWidth={2.6} />
    </span>
  );
}

/** A person: round picture (initials when none), then name and phone on one line. */
function PersonLine({ name, phone, avatarUrl }: { name: string; phone?: string | null; avatarUrl?: string | null }) {
  const shownPhone = phone ? formatPhoneDisplay(phone) : '';
  return (
    <div className="flex min-w-0 items-center gap-2">
      <VoterAvatar fullName={name} profilePictureUrl={avatarUrl} className="h-7 w-7" textClassName="text-[10px]" />
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="min-w-0 text-sm group-data-[unread=true]:font-bold">{name}</span>
        {shownPhone && shownPhone !== '-' && <span dir="ltr" className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{shownPhone}</span>}
      </div>
    </div>
  );
}

/**
 * One notification card: time and a small action row on top (open, read toggle, delete),
 * then the content at full width. Unread cards get a light tint and bold names.
 */
function NotifRow({
  unread,
  at,
  onDelete,
  onToggleRead,
  onOpen,
  children,
}: {
  unread: boolean;
  at?: string | null;
  onDelete: () => void;
  onToggleRead: () => void;
  onOpen?: () => void;
  children: React.ReactNode;
}) {
  const iconBtn = 'grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors';
  return (
    <div
      data-unread={unread}
      className={cn(
        'group min-w-0 rounded-xl border p-3 text-right shadow-sm transition-colors',
        unread ? 'border-primary/25 bg-primary/[0.06]' : 'border-border/60 bg-card',
      )}
    >
      <div className="mb-1.5 flex items-center gap-2">
        {/* The envelope shows the state (closed: not read yet, open: read) and toggles it. */}
        <button type="button" aria-label={unread ? 'סימון כנקרא' : 'סימון כלא נקרא'} title={unread ? 'לא נקרא, לחיצה לסימון כנקרא' : 'נקרא, לחיצה לסימון כלא נקרא'} onClick={onToggleRead} className={cn(iconBtn, '-ms-1 h-6 w-6 text-muted-foreground hover:bg-primary/10 hover:text-primary', unread && 'text-primary')}>
          {unread ? <Mail className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />}
        </button>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
          {at ? formatDistanceToNow(new Date(at), { addSuffix: true, locale: he }) : ''}
        </span>
        <div className="flex shrink-0 items-center">
          {onOpen && (
            <button type="button" aria-label="פתיחה" title="פתיחה" onClick={onOpen} className={cn(iconBtn, 'text-muted-foreground hover:bg-primary/10 hover:text-primary')}>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" aria-label="מחיקת ההתראה" title="מחיקה" onClick={onDelete} className={cn(iconBtn, 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive')}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div
        className={cn('min-w-0 break-words [overflow-wrap:anywhere]', onOpen && 'cursor-pointer')}
        onClick={(e) => {
          // The body opens the target too, but never while typing or picking text inside it.
          if (!onOpen || (e.target as HTMLElement).closest('textarea, button, a, input')) return;
          if (window.getSelection()?.toString()) return;
          onOpen();
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** A question Rita escalated: the answer is saved for Rita to learn from, and she answers alone from then on. */
function RitaTeamAnswer({ notification, onDone }: { notification: { id: string; title: string; body: string; deep_link: string | null; delivery_result?: unknown }; onDone: () => void }) {
  const meta = (notification.delivery_result ?? {}) as { question?: string; asker?: string };
  const question = meta.question || notification.body.replace(/^❓\s*[^:]*:\s*/, '');
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const { user } = useAuth();
  const save = async () => {
    if (!answer.trim()) return;
    setSaving(true);
    const { error } = await (supabase.from as any)('rita_team_answers').insert({ question: anonymizeLearnedText(question, [meta.asker]), answer: anonymizeLearnedText(answer.trim(), [meta.asker]), notification_id: notification.id, created_by: user?.id ?? null });
    setSaving(false);
    if (error) { toast.error('השמירה נכשלה. נסו שוב.'); return; }
    setSaved(true); onDone(); toast.success('ריטה למדה את התשובה ותענה כך מעכשיו');
  };
  return <div className="min-w-0 space-y-1.5 text-right">
    <span className="block text-sm group-data-[unread=true]:font-bold">{notification.title}</span>
    <span className="block whitespace-pre-wrap break-words text-sm text-muted-foreground">{notification.body}</span>
    {saved ? <span className="block text-xs font-semibold text-success">התשובה נשמרה, ריטה תשתמש בה בפעם הבאה</span> : <>
      <textarea value={answer} onChange={e => setAnswer(e.target.value)} rows={2} placeholder="תשובה כללית לכל משתמש, בלי שמות וטלפונים" aria-label="תשובה לריטה" className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-sm" />
      {answer.trim() && <Button size="sm" className="h-7 bg-success text-success-foreground hover:bg-success/90" disabled={saving} onClick={() => void save()}>{saving ? 'שומרת…' : 'שמירה ולמידה'}</Button>}
    </>}
  </div>;
}
