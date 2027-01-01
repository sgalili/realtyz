import { CreditCoins } from '@/components/icons/CreditCoins';
import { CardNoteBlock } from '@/components/tasks/CardNoteBlock';
import { userStatusKey } from '@/lib/userStatus';
import { ToraffLoader } from '@/components/ui/toraff-loader';
import { fetchInviteDelivery } from '@/lib/inviteDelivery';
import { messageFailureReason } from '@/lib/chatReceipts';
import { SwipeDismiss, markSeen, wasSeen } from './SwipeDismiss';
import { SearchReveal } from '@/components/ui/search-reveal';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import { UserActivityFeed } from './UserActivityFeed';
import { createPortal, flushSync } from 'react-dom';
import { useInviteQueue } from '@/components/admin/BrokerInviteBatchMenu';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent, type TouchEvent as RTouchEvent } from 'react';
import { useSessionState } from '@/hooks/useSessionState';
import { readAllPages } from '@/lib/readAllPages';
import { DragGrip } from '@/components/ui/drag-grip';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Bell, ShieldCheck, ShieldAlert, ShieldX, Shield, Archive, LayoutGrid, List, Activity, Ban, Ghost, ChevronDown, CircleCheck, ScanSearch, Home, MessageCircle, MoreVertical, Pencil, Phone, StickyNote, Trash2, User as UserIcon, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FixedTablePanel } from '@/components/ui/horizontal-table-scroll';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { Textarea } from '@/components/ui/textarea';
import { SelectBox } from '@/components/ui/multi-select-controls';
import { SelectionSlot } from './adminSelection';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { LeadRitaModeBadge } from '@/components/inbox/LeadRitaModeBadge';
import { markSignupsSeen, readSignupsSeenAt } from '@/lib/adminSignupsSeen';
import { Face } from './RecentSignupsSummary';
import { UserTimeline, useUserConversation, shownText } from './UserConversation';
import { UserNudgeDialog, NEXT_STEP_LABEL, stepLine, joinReminderText, joinReminderLine, type NextStep, type NudgeStatus } from './UserNudgeDialog';
import { PendingBrokerToolbar } from '@/components/admin/BrokerContactQueueCard';
import { RemovalNotice, type ContactSuppression } from './RemovalNotice';
import { BlockedContactsList, useBlockedContacts } from './BlockedContactsList';
import { personalBrokerLink, renderBrokerInvitation } from '@/lib/brokerInvitation';
import { coldInvitationBody } from '../../../../supabase/functions/_shared/brokerInvitationTemplate';
import { ACTION_LABEL, useUsersPulse, type LastAction } from './useUsersPulse';
import { BulkModeProgress } from './BulkRitaModePanel';
import { Ticks } from '@/components/inbox/PersonalWaChatBubbles';

export type LicenseState = 'verified' | 'pending' | 'failed' | 'none';
export type CommandAccount = { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; avatar_url?: string | null; last_sign_in_at?: string | null; city?: string | null; gender?: string | null; is_suspended?: boolean | null; archived_at?: string | null };
type StatusKey = 'waiting' | 'new' | 'active' | 'dormant' | 'stuck';
type TabKey = StatusKey | 'all';

const DAY = 86400000;
/** Invitations treat an account that never signed in like a stuck one. */
const nudgeOf = (s: StatusKey): NudgeStatus => s === 'waiting' ? 'stuck' : s;
/** name: the card shows the status by the color of the full name (no pill): green active, dark yellow dormant, red stuck, orange new, black waiting. */
const STATUS: Record<StatusKey, { label: string; chip: string; ring: string; edge: string; name: string }> = {
  waiting: { label: 'ממתין', chip: 'bg-muted text-muted-foreground', ring: 'ring-muted-foreground', edge: 'border-s-muted-foreground', name: 'text-foreground' },
  new: { label: 'חדש', chip: 'bg-rita-semi/10 text-rita-semi', ring: 'ring-rita-semi', edge: 'border-s-rita-semi', name: 'text-[#f97316]' },
  active: { label: 'פעיל', chip: 'bg-success/15 text-success', ring: 'ring-success', edge: 'border-s-success', name: 'text-[#16a34a]' },
  dormant: { label: 'רדום', chip: 'bg-warning/15 text-warning', ring: 'ring-warning', edge: 'border-s-warning', name: 'text-[#ca8a04]' },
  stuck: { label: 'תקוע', chip: 'bg-destructive/10 text-destructive', ring: 'ring-destructive', edge: 'border-s-destructive', name: 'text-[#dc2626]' },
};
const TABS: { key: TabKey; label: string; tile: string }[] = [
  { key: 'all', label: 'כולם', tile: 'text-foreground bg-muted/60 border-border' },
  { key: 'new', label: 'חדשים', tile: 'text-rita-semi bg-rita-semi/10 border-rita-semi/30' },
  { key: 'active', label: 'פעילים', tile: 'text-success bg-success/10 border-success/30' },
  { key: 'dormant', label: 'רדומים', tile: 'text-warning bg-warning/10 border-warning/30' },
  { key: 'stuck', label: 'תקועים', tile: 'text-destructive bg-destructive/10 border-destructive/30' },
  { key: 'waiting', label: 'ממתינים', tile: 'text-sky-700 bg-sky-500/10 border-sky-500/30' },
];
const FEMALE_ACTION: Record<string, string> = { rita: 'כתבה לריטה', listing: 'הוסיפה נכס', lead: 'הוסיפה לקוח', campaign: 'יצאה לקמפיין', credit: 'פעולה בארנק', whatsapp: 'כתבה לריטה בוואטסאפ', login: 'נכנסה למערכת' };

const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';
const intlPhone = (raw: string | null | undefined) => {
  const d = (raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  return d.startsWith('972') ? d : d.startsWith('0') ? `972${d.slice(1)}` : d;
};
/** A reminder from my personal WhatsApp only opens the chat: 'nudge_open' until I confirm it went out ('nudge') or not ('nudge_void'). */
type NoteKind = 'note' | 'nudge' | 'nudge_open' | 'nudge_void';

/** "לפני 5 דקות", "לפני 3 שעות", "לפני יומיים" */
export function ago(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const days = Math.round(h / 24);
  if (days < 30) return days === 1 ? 'אתמול' : days === 2 ? 'לפני יומיים' : `לפני ${days} ימים`;
  const months = Math.round(days / 30);
  return months === 1 ? 'לפני חודש' : months === 2 ? 'לפני חודשיים' : `לפני ${months} חודשים`;
}
const actionText = (last: LastAction, female: boolean) => `${(female ? FEMALE_ACTION : ACTION_LABEL)[last.kind] ?? (female ? 'פעילה' : 'פעיל')} · ${ago(last.at)}`;


/** Opens its content with a slow slide downward. */
const LICENSE_LOOK: Record<LicenseState, { Icon: typeof Shield; cls: string; label: string }> = {
  verified: { Icon: ShieldCheck, cls: 'text-success', label: 'רישיון תיווך אומת מול המאגר הלאומי' },
  pending: { Icon: ShieldAlert, cls: 'text-amber-500 animate-pulse', label: 'בקשת אימות רישיון ממתינה לאישור' },
  failed: { Icon: Shield, cls: 'text-muted-foreground', label: 'ניסינו לאמת את הרישיון ולא הצלחנו' },
  none: { Icon: ShieldX, cls: 'text-destructive', label: 'הרישיון עוד לא נבדק' },
};
/** The broker license shield before the name: green verified, amber waiting for me, grey failed, red X never checked. A tap opens the review. */
function LicenseShield({ state, onOpen }: { state: LicenseState | null; onOpen: () => void }) {
  const { Icon, cls, label } = state ? LICENSE_LOOK[state] : { Icon: Shield, cls: 'text-muted-foreground', label: 'סוג משתמש וגישה לחשבון' };
  return <span role="button" tabIndex={0} aria-label={label} title={label} className="-m-0.5 shrink-0 rounded p-0.5 hover:bg-muted"
    onClick={e => { e.stopPropagation(); onOpen(); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onOpen(); } }}>
    <Icon className={`h-4 w-4 ${cls}`} aria-hidden />
  </span>;
}

function SlideDown({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(r); }, []);
  return <div className={`grid transition-[grid-template-rows] duration-700 ease-out ${shown ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div className="min-h-0 overflow-hidden">{children}</div></div>;
}

/** The nearest ancestor that scrolls vertically, or null for the window. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; }
  return null;
}

/** When a status happened: in words within 48 hours ("היום ב 09:30", "אתמול ב 14:20", "מחר ב 10:00"), otherwise the date and time. */
export function statusWhen(iso: string, now = new Date()) {
  const at = new Date(iso);
  const time = at.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(at) - dayStart(now)) / 86400000);
  if (Math.abs(now.getTime() - at.getTime()) <= 48 * 3600000) {
    if (days === 0) return `היום ב ${time}`;
    if (days === -1) return `אתמול ב ${time}`;
    if (days === -2) return `שלשום ב ${time}`;
    if (days === 1) return `מחר ב ${time}`;
    if (days === 2) return `מחרתיים ב ${time}`;
  }
  return `${at.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} ${time}`;
}

export function UsersCommandCenter({ accounts: rawAccounts, loginFilter = 'all', isImported, notInvited, invitedAtOf, firstLoginOf, sourceOf, onOpenImports, roleLabel, officeOf, listingsOf, importedListingsOf, buyersOf, balanceOf, onActivity, onEdit, onDelete, canDelete, onToggleSuspend, renderControls, ready = true, selecting, selected, onToggleSelect, onLongPressSelect, onVisibleIds, onTabChange, searching = false, searchOpen = false, searchSlot, belowTabs, factsRef, licenseOf, renderLicensePanel }: {
  /** Filled with a reader of each account's status and a short summary of its activity, for Rita's personal invitations. */
  factsRef?: { current: ((id: string) => { status: string; facts: string; line?: string; fixed?: string }) | null };
  /** A quiet line right under the tabs that scrolls away with the page. */
  belowTabs?: ReactNode;
  /** The users search field: it opens beside the view switch, in the row above the tabs. */
  searchSlot?: ReactNode;
  searchOpen?: boolean;
  /** The quiet lines under the tabs that hide together with the single X (welcome, window nudge, and later ones). */
  /** Broker license check for a user: verified in the national registry, waiting for my approval, tried and failed, or never tried; null when not a broker. */
  licenseOf?: (id: string) => LicenseState | null;
  /** The inline approve or reject panel that opens from the license shield. */
  renderLicensePanel?: (a: CommandAccount, close: () => void) => ReactNode;
  /** A search is typed: show every match, whatever tab is chosen. */
  searching?: boolean;
  /** 'yes': signed in at least once, 'no': never signed in. */
  loginFilter?: string;
  accounts: CommandAccount[];
  /** Accounts created by the broker/developer import; until they sign in they are managed only in the import area. */
  isImported: (id: string) => boolean;
  /** First login of an imported broker (OTP), from the onboarding record; auth sign in time may be missing. */
  firstLoginOf?: (id: string) => string | null;
  /** An imported account that has not been sent its first invitation yet. */
  notInvited: (id: string) => boolean;
  /** When the first invitation went out (any channel), for the waiting tab order. */
  invitedAtOf?: (id: string) => string | null;
  /** Where the account came from, as far as we know. */
  sourceOf: (id: string) => string;
  onOpenImports: () => void;
  roleLabel: (id: string) => string;
  officeOf: (id: string) => string | null;
  listingsOf: (id: string) => number;
  /** Listings we imported into the account before the user ever signed in (broker/developer import). */
  importedListingsOf: (id: string) => number;
  buyersOf: (id: string) => number;
  balanceOf: (id: string) => number | undefined;
  onOpenCrm: (a: CommandAccount) => void;
  onActivity: (a: CommandAccount) => void;
  onEdit: (a: CommandAccount) => void;
  onDelete: (a: CommandAccount) => void;
  canDelete: (id: string) => boolean;
  onToggleSuspend: (a: CommandAccount) => void;
  /** Quick inline editors for an open card: user type, wallet credits, invitations. */
  renderControls: (a: CommandAccount) => ReactNode;
  /** The parent's own status inputs (listings, imported listings) have loaded. */
  ready?: boolean;
  /** A long press on a card starts multi selection with that card. */
  onLongPressSelect: (id: string) => void;
  /** The ids shown now (current tab or archive), for "select all". */
  onVisibleIds: (ids: string[]) => void;
  /** A tab change ends multi select. */
  onTabChange?: () => void;
  selecting: boolean;
  selected: string[];
  onToggleSelect: (id: string) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setActiveWorkspace } = useWorkspace();
  const since = useRef(readSignupsSeenAt(user?.id));
  useEffect(() => { if (user?.id) markSignupsSeen(user.id); }, [user?.id]);
  const allIds = useMemo(() => rawAccounts.map(a => a.id), [rawAccounts]);
  const pulse = useUsersPulse(allIds);
  // The last message in each user's chat with Rita (either side), shown as the card's status line with its date and time.
  // A user with no phone on the profile (an account we opened from Yad2) is still reachable on the WhatsApp number found there.
  const waPhones = useQuery({ queryKey: ['super-admin-users-wa-phones', allIds.length], enabled: allIds.length > 0, staleTime: 300000, queryFn: async () => {
    const map = new Map<string, string>();
    for (let i = 0; i < allIds.length; i += 200) {
      const { data } = await supabase.from('broker_whatsapp_contacts').select('broker_id, whatsapp_phone').in('broker_id', allIds.slice(i, i + 200));
      for (const row of (data ?? []) as { broker_id: string; whatsapp_phone: string | null }[]) if (row.whatsapp_phone && !map.has(row.broker_id)) map.set(row.broker_id, row.whatsapp_phone);
    }
    return map;
  } });
  const lastChat = useQuery({ queryKey: ['super-admin-users-last-rita-message', allIds.length], enabled: allIds.length > 0, staleTime: 30000, refetchInterval: 60000, queryFn: async () => {
    const out = new Map<string, { role: string; content: string; created_at: string }>();
    for (let i = 0; i < allIds.length; i += 400) {
      const { data, error } = await (supabase.rpc as any)('super_admin_users_last_rita_message', { _ids: allIds.slice(i, i + 400) });
      if (error) return out; // Before the migration runs the line keeps the action summary.
      for (const r of (data ?? []) as { user_id: string; role: string; content: string; created_at: string }[]) out.set(r.user_id, r);
    }
    return out;
  } });
  const signedInOf = (a: CommandAccount) => pulse.signedInOf(a.id) ?? a.last_sign_in_at ?? firstLoginOf?.(a.id) ?? null;
  /** Anything the user did on their own: a listing they added (not one we imported), a message to Rita, or a real action. A user who acted never waits, even when no sign in was recorded. */
  const actedOnOwn = (id: string) => {
    const total = Math.max(listingsOf(id), pulse.liveListingsOf(id));
    const own = total - Math.min(importedListingsOf(id), total);
    const raw = pulse.lastActionOf(id);
    // For an account we opened, WhatsApp replies to the invitation (even an automatic one) are not actions in the app.
    return own > 0 || (!isImported(id) && pulse.messagesOf(id) > 0) || (!!raw && !(raw.kind === 'listing' && own === 0) && raw.kind !== 'login');
  };
  // A broker we imported waits until the first OTP login: WhatsApp replies to the invitation (even automatic ones) do not count.
  const isWaiting = (a: CommandAccount) => isImported(a.id) && !signedInOf(a);
  // Imported accounts that never signed in get the "waiting" status; that tab shows the broker import queue inline.
  // "כולם" counts every live account except those waiting for a first sign in, and equals the sum of the other status tiles. Archived accounts show only in the archive.
  const allAccounts = useMemo(() => loginFilter === 'all' ? rawAccounts : rawAccounts.filter(a => !!signedInOf(a) === (loginFilter === 'yes')), [rawAccounts, loginFilter, pulse]); // eslint-disable-line react-hooks/exhaustive-deps
  // Blocked accounts (removal request, deleted, outreach stopped after a no) live only in the archive's blocked tab.
  const blockedList = useBlockedContacts();
  const blockedCount = blockedList.data?.length ?? 0;
  // Every message sent and received with the account (Rita, WhatsApp, the app drawer), failed sends left out, for the card counter.
  const chatTotals = useQuery({ queryKey: ['admin-user-chat-totals'], staleTime: 30_000, refetchInterval: 60_000, retry: false, queryFn: async () => {
    const rows = await readAllPages<{ user_id: string; total: number }>((from, to) => (supabase.rpc as any)('super_admin_user_chat_totals').order('user_id').range(from, to), 1000);
    return new Map(rows.map(r => [r.user_id, Number(r.total)]));
  } });
  const chatTotalOf = (id: string) => chatTotals.data?.get(id) ?? pulse.messagesOf(id);
  const blockedIds = useMemo(() => new Set((blockedList.data ?? []).map(r => r.user_id).filter((x): x is string => !!x)), [blockedList.data]);
  // Who asked to be removed: on the removal list, nothing we start goes out to them.
  // The official WhatsApp 24 hour window per user: the time of their last message to Rita's official line.
  const waWindow = useQuery({ queryKey: ['official-wa-window'], staleTime: 30_000, refetchInterval: 60_000, queryFn: async () => {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: msgs } = await supabase.from('rita_live_messages').select('session_id,created_at').eq('role', 'user').gte('created_at', since).order('created_at', { ascending: false }).limit(2000);
    const ids = [...new Set((msgs ?? []).map(m => m.session_id))];
    if (!ids.length) return new Map<string, string>();
    const { data: sessions } = await supabase.from('rita_live_sessions').select('id,user_id,channel').in('id', ids).eq('channel', 'whatsapp');
    const owner = new Map((sessions ?? []).filter(x => x.user_id).map(x => [x.id, x.user_id as string]));
    const last = new Map<string, string>();
    for (const m of msgs ?? []) { const u = owner.get(m.session_id); if (u && !last.has(u)) last.set(u, m.created_at); }
    return last;
  } });
  const suppressions = useQuery({ queryKey: ['contact-suppressions'], staleTime: 60_000, refetchInterval: 120_000, queryFn: async () => {
    const { data, error } = await (supabase.from as any)('contact_suppressions').select('user_id,reason,source_text,created_at').is('lifted_at', null).not('user_id', 'is', null).order('created_at').limit(1000);
    if (error) return new Map<string, ContactSuppression>();
    return new Map(((data ?? []) as ContactSuppression[]).map(r => [r.user_id, r]));
  } });
  // Asked to be removed from the mailing list: never in the waiting list, straight to the archive (done once, quietly, for anyone not archived yet).
  const suppressedIds = useMemo(() => new Set(suppressions.data?.keys() ?? []), [suppressions.data]);
  const archivingRemoved = useRef(new Set<string>());
  useEffect(() => {
    const ids = rawAccounts.filter(a => suppressedIds.has(a.id) && !a.archived_at && !archivingRemoved.current.has(a.id)).map(a => a.id);
    if (!ids.length) return;
    ids.forEach(id => archivingRemoved.current.add(id));
    void (supabase.rpc as any)('super_admin_set_archived', { _user_ids: ids, _archived: true }).then(({ error }: { error: unknown }) => { if (!error) void qc.invalidateQueries({ queryKey: ['admin-profiles'] }); });
  }, [rawAccounts, suppressedIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useMemo(() => allAccounts.filter(a => !a.archived_at && !blockedIds.has(a.id) && !suppressedIds.has(a.id)), [allAccounts, blockedIds, suppressedIds]);
  const archived = useMemo(() => allAccounts.filter(a => !!a.archived_at && !blockedIds.has(a.id)), [allAccounts, blockedIds]);
  // The scanner bar leaves a place for the archive icon; find it once it is on the page.
  const [archiveSlot, setArchiveSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => { const el = document.querySelector<HTMLElement>('[data-users-archive-slot]'); setArchiveSlot(prev => (prev === el ? prev : el)); };
    find();
    let raf = 0;
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; find(); }); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
  const waiting = live.filter(isWaiting);
  const accounts = useMemo(() => live.filter(a => !isWaiting(a)), [live, isImported, pulse]); // eslint-disable-line react-hooks/exhaustive-deps
  const [archiveView, setArchiveView] = useSessionState<boolean>('admin-users:archive', false, (v): v is boolean => typeof v === 'boolean');
  // The archive holds two tabs: archived accounts, and the blocked list (removal requests, deleted accounts, outreach stopped after a no).
  const [archiveTab, setArchiveTab] = useSessionState<'archive' | 'blocked'>('admin-users:archive-tab', 'archive', (v): v is 'archive' | 'blocked' => v === 'archive' || v === 'blocked');
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const pressProps = (id: string) => ({
    onPointerDown: (e: RPointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const timer = window.setTimeout(() => { if (press.current) press.current.fired = true; onLongPressSelect(id); navigator.vibrate?.(30); }, 550);
      press.current = { timer, x: e.clientX, y: e.clientY, fired: false };
    },
    onPointerMove: (e: RPointerEvent) => { const p = press.current; if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { clearTimeout(p.timer); press.current = null; } },
    onPointerUp: () => { if (press.current && !press.current.fired) { clearTimeout(press.current.timer); press.current = null; } },
    onPointerCancel: () => { if (press.current) clearTimeout(press.current.timer); press.current = null; },
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
    // While selecting, a tap anywhere on the card only adds or removes it; nothing inside the card runs.
    onClickCapture: (e: RMouseEvent) => {
      if (press.current?.fired) { press.current = null; e.preventDefault(); e.stopPropagation(); return; }
      if (selecting) { e.preventDefault(); e.stopPropagation(); onToggleSelect(id); }
    },
  });
  /** A click right after a long press, or while selecting, does not open the card. */
  const tapCard = (a: CommandAccount, open: boolean) => {
    if (press.current?.fired) { press.current = null; return; }
    if (selecting) { onToggleSelect(a.id); return; }
    setOpenId(open ? null : a.id);
  };
  const originOf = (a: CommandAccount) => {
    const base = sourceOf(a.id);
    const first = pulse.firstRitaChannelOf(a.id);
    if ((base === 'הרשמה עצמית' || base.startsWith('כניסה ישירה')) && first?.channel === 'whatsapp' && Date.parse(first.at) <= Date.parse(a.created_at) + 600000) return 'הגיע דרך ריטה בוואטסאפ';
    return base;
  };
  // The last tab stays chosen when leaving the page and coming back, or after a refresh.
  const [tab, setTab] = useSessionState<TabKey>('admin-users:tab', 'all', (v): v is TabKey => TABS.some(t => t.key === v));
  // An empty tab says which group is empty (no active users, no dormant users...).
  const emptyText = searching ? 'לא נמצאו משתמשים בחיפוש הזה' : tab === 'all' ? 'אין עדיין משתמשים' : `אין משתמשים ${TABS.find(t => t.key === tab)?.label ?? ''}`.trim();
  const [view, setViewState] = useState<'cards' | 'list'>(() => { try { return localStorage.getItem('admin-users-view') === 'list' ? 'list' : 'cards'; } catch { return 'cards'; } });
  const setView = (v: 'cards' | 'list') => { setViewState(v); try { localStorage.setItem('admin-users-view', v); } catch { /* noop */ } };
  // Kept for the session, so back from a user's CRM card returns to the same open card.
  const [openId, setOpenId] = useSessionState<string | null>('admin-users:open', null, (v): v is string | null => v === null || typeof v === 'string');
  const openConv = useUserConversation(openId);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const cardRefs = useRef(new Map<string, HTMLLIElement>());
  // Dragging the handle under the column titles up gives the whole screen to the table: tabs and search scroll away.
  const [full, setFull] = useState(false);
  const [, setHeadH] = useState(40);
  // Free drag: the table follows the finger, from its place under the tabs up to the bottom of the blue hero.
  const drag = useRef<{ y: number; scroll: number; max: number; parent: HTMLElement | null; moved: boolean } | null>(null);
  const manualFull = useRef(false);
  const handleProps = {
    onPointerDown: (e: RPointerEvent) => {
      const list = listRef.current; const parent = scrollParent(list);
      const scroll = parent?.scrollTop ?? 0;
      // The table rises only up to right under the pinned tabs.
      const max = list && parent ? scroll + list.getBoundingClientRect().top - parent.getBoundingClientRect().top - ((tabsRef.current?.offsetHeight ?? 0) + 4) : scroll;
      drag.current = { y: e.clientY, scroll, max, parent, moved: false };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: RPointerEvent) => {
      const d = drag.current; if (!d || !d.parent) return;
      const dy = e.clientY - d.y;
      if (!d.moved) { if (Math.abs(dy) < 6) return; d.moved = true; if (!full) { manualFull.current = true; setFull(true); } }
      d.parent.scrollTop = Math.max(0, Math.min(d.max, d.scroll - dy));
      const list = listRef.current;
      if (list) setFit(f => ({ ...f, max: Math.max(280, window.innerHeight - list.getBoundingClientRect().top - 8) }));
    },
    onPointerUp: () => {
      const d = drag.current; drag.current = null; if (!d) return;
      if (!d.moved) { setFull(f => !f); return; }
      // Dragged all the way back down: the tabs pin again as usual.
      if ((d.parent?.scrollTop ?? 0) <= 2) { manualFull.current = true; setFull(false); }
    },
    onPointerCancel: () => { drag.current = null; },
  };
  // The tabs and the search row mount only once every status input has loaded: the effects that measure them wait for it.
  // Once shown in this visit to the app, coming back opens at once from the cache while the inputs refresh behind it.
  const allReady = useUsersShownOnce(ready && pulse.ready);
  // The gap between the blue hero and the tabs is always the pinned one: the page's top padding above the tabs is cancelled.
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const tabs = tabsRef.current; const parent = scrollParent(tabs); if (!tabs || !parent || parent.scrollTop > 0) return;
    // A sticky box pins inside the scroll container's padding.
    const pinned = (parseFloat(getComputedStyle(parent).paddingTop) || 0) - 8;
    const extra = tabs.getBoundingClientRect().top - parent.getBoundingClientRect().top - pinned;
    if (extra > 1) setLift(l => Math.min(24, l + extra));
  }, [view, allReady]);
  // The search row starts folded (unless a search is already typed). It opens with a downward pull while the page
  // is at its top; scrolled away again under the pinned tabs, it folds again.
  const [barHidden, setBarHidden] = useState(() => !searching);
  // The WhatsApp scanner bar stays fixed under the tabs on all six tabs; only the search row above them folds.
  const barRef = useRef<HTMLDivElement | null>(null);
  const [barH, setBarH] = useState(0);
  const folded = useRef(!searching);
  useLayoutEffect(() => {
    const bar = barRef.current; if (!bar) return;
    const read = () => setBarH(bar.offsetHeight);
    read();
    const ro = new ResizeObserver(read); ro.observe(bar);
    return () => ro.disconnect();
  }, [allReady]);
  // The scroll container's top padding: the pinned tabs sit flush under the hero, covering it, so nothing peeks above them.
  const [padTop, setPadTop] = useState(8);
  useLayoutEffect(() => { const parent = scrollParent(tabsRef.current); if (parent) setPadTop(parseFloat(getComputedStyle(parent).paddingTop) || 0); }, [allReady]);
  // The pinned tabs' full height (the search row folds inside them), for pinning an open card flush under them.
  const [tabsH, setTabsH] = useState(0);
  useLayoutEffect(() => {
    const tabs = tabsRef.current; if (!tabs) return;
    const read = () => setTabsH(tabs.offsetHeight);
    read();
    const ro = new ResizeObserver(read); ro.observe(tabs);
    return () => ro.disconnect();
  }, [allReady]);
  useEffect(() => {
    const scroller = () => scrollParent(tabsRef.current) ?? (document.scrollingElement as HTMLElement | null);
    let touch: { y: number; atTop: boolean } | null = null;
    const atTop = () => (scroller()?.scrollTop ?? 0) <= 0;
    let topSince = atTop() ? Date.now() - 1000 : 0;
    // Two separate pulls down at the top open the search row again; one pull alone only lands at the top.
    let pulls = 0; let lastPull = 0;
    const show = () => {
      if (!folded.current) return;
      const now = Date.now(); if (now - lastPull < 450) return;
      lastPull = now; pulls += 1;
      if (pulls < 2) return;
      pulls = 0; folded.current = false; setBarHidden(false);
    };
    // The hero magnifier: open the search row at once, scrolled to the top, with the cursor in the field.
    const openSearch = () => {
      pulls = 0; folded.current = false; setBarHidden(false);
      const el = scroller(); if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => document.querySelector<HTMLInputElement>('#admin-users-search input')?.focus(), 320);
    };
    window.addEventListener('admin-users:search', openSearch);
    const onScroll = () => {
      const el = scroller(); const tabs = tabsRef.current; const bar = barRef.current; if (!el || !tabs || !bar) return;
      if (el.scrollTop <= 0) { if (!topSince) topSince = Date.now(); return; }
      topSince = 0; pulls = 0;
      if (folded.current || tabs.contains(document.activeElement)) return;
      // Fold only when the row has fully scrolled out above the pinned tabs, and keep the page still while it folds.
      const isDoc = el === document.scrollingElement;
      const rootTop = isDoc ? 0 : el.getBoundingClientRect().top;
      const padTop = isDoc ? 0 : parseFloat(getComputedStyle(el).paddingTop) || 0;
      const h = bar.offsetHeight;
      // Pinned: the box sits at its sticky offset, so only the tabs show and the row is above them.
      if (tabs.getBoundingClientRect().top > rootTop + padTop - 8 - h + 1) return;
      folded.current = true;
      flushSync(() => setBarHidden(true));
      el.scrollTop = Math.max(0, el.scrollTop - h);
    };
    const pulledAtTop = () => atTop() && topSince > 0 && Date.now() - topSince > 250;
    const onWheel = (e: WheelEvent) => { if (e.deltaY < -4 && pulledAtTop()) show(); };
    const onTouchStart = (e: TouchEvent) => { touch = { y: e.touches[0]?.clientY ?? 0, atTop: pulledAtTop() }; };
    // Only a real pull down from the very top (a long drag, after resting at the top) opens it; scrolling up to the top does not.
    const onTouchMove = (e: TouchEvent) => { const y = e.touches[0]?.clientY; if (!touch || y == null) return; if (touch.atTop && y - touch.y > 70) { touch = null; show(); } };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      window.removeEventListener('admin-users:search', openSearch);
      document.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('wheel', onWheel);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
    };
  }, [allReady]);
  // The list fills the screen right below the pinned tabs.
  const [fit, setFit] = useState({ max: 520, top: 160 });
  useEffect(() => {
    const measure = () => {
      const tabs = tabsRef.current; if (!tabs) return;
      const parent = scrollParent(tabs);
      // The tabs pin flush under the blue hero (the page's 8px top padding is cancelled), the list right under them.
      // The five tabs always stay pinned, in both views and when the table is enlarged.
      const top = tabs.offsetHeight + 4;
      const screenTop = (parent ? parent.getBoundingClientRect().top : 0) + top;
      setFit({ top, max: Math.max(280, window.innerHeight - screenTop - 8) });
      const head = listRef.current?.querySelector('thead'); if (head) setHeadH(head.getBoundingClientRect().height);
    };
    measure();
    // The search row folds over 300ms: measure again once it settles.
    const later = window.setTimeout(measure, 320);
    window.addEventListener('resize', measure);
    return () => { clearTimeout(later); window.removeEventListener('resize', measure); };
  }, [view, full, barHidden, allReady]);
  // Going full screen brings the table's column titles right under the blue hero; going back shows the tabs again.
  useEffect(() => {
    if (view !== 'list') return;
    if (manualFull.current) { manualFull.current = false; return; }
    const t = window.setTimeout(() => {
      if (full) listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else scrollParent(tabsRef.current)?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 30);
    return () => clearTimeout(t);
  }, [full, view]);
  // The drag handle shows only when there is something to drag: content above the table, or the page already moved.
  const [canDrag, setCanDrag] = useState(false);
  useEffect(() => {
    if (view !== 'list') return;
    const list = listRef.current; const parent = scrollParent(list); if (!list || !parent) return;
    const check = () => setCanDrag(full || parent.scrollTop > 2 || list.getBoundingClientRect().top - parent.getBoundingClientRect().top - fit.top > 4);
    check();
    const ro = new ResizeObserver(check); ro.observe(parent); if (parent.firstElementChild) ro.observe(parent.firstElementChild);
    parent.addEventListener('scroll', check, { passive: true });
    return () => { ro.disconnect(); parent.removeEventListener('scroll', check); };
  }, [view, fit.top, full]);
  // One scroll for the whole page: a swipe inside the table first moves the page until the table reaches its
  // place under the tabs, and only then scrolls the rows; at the table's ends the page keeps scrolling.
  useEffect(() => {
    if (view !== 'list') return;
    const list = listRef.current; const box = list?.querySelector('[data-table-scroll]') as HTMLElement | null;
    const parent = scrollParent(list); if (!list || !box || !parent) return;
    let last = box.scrollTop;
    const onScroll = () => {
      const delta = box.scrollTop - last;
      if (delta > 0) {
        const room = list.getBoundingClientRect().top - parent.getBoundingClientRect().top - fit.top;
        const move = Math.min(Math.max(0, room), delta);
        if (move > 1) { parent.scrollTop += move; box.scrollTop -= move; }
      }
      last = box.scrollTop;
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => box.removeEventListener('scroll', onScroll);
  }, [view, fit.top, full]);
  // Opening a row brings it to the top of the list (under the column titles) and the list under the tabs.
  // In the cards view the open card scrolls up to right under the tabs.
  // Pulling the open row down unpins it, so the closed rows above can be seen again.
  const [pinned, setPinned] = useState(true);
  const pull = useRef<number | null>(null);
  const pullProps = {
    onTouchStart: (e: RTouchEvent) => { pull.current = e.touches[0]?.clientY ?? null; },
    onTouchMove: (e: RTouchEvent) => { const y0 = pull.current; const y = e.touches[0]?.clientY; if (y0 != null && y != null && y - y0 > 40) { pull.current = null; setPinned(false); } },
    onTouchEnd: () => { pull.current = null; },
  };
  useEffect(() => {
    if (!openId) return;
    setPinned(true);
    const t = window.setTimeout(() => {
      if (view === 'cards') {
        const card = cardRefs.current.get(openId); if (!card) return;
        const parent = scrollParent(card);
        const tabsH = tabsRef.current?.offsetHeight ?? 0;
        if (parent) parent.scrollTo({ top: card.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop - 20 - tabsH - 6, behavior: 'smooth' });
        return;
      }
      const row = rowRefs.current.get(openId);
      const box = row?.closest('[data-table-scroll]') as HTMLElement | null;
      if (!row || !box) return;
      // One smooth scroll at a time: nested smooth scrolls cancel each other on phones.
      listRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
      const head = box.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      box.scrollTo({ top: row.offsetTop - head, behavior: 'smooth' });
    }, 60);
    return () => clearTimeout(t);
  }, [openId, view]);
  const [limit, setLimit] = useState(30);
  const [activityFor, setActivityFor] = useState<string | null>(null);
  const [addFor, setAddFor] = useState<{ account: CommandAccount; kind: 'task' | 'call' | 'note'; text: string; when: string } | null>(null);
  const [licenseOpenId, setLicenseOpenId] = useState<string | null>(null);
  const [nudge, setNudge] = useState<{ account: CommandAccount; status: NudgeStatus; credits: number; step?: NextStep } | null>(null);
  const adminFirst = firstName(accounts.find(a => a.id === user?.id)?.full_name);

  // The Super Admin's own notes and reminders about each account, newest first.
  const notes = useQuery({ queryKey: ['super-admin-user-notes', user?.id], enabled: !!user?.id, staleTime: 30000, queryFn: async () => {
    const { data, error } = await (supabase as any).from('interaction_activity_log').select('id,content,created_at,metadata').eq('user_id', user!.id).eq('metadata->>source', 'super_admin_user_note').order('created_at', { ascending: false }).limit(1000);
    if (error) throw error;
    const map: Record<string, { id?: string; content: string; created_at: string; kind: string }[]> = {};
    for (const r of (data ?? []) as { id: string; content: string; created_at: string; metadata: { target_user_id?: string; kind?: string } }[]) {
      const id = r.metadata?.target_user_id; if (!id) continue;
      if ((r.metadata as { done?: boolean })?.done) continue; // marked done on the tasks page
      (map[id] ??= []).push({ id: r.id, content: r.content, created_at: r.created_at, kind: r.metadata?.kind ?? 'note' });
    }
    return map;
  } });
  const saveNote = useMutation({ mutationFn: async ({ account, text, kind }: { account: CommandAccount; text: string; kind: NoteKind }) => {
    const local = intlPhone(account.phone);
    let leadId: string | null = null;
    if (local) {
      const zero = `0${local.slice(3)}`;
      const { data } = await supabase.from('leads').select('id').in('phone_number', [zero, local, `+${local}`]).limit(1).maybeSingle();
      leadId = data?.id ?? null;
    }
    const { error } = await (supabase as any).from('interaction_activity_log').insert({
      user_id: user!.id, thread_key: leadId ? `lead:${leadId}` : `admin-user:${account.id}`, platform: kind !== 'note' ? 'whatsapp' : 'internal', action_type: 'note',
      actor_type: 'human', actor_id: user!.id, actor_label: 'סופר אדמין', content: text,
      metadata: { source: 'super_admin_user_note', kind, target_user_id: account.id, lead_id: leadId },
    });
    if (error) throw error;
  }, onSuccess: (_d, v) => { void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] }); if (v.kind !== 'note') void qc.invalidateQueries({ queryKey: ['super-admin-users-last-rita-message'] }); if (v.kind === 'note') { void qc.invalidateQueries({ queryKey: ['property-notes'] }); setAddFor(f => f && { ...f, text: '' }); toast.success('ההערה נשמרה'); } }, onError: () => toast.error('השמירה נכשלה. נסו שוב.') });

  // Open tasks I set on each user (linked by user id, or by the user's lead card in my CRM), soonest first.
  type OpenItem = { id: string; kind: 'task' | 'call' | 'note'; text: string; at: string };
  const userTasks = useQuery({ queryKey: ['super-admin-user-tasks', user?.id], enabled: !!user?.id, staleTime: 30000, queryFn: async () => {
    const { data, error } = await (supabase as any).from('scheduled_items').select('id,title,content,scheduled_for,metadata').eq('user_id', user!.id).eq('status', 'pending').eq('item_type', 'task').not('metadata->>lead_id', 'is', null).order('scheduled_for', { ascending: true }).limit(1000);
    if (error) throw error;
    const byLead = new Map<string, OpenItem[]>(), byUser = new Map<string, OpenItem[]>();
    for (const r of (data ?? []) as { id: string; title: string | null; content: string | null; scheduled_for: string; metadata: { lead_id?: string; target_user_id?: string; action_type?: string } | null }[]) {
      const item: OpenItem = { id: r.id, kind: r.metadata?.action_type === 'call' ? 'call' : 'task', text: (r.title || r.content || '').trim(), at: r.scheduled_for };
      if (!item.text) continue;
      if (r.metadata?.target_user_id) (byUser.get(r.metadata.target_user_id) ?? byUser.set(r.metadata.target_user_id, []).get(r.metadata.target_user_id)!).push(item);
      else if (r.metadata?.lead_id) (byLead.get(r.metadata.lead_id) ?? byLead.set(r.metadata.lead_id, []).get(r.metadata.lead_id)!).push(item);
    }
    return { byLead, byUser };
  } });
  /** Every open task, call and note on this user: tasks soonest first, then notes newest first. */
  const openItemsOf = (a: CommandAccount): OpenItem[] => {
    const lead = leadOf(a.phone)?.id;
    const tasks = [...(userTasks.data?.byUser.get(a.id) ?? []), ...(lead ? userTasks.data?.byLead.get(lead) ?? [] : [])].sort((x, y) => x.at.localeCompare(y.at));
    const notesOf = (notes.data?.[a.id] ?? []).filter(x => x.kind === 'note' && x.id).map(x => ({ id: x.id!, kind: 'note' as const, text: x.content, at: x.created_at }));
    return [...tasks, ...notesOf];
  };
  /** What a closed card pins: the next open task on this user, else my latest note. */
  const pinnedOf = (a: CommandAccount): OpenItem | null => openItemsOf(a)[0] ?? null;
  /** The item on the tasks page, in its own tab, opened and scrolled to; the hero back arrow returns here. */
  const openItem = (a: CommandAccount, item: OpenItem) => {
    setOpenId(a.id);
    const tab = item.kind === 'note' ? 'notes' : item.kind === 'call' ? 'calls' : 'tasks';
    navigate(`/command-center?tab=${tab}&focus=${encodeURIComponent(item.kind === 'note' ? item.id : `task-${item.id}`)}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  };
  const itemIcon = (kind: OpenItem['kind']) => kind === 'note' ? <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden /> : kind === 'call' ? <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden /> : <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7c3aed]" aria-hidden />;
  const tomorrowAt10 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); const z = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T10:00`; };
  const addTask = useMutation({ mutationFn: async ({ a, name, text, when, call }: { a: CommandAccount; name: string; text: string; when: string; call?: boolean }) => {
    if (!user?.id) throw new Error('no_user');
    const lead = leadOf(a.phone) ?? (a.phone ? { id: await ensureUserLead(a, name), full_name: name } : null);
    const { error } = await (supabase as any).from('scheduled_items').insert({
      user_id: user.id, workspace_owner_id: user.id, title: text.slice(0, 120), content: text,
      item_type: 'task', channel: 'internal', status: 'pending', scheduled_for: new Date(when).toISOString(),
      metadata: { lead_id: lead?.id ?? null, lead_name: lead?.full_name ?? name, target_user_id: a.id, action_type: call ? 'call' : 'follow_up', priority: 'medium', source: 'admin_user_task' },
    });
    if (error) throw error;
  }, onSuccess: () => { setAddFor(f => f && { ...f, text: '', when: tomorrowAt10() }); void qc.invalidateQueries({ queryKey: ['super-admin-user-tasks'] }); void qc.invalidateQueries({ queryKey: ['command-center'] }); toast.success('המטלה נוספה'); }, onError: () => toast.error('השמירה נכשלה. נסו שוב.') });
  /** Inline: a task (with its time) or a note on this user; both show on the closed card and on the tasks page. */
  const addCard = (a: CommandAccount, name: string) => {
    if (!addFor) return null;
    const busy = addTask.isPending || saveNote.isPending;
    const items = openItemsOf(a);
    const save = () => { const text = addFor.text.trim(); if (!text) return; if (addFor.kind === 'note') saveNote.mutate({ account: a, text, kind: 'note' }); else addTask.mutate({ a, name, text, when: addFor.when, call: addFor.kind === 'call' }); };
    const kinds = [['task', 'מטלה'], ['call', 'שיחה'], ['note', 'הערה']] as const;
    const on = { task: 'border-[#7c3aed] bg-[#7c3aed]/10 text-[#7c3aed]', call: 'border-sky-600 bg-sky-500/10 text-sky-700', note: 'border-amber-500 bg-amber-500/10 text-amber-700' };
    return <div className="mx-2.5 mb-2.5 space-y-2 rounded-xl border bg-background p-2.5 text-xs">
      {/* This user's open tasks, calls and notes, the same ones as on the tasks page; a tap opens it there. */}
      {items.length > 0 && <ul className="space-y-1">{items.map(item => <li key={`${item.kind}-${item.id}`}><button type="button" onClick={() => openItem(a, item)} className="flex w-full items-start gap-2 rounded-lg bg-muted/50 px-2 py-1.5 text-right hover:bg-muted">
        {itemIcon(item.kind)}<span className="min-w-0 flex-1 line-clamp-2 break-words">{item.text}</span><span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">{item.kind === 'note' ? ago(item.at) : statusWhen(item.at)}</span>
      </button></li>)}</ul>}
      <div role="radiogroup" aria-label="סוג" className="flex gap-1.5">
        {kinds.map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={addFor.kind === k} onClick={() => setAddFor({ ...addFor, kind: k })}
          className={`flex items-center gap-1 rounded-full border px-3 py-1 font-semibold ${addFor.kind === k ? on[k] : 'text-muted-foreground'}`}>
          {k === 'task' ? <Bell className="h-3.5 w-3.5" aria-hidden /> : k === 'call' ? <Phone className="h-3.5 w-3.5" aria-hidden /> : <StickyNote className="h-3.5 w-3.5" aria-hidden />}{label}</button>)}
      </div>
      <Textarea rows={2} value={addFor.text} placeholder={addFor.kind === 'note' ? `הערה על ${name}` : addFor.kind === 'call' ? `על מה לדבר עם ${name}?` : `מה לעשות עם ${name}?`} onChange={e => setAddFor({ ...addFor, text: e.target.value })} aria-label="תוכן" />
      {addFor.kind !== 'note' && <label className="flex items-center gap-2"><span className="text-muted-foreground">מתי</span><input type="datetime-local" dir="ltr" value={addFor.when} onChange={e => setAddFor({ ...addFor, when: e.target.value })} className="h-8 rounded-md border bg-background px-2 text-xs" /></label>}
      {addFor.text.trim() && <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" className="h-8 text-xs" disabled={busy} onClick={() => setAddFor({ ...addFor, text: '' })}>ביטול</Button>
        <Button size="sm" className="h-8 bg-success text-xs text-success-foreground hover:bg-success/90" disabled={busy || (addFor.kind !== 'note' && !addFor.when)} onClick={save}>{busy ? 'שומרת…' : addFor.kind === 'note' ? 'שמירת הערה (1)' : addFor.kind === 'call' ? 'הוספת שיחה (1)' : 'הוספת מטלה (1)'}</Button>
      </div>}
    </div>;
  };

  const actionBar = (a: CommandAccount, s: StatusKey, credits: number, compact: boolean) => {
    const name = a.full_name?.trim() || (a.phone ? formatPhoneDisplay(a.phone) : 'ללא שם');
    const phone = intlPhone(a.phone) || intlPhone(waPhones.data?.get(a.id));
    const iconBtn = `flex ${compact ? 'h-8 w-8' : 'h-9 w-9'} shrink-0 items-center justify-center rounded-full transition hover:scale-110 disabled:opacity-40`;
    // No grey circles: each icon in its own color; only an open module gets a light ring of its color.
    const neutral = '';
    return (
    <div className={compact ? "flex items-center gap-1" : "flex items-center gap-1.5 overflow-x-auto px-2.5 pb-2.5 pt-2"} role="toolbar" aria-label={`פעולות מהירות עבור ${name}`}>
            <button type="button" className={`${iconBtn} text-[#25D366] active:bg-[#25D366]/15`} title="השיחה בוואטסאפ ובצ׳אטים" aria-label={`השיחה עם ${name}`} onClick={() => openConversation(a)}><WhatsAppIcon className="h-4 w-4" /></button>
            <a className={`${iconBtn} bg-transparent text-blue-600 focus:bg-transparent active:bg-transparent ${phone ? '' : 'pointer-events-none opacity-40'}`} href={phone ? `tel:+${phone}` : undefined} title="התקשרות" aria-label={`התקשרות אל ${name}`}><Phone className="h-4 w-4" /></a>
            <button type="button" className={`${iconBtn} text-[#7c3aed] ${addFor?.account.id === a.id ? 'bg-[#7c3aed]/15' : ''}`} title="הוספת מטלה או הערה" aria-label={`מטלה או הערה על ${name}`} aria-expanded={addFor?.account.id === a.id} onClick={() => { setAddFor(f => f?.account.id === a.id ? null : { account: a, kind: 'task', text: '', when: tomorrowAt10() }); setActivityFor(null); }}><TaskBellIcon className="h-[18px] w-[18px]" plus={false} count={openItemsOf(a).filter(i => i.kind !== 'note').length} /></button>
            <button type="button" className={`${iconBtn} text-teal-700 active:bg-teal-700/15`} title="כניסה למרחב העבודה" aria-label={`כניסה למרחב העבודה של ${name}`} onClick={() => void enter(a.id)}><Ghost className="h-[18px] w-[18px]" /></button>
            <button type="button" className={`${iconBtn} text-red-600 ${activityFor === a.id ? 'bg-red-600/15' : ''}`} title="מעקב פעילות: הפעולות האחרונות של המשתמש" aria-label={`מעקב פעילות של ${name}`} aria-expanded={activityFor === a.id} onClick={() => { setActivityFor(f => f === a.id ? null : a.id); setAddFor(null); setOpenId(a.id); }}><Activity className="h-4 w-4" /></button>
            {/* Block: Rita and every send stop contacting this user (the purple button already adds notes). */}
            <CardNoteBlock userId={a.id} name={name} showNote={false} />
            {/* No edit here in the open card: full editing is in the user's personal CRM card. */}
            {compact && <button type="button" className={`${iconBtn} bg-muted text-foreground/80`} title="עריכת פרטים" aria-label={`עריכת ${name}`} onClick={() => onEdit(a)}><Pencil className="h-4 w-4" /></button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" className={`${iconBtn} ms-auto text-muted-foreground hover:bg-muted`} title="עוד" aria-label={`עוד פעולות עבור ${name}`}><MoreVertical className="h-4 w-4" /></button></DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="min-w-44 text-right">
                <DropdownMenuItem className="gap-2" onSelect={() => onToggleSuspend(a)}>{a.is_suspended ? <CircleCheck className="h-4 w-4" /> : <Ban className="h-4 w-4" />}{a.is_suspended ? 'הפעלת החשבון' : 'השהיית החשבון'}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" disabled={!canDelete(a.id)} onSelect={() => onDelete(a)}><Trash2 className="h-4 w-4" />מחיקת משתמש</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
    );
  };
  /** Every step the user has not done yet, in order. */
  const openStepsOf = (a: CommandAccount): NextStep[] => {
    const t = pulse.toolsOf(a.id);
    // A user who already works in the system (own listing, a message, contacts, a connected WhatsApp or any tool) is past the first sign in, even when no sign in was recorded.
    const working = actedOnOwn(a.id) || buyersOf(a.id) > 0 || !!t?.personal_wa || !!(t && (t.docs > 0 || t.campaigns > 0 || t.monitors > 0));
    if (!signedInOf(a) && !working) return ['login'];
    const steps: [NextStep, boolean][] = [['rita', pulse.messagesOf(a.id) === 0], ['listing', ownListings(a.id) === 0], ['whatsapp', !!t && !t.personal_wa], ['buyers', buyersOf(a.id) === 0], ['signing', !!t && t.docs === 0], ['campaign', !!t && t.campaigns === 0], ['monitor', !!t && t.monitors === 0]];
    const open = steps.filter(([, missing]) => missing).map(([k]) => k);
    return open.length ? open : ['automation'];
  };
  /** The next message waiting to go out: the next open step, skipping the one the last reminder already pushed. */
  const pushStepOf = (a: CommandAccount, lastNudgeText?: string | null): NextStep => {
    const open = openStepsOf(a);
    if (!lastNudgeText || open.length < 2) return open[0];
    const fresh = open.find(step => !lastNudgeText.includes(stepLine(step, a, false, nudgeOf(statusOf(a)), balanceOf(a.id) ?? 0).slice(0, 40)));
    return fresh ?? open[0];
  };
  const details = (a: CommandAccount) => {
    return <div className="border-t border-border/60 pb-3">
            {/* The user's own actions in the system, by date, inline (the chats stay in the chats screen). */}
            {activityFor === a.id && <div className="mx-3 mt-3 rounded-xl border bg-background p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"><Activity className="h-3.5 w-3.5 text-violet-600" aria-hidden />מעקב פעילות</div>
              <UserActivityFeed userId={a.id} gender={a.gender} />
            </div>}
            <div className="flex flex-wrap items-center gap-2 px-3 pt-3">{renderControls(a)}</div>
          </div>;
  };
  const listView = () => <Table>
    <TableHeader><TableRow>
      {selecting && <TableHead data-sortable={false}>בחירה</TableHead>}
      <TableHead>משתמש</TableHead><TableHead>מצב</TableHead><TableHead>פעולה אחרונה</TableHead><TableHead>מקור</TableHead><TableHead>משרד</TableHead>
      <TableHead>ארנק</TableHead><TableHead>נכסים</TableHead><TableHead>הודעות</TableHead><TableHead>טלפון</TableHead><TableHead>נרשם</TableHead><TableHead data-sortable={false}>פעולות</TableHead>
    </TableRow></TableHeader>
    <TableBody>{visible.slice(0, limit).map(({ a, s }) => {
      const st = STATUS[s];
      const female = a.gender === 'female';
      const name = a.full_name?.trim() || (a.phone ? formatPhoneDisplay(a.phone) : 'ללא שם');
      const last = pulse.lastActionOf(a.id);
      const credits = balanceOf(a.id) ?? 0;
      const open = openId === a.id;
      return <Fragment key={a.id}>
        <TableRow ref={el => { if (el) rowRefs.current.set(a.id, el); else rowRefs.current.delete(a.id); }} {...pressProps(a.id)} {...(open ? pullProps : {})} className={`select-none [-webkit-touch-callout:none] ${a.is_suspended ? 'opacity-60' : ''} ${open && pinned ? '[&>td]:sticky [&>td]:top-[var(--table-head-h,0px)] [&>td]:z-[15] [&>td]:bg-card [&>td]:shadow-[0_1px_0_hsl(var(--border))]' : ''}`}>
          {selecting && <TableCell>{<SelectBox label={`בחירת ${name}`} checked={selected.includes(a.id)} onChange={() => onToggleSelect(a.id)} />}</TableCell>}
          <TableCell className="min-w-40"><button type="button" aria-expanded={open} className="flex items-center gap-2 text-right font-semibold text-primary hover:underline" onClick={() => tapCard(a, open)}>
            <span className={`inline-flex shrink-0 rounded-full ring-2 ring-offset-1 ring-offset-card ${st.ring}`}><Face account={a} size="h-8 w-8" /></span>
            <span className="min-w-0"><span className={`block break-words ${/סופר/.test(roleLabel(a.id)) ? 'text-destructive' : ''}`} title={roleLabel(a.id) || undefined}>{name}</span></span>
          </button></TableCell>
          <TableCell><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${st.chip}`}>{a.is_suspended ? 'מושהה' : statusOf(a) === 'waiting' && !notInvited(a.id) ? 'נשלחה הזמנה' : st.label}</span></TableCell>
          <TableCell className="min-w-32 text-xs">{last ? stageText(a.id, last, female) : '—'}</TableCell>
          <TableCell className="min-w-28 text-xs">{originOf(a)}</TableCell>
          <TableCell className="min-w-24 text-xs">{officeOf(a.id) || '—'}</TableCell>
          <TableCell className="text-xs tabular-nums">{Math.round(credits)}</TableCell>
          <TableCell className="text-xs">{listingsCount(a.id)}</TableCell>
          <TableCell className="text-xs tabular-nums">{pulse.messagesOf(a.id)}</TableCell>
          <TableCell dir="ltr" className="whitespace-nowrap text-xs">{a.phone ? formatPhoneDisplay(a.phone) : '—'}</TableCell>
          <TableCell className="whitespace-nowrap text-xs">{new Date(a.created_at).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' })}</TableCell>
          <TableCell>{actionBar(a, s, credits, true)}</TableCell>
        </TableRow>
        {/* The open details stay within the visible width, not the table's: nothing is cut off at the side. */}
        {open && <TableRow><TableCell colSpan={selecting ? 12 : 11} className="p-0 whitespace-normal"><FixedTablePanel><SlideDown>{details(a)}</SlideDown></FixedTablePanel></TableCell></TableRow>}
      </Fragment>;
    })}{!visible.length && <TableRow><TableCell colSpan={selecting ? 12 : 11} className="text-center">{emptyText}</TableCell></TableRow>}
      {visible.length > limit && <TableRow ref={el => { moreRef.current = el; }}><TableCell colSpan={selecting ? 12 : 11} className="text-center text-xs text-muted-foreground">טוענת עוד…</TableCell></TableRow>}</TableBody>
  </Table>;
  const enter = async (id: string) => { try { await setActiveWorkspace(id); navigate('/clients/all?view=properties'); } catch { toast.error('לא ניתן לפתוח את מרחב העבודה. נסו שוב.'); } };

  const listings = (id: string) => Math.max(listingsOf(id), pulse.liveListingsOf(id));
  const importedListings = (id: string) => Math.min(importedListingsOf(id), listings(id));
  /** Listings the user added: self Yad2 import, manual, Rita… */
  const ownListings = (id: string) => listings(id) - importedListings(id);
  /** The latest action in one exact line: listings we imported from Yad2 are never shown as if the user added them. */
  const stageText = (id: string, last: LastAction, female: boolean) => {
    if (last.kind === 'listing' && ownListings(id) === 0 && importedListings(id) > 0) {
      const n = importedListings(id);
      return `${n === 1 ? 'נכס אחד יובא' : `${n} נכסים יובאו`} מיד 2 על ידינו · ${ago(last.at)}`;
    }
    return actionText(last, female);
  };
  /** Own listings in the normal color, ours (imported in advance) in sky blue after a plus. */
  const listingsCount = (id: string) => {
    const imp = importedListings(id);
    return <span className="inline-flex items-center gap-0.5 tabular-nums" title={imp ? `${ownListings(id)} נכסים שהמשתמש העלה, ${imp} שייבאנו מראש בייבוא המתווכים` : 'נכסים שהמשתמש העלה'}>
      {ownListings(id)}{imp > 0 && <span className="text-sky-600">+{imp}</span>}
    </span>;
  };
  const statusOf = (a: CommandAccount): StatusKey => {
    const since = signedInOf(a) ?? a.created_at;
    const raw = pulse.lastActionOf(a.id);
    return userStatusKey({ invitedNotSignedIn: isWaiting(a), wroteBack: pulse.messagesOf(a.id) > 0, since, actions: pulse.actionsSince(a.id, since), lastActionAt: raw?.at ?? null });
  };
  if (factsRef) factsRef.current = (id: string) => {
    const a = rawAccounts.find(x => x.id === id); if (!a) return { status: 'new', facts: '' };
    const last = pulse.lastActionOf(id);
    const days = Math.floor((Date.now() - Date.parse(a.created_at)) / 86400000);
    const credits = balanceOf(id);
    // An account we opened and imported that never signed in: the standard first invitation, or, once invited, a follow up written by Rita.
    if (statusOf(a) === 'waiting') {
      const gender = genderOf(a);
      if (notInvited(id)) return { status: 'waiting', facts: '', fixed: renderBrokerInvitation(coldInvitationBody(gender, /יזמ/.test(roleLabel(id)) ? ['developer'] : ['agent']), { brokerName: firstName(a.full_name), authLink: personalBrokerLink(id) }) };
      return { status: 'waiting', facts: [`לא נרשם בעצמו: פתחנו עבורו חשבון${importedListings(id) ? ` וייבאנו ${importedListings(id)} נכסים` : ''}`, 'קיבל הזמנה ראשונה ועוד לא נכנס ולא אימת קוד', roleLabel(id) || null, officeOf(id) ? `משרד ${officeOf(id)}` : null, gender === 'female' ? 'אישה' : gender === 'male' ? 'גבר' : null].filter(Boolean).join(', ') };
    }
    // Same rule as the card: the next open step, skipping the one the last reminder already pushed.
    const lastNudgeText = (notes.data?.[id] ?? []).find(n => n.kind === 'nudge')?.content ?? null;
    return { status: statusOf(a), line: stepLine(pushStepOf(a, lastNudgeText), a, false, nudgeOf(statusOf(a)), credits ?? 0), facts: [
      isImported(id) ? `החשבון נפתח מייבוא לפני ${days} ימים, לא נרשם בעצמו` : `נרשם לפני ${days} ימים`, roleLabel(id) || null, officeOf(id) ? `משרד ${officeOf(id)}` : null,
      `נכסים שהעלה בעצמו: ${ownListings(id)}`, importedListings(id) ? `נכסים שייבאנו עבורו: ${importedListings(id)}` : null,
      `קונים: ${buyersOf(id)}`, `הודעות לריטה: ${pulse.messagesOf(id)}`,
      last ? `פעולה אחרונה: ${stageText(a.id, last, a.gender === 'female')}` : 'עוד לא ביצע פעולה',
      typeof credits === 'number' && credits > 0 ? 'עומדים לרשותו קרדיטים מתנה לתחילת העבודה שעוד לא ניצל' : null, signedInOf(a) ? null : 'עוד לא נכנס למערכת',
    ].filter(Boolean).join(', ') };
  };
  const newestFirst = (xs: CommandAccount[]) => [...xs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const sorted = useMemo(() => newestFirst(live), [live]);
  const withStatus = newestFirst(live).map(a => ({ a, s: statusOf(a) }));
  const inTab = (key: TabKey, row: { a: CommandAccount; s: StatusKey }) => key === 'all' ? row.s !== 'waiting' : row.s === key;
  const waitingIds = withStatus.filter(r => r.s === 'waiting').map(r => r.a.id);
  // "כולם" is exactly the sum of new, active, dormant and stuck (waiting stays in its own tab).
  const waitingView = tab === 'waiting' && !searching && !archiveView;
  const [brokerMatchIds, setBrokerMatchIds] = useState<string[] | null>(null);
  const brokerMatch = useMemo(() => brokerMatchIds ? new Set(brokerMatchIds) : null, [brokerMatchIds]);
  const count = (key: TabKey) => withStatus.filter(r => inTab(key, r)).length;
  const visible = searching ? newestFirst(allAccounts).map(a => ({ a, s: statusOf(a) }))
    : archiveView ? newestFirst(archived).map(a => ({ a, s: statusOf(a) }))
    : withStatus.filter(r => inTab(tab, r) && (!waitingView || !brokerMatch || brokerMatch.has(r.a.id)));
  const visibleKey = visible.map(r => r.a.id).join(',');
  useEffect(() => { onVisibleIds(visibleKey ? visibleKey.split(',') : []); }, [visibleKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (archiveView && !archived.length && !blockedCount && !blockedList.isLoading) setArchiveView(false); }, [archiveView, archived.length, blockedCount, blockedList.isLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  // A link from the tasks page (?open=<user id>): that user's card opens in "all", loaded far enough to be in the list.
  const linkOpen = useRef<string | null>(typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('open') : null);
  useEffect(() => {
    const id = linkOpen.current; if (!id || !allAccounts.some(a => a.id === id)) return;
    linkOpen.current = null;
    setArchiveView(false); setTab('all');
    const i = withStatus.findIndex(r => r.a.id === id);
    if (i >= limit) setLimit(i + 10);
    setOpenId(id);
  }, [allAccounts.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every tab, the archive and the search read like a live feed: the latest action (or sign in, or signup) first, the oldest last.
  const liveAt = (a: CommandAccount) => Math.max(Date.parse(pulse.lastActionOf(a.id)?.at ?? '') || 0, Date.parse(signedInOf(a) ?? '') || 0, Date.parse(a.created_at) || 0);
  // The automatic 24 hour reminder that will go out on its own, per invited broker: the reminder button counts down to it.
  // WhatsApp ticks on "נשלחה הזמנה": the latest official invitation's state and its time, refreshed every 20 seconds.
  const inviteDelivery = useQuery({
    queryKey: ['admin-invite-delivery'], staleTime: 15_000, refetchInterval: 20_000, retry: false,
    queryFn: fetchInviteDelivery,
  });
  // Resend after a failed delivery: our join reminder from the official number right away, with the approved template
  // in Rita's name, or the team one in my name while Rita's waits for Meta. No editing, one confirmation on the card.
  const [resendFor, setResendFor] = useState<string | null>(null);
  const resend = useMutation({
    mutationFn: async (a: CommandAccount) => {
      const st = await supabase.functions.invoke('rita-engage', { body: { action: 'status' } });
      const d = (st.data ?? {}) as { template?: string; team?: string };
      const who = d.template === 'APPROVED' ? 'rita' : d.team === 'APPROVED' ? 'self' : null;
      if (!who) throw new Error('אין כרגע תבנית מאושרת לתזכורת. אפשר לשלוח מהוואטסאפ שלי דרך כפתור התזכורת');
      const line = joinReminderLine({ ...a, gender: genderOf(a) }, who === 'self').replace(/\s*\n+\s*/g, ' ').trim();
      const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'send', via: 'official', ...(who === 'self' ? { as_who: 'self', sender: adminFirst || 'צוות' } : { template: 'toraff_rita_checkin_v1' }), items: [{ user_id: a.id, text: line }] } });
      const r = (data as { results?: { whatsapp: string; error?: string }[] })?.results?.[0];
      if (error || !r?.whatsapp?.startsWith('sent')) throw new Error(r?.error && /[\u0590-\u05FF]/.test(r.error) ? r.error : 'השליחה החוזרת נכשלה');
      return { a, line, who };
    },
    onSuccess: ({ a, line, who }) => {
      setResendFor(null);
      toast.success('התזכורת נשלחה שוב מהוואטסאפ של ריטה');
      saveNote.mutate({ account: a, text: `${who === 'rita' ? 'הוואטסאפ של ריטה, בשם ריטה' : 'הוואטסאפ של ריטה'}:\n${line}`, kind: 'nudge' });
      void qc.invalidateQueries({ queryKey: ['admin-invite-delivery'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // No WhatsApp number that works and no other way to reach them: out of the waiting list, into the archive (it can be undone there).
  const [archiveFor, setArchiveFor] = useState<string | null>(null);
  const archiveOne = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.rpc as any)('super_admin_set_archived', { _user_ids: [id], _archived: true });
      if (error) throw new Error('ההעברה לארכיון נכשלה');
    },
    onSuccess: async () => { setArchiveFor(null); setOpenId(null); await qc.invalidateQueries({ queryKey: ['admin-profiles'] }); toast.success('המשתמש הועבר לארכיון'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const autoReminders = useQuery({ queryKey: ['admin-auto-reminder-due'], staleTime: 60_000, refetchInterval: 120_000, queryFn: async () => {
    // Rita's next automatic send per user: the no-reply reminder, plus any other queued reminder or follow up.
    const nowIso = new Date().toISOString();
    const [rpc, jobs, followups] = await Promise.all([
      (supabase.rpc as any)('admin_auto_reminder_due'),
      (supabase as any).from('broker_outreach_recovery_jobs').select('workspace_owner_id,due_at').eq('status', 'pending').is('response_received_at', null).gt('due_at', nowIso).limit(2000),
      (supabase as any).from('import_invitation_followups').select('user_id,due_at').in('status', ['scheduled', 'pending']).gt('due_at', nowIso).limit(2000),
    ]);
    const next = new Map<string, string>();
    const add = (id: string | null | undefined, at: string | null | undefined) => { if (!id || !at) return; const cur = next.get(id); if (!cur || at < cur) next.set(id, at); };
    for (const r of (rpc.data ?? []) as { user_id: string; due_at: string }[]) add(r.user_id, r.due_at);
    for (const r of (jobs.data ?? []) as { workspace_owner_id: string; due_at: string }[]) add(r.workspace_owner_id, r.due_at);
    for (const r of (followups.data ?? []) as { user_id: string; due_at: string }[]) add(r.user_id, r.due_at);
    return next;
  } });
  // Who answered "no" or asked for removal: no reminder button for them.
  // Who answered the invitation as a person (an automatic reply alone does not count): only they may get a reminder.
  // The law allows one request to someone who never answered, so the reminder button is blocked for them.
  const repliedUsers = useQuery({ queryKey: ['admin-replied-brokers'], staleTime: 60_000, refetchInterval: 120_000, queryFn: async () => {
    const { data, error } = await supabase.from('broker_outreach_events').select('broker_id').in('kind', ['positive_reply', 'initial_reply_accepted', 'login_link_requested', 'maybe_later_reply_sent', 'reply_handoff_failed', 'reply_fallback_sent', 'first_otp_login']).limit(10000);
    if (error) return null;
    return new Set((data ?? []).map(r => r.broker_id as string));
  } });
  const declinedUsers = useQuery({ queryKey: ['admin-declined-brokers'], staleTime: 60_000, refetchInterval: 120_000, queryFn: async () => {
    const { data, error } = await supabase.from('broker_outreach_events').select('broker_id').eq('kind', 'opt_out').is('detail->>lifted_at', null).limit(1000);
    if (error) return new Set<string>();
    return new Set((data ?? []).map(r => r.broker_id as string));
  } });
  const scheduledInvites = useQuery({ queryKey: ['rita-scheduled-invites'], staleTime: 60_000, refetchInterval: 120_000, queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'scheduled' } });
    if (error || data?.error) return new Map<string, string>();
    return new Map(((data?.items ?? []) as { user_id: string; send_at: string }[]).map(r => [r.user_id, r.send_at]));
  } });
  // Waiting tab: the ones we invited most recently come first (by the latest invitation or reminder),
  // then invitations queued to go out, and only then everyone still waiting for a first invitation.
  // Invitations sent (or about to be sent) from the stack count right away, before the onboarding record refreshes.
  const inviteQueue = useInviteQueue();
  const queuedAt = useMemo(() => { const m = new Map<string, number>(); for (const q of inviteQueue.data?.items ?? []) if (['queued', 'waiting_wa', 'sending', 'sent'].includes(q.status)) m.set(q.broker_id, Math.max(m.get(q.broker_id) ?? 0, Date.parse(q.updated_at || q.created_at) || 0)); return m; }, [inviteQueue.data]);
  const invitedAt = (a: CommandAccount) => Math.max(Date.parse(invitedAtOf?.(a.id) ?? '') || 0, Date.parse((notes.data?.[a.id] ?? []).find(n => n.kind === 'nudge')?.created_at ?? '') || 0, queuedAt.get(a.id) ?? 0);
  const waitingRank = (a: CommandAccount) => invitedAt(a) ? 0 : scheduledInvites.data?.get(a.id) ? 1 : 2;
  if (tab === 'waiting' && !searching && !archiveView) visible.sort((x, y) => waitingRank(x.a) - waitingRank(y.a) || invitedAt(y.a) - invitedAt(x.a) || liveAt(y.a) - liveAt(x.a));
  else visible.sort((x, y) => liveAt(y.a) - liveAt(x.a));
  useEffect(() => setLimit(30), [tab, archiveView, accounts.length, searching]);
  // Endless scroll: the next 30 load when the end of the list comes into view.
  const moreRef = useRef<HTMLElement | null>(null);
  const total = visible.length;
  // In the list the table scrolls in its own box: more rows load as its end comes near.
  useEffect(() => {
    if (view !== 'list' || total <= limit) return;
    const box = listRef.current?.querySelector('[data-table-scroll]') as HTMLElement | null;
    if (!box) return;
    const check = () => { if (box.scrollTop + box.clientHeight > box.scrollHeight - 800) setLimit(l => Math.min(total, l + 60)); };
    check();
    box.addEventListener('scroll', check, { passive: true });
    return () => box.removeEventListener('scroll', check);
  }, [limit, total, view]);
  useEffect(() => {
    if (view === 'list') return;
    const el = moreRef.current; if (!el || total <= limit) return;
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) setLimit(l => l + 30); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, total, view]);
  const fresh = sorted.filter(a => Date.parse(a.created_at) > since.current).length;
  // Each user's client card in the Super Admin's own CRM (by phone), so every card shows Rita's mode for that conversation.
  // Shown users without a photo: their WhatsApp profile photo is looked up once per visit (platform line, read only) and kept.
  const noPhoto = view === 'list' ? '' : visible.slice(0, limit).filter(({ a }) => !a.avatar_url && a.phone).map(({ a }) => a.id).join(',');
  useEffect(() => {
    if (!noPhoto) return;
    let alive = true;
    const tried = (() => { try { return new Set<string>(JSON.parse(sessionStorage.getItem('admin-users:photo-tried') || '[]')); } catch { return new Set<string>(); } })();
    const todo = noPhoto.split(',').filter(id => !tried.has(id)).slice(0, 12);
    if (!todo.length) return;
    todo.forEach(id => tried.add(id));
    try { sessionStorage.setItem('admin-users:photo-tried', JSON.stringify([...tried])); } catch { /* private mode */ }
    void (async () => {
      let found = 0;
      for (const id of todo) {
        if (!alive) break;
        const { data } = await supabase.functions.invoke('sync-owner-wa-avatar', { body: { owner_id: id } }).catch(() => ({ data: null }));
        if ((data as { updated?: boolean } | null)?.updated) found += 1;
      }
      if (found) void qc.invalidateQueries({ queryKey: ['admin-profiles'] });
    })();
    return () => { alive = false; };
  }, [noPhoto, qc]);
  const shownPhones = [...(view === 'list' ? [] : visible.slice(0, limit).map(({ a }) => a.phone)), nudge?.account.phone].map(p => String(p ?? '').replace(/\D/g, '')).filter(d => d.length >= 9);
  const phoneVariants = [...new Set(shownPhones.flatMap(d => { const local = d.startsWith('972') ? `0${d.slice(3)}` : d; const intl = local.startsWith('0') ? `972${local.slice(1)}` : d; return [local, intl, `+${intl}`]; }))];
  const userLeads = useQuery({
    queryKey: ['admin-user-leads', user?.id, phoneVariants.join(',')], enabled: !!user?.id && phoneVariants.length > 0, staleTime: 60_000,
    queryFn: async () => {
      // By phone digits on the server, so a number typed with dashes or a duplicate card still shows its real mode.
      const viaDigits = await supabase.rpc('admin_leads_by_digits' as never, { _digits: shownPhones } as never);
      const { data, error } = viaDigits.error ? await supabase.from('leads').select('id, full_name, phone_number, rita_mode, ai_autopilot, gender').eq('assigned_to', user!.id).in('phone_number', phoneVariants) : { data: viaDigits.data as unknown as { phone_number: string | null }[], error: null };
      if (error) throw error;
      const byDigits = new Map<string, { id: string; full_name: string | null; rita_mode: string | null; ai_autopilot: boolean | null; gender: string | null }>();
      for (const l of data ?? []) { const d = String(l.phone_number ?? '').replace(/\D/g, ''); byDigits.set(d.startsWith('0') ? `972${d.slice(1)}` : d, l as never); }
      return byDigits;
    },
  });
  // A user without a client card in my CRM gets one on the first Rita mode change from their card.
  // Manual gender for any card without one: the same save the brokers list uses for imported accounts, the profile otherwise.
  const [genderSaved, setGenderSaved] = useState<Record<string, 'male' | 'female'>>({});
  const saveGender = useMutation({
    mutationFn: async ({ a, g }: { a: CommandAccount; g: 'male' | 'female' }) => {
      const { error } = isImported(a.id)
        ? await supabase.rpc('save_pending_broker_gender', { _broker: a.id, _gender: g })
        : await supabase.from('profiles').update({ gender: g }).eq('id', a.id);
      if (error) throw new Error('שמירת המגדר נכשלה');
      return { id: a.id, g };
    },
    onSuccess: ({ id, g }) => { setGenderSaved(m => ({ ...m, [id]: g })); toast.success('המגדר נשמר'); for (const k of ['admin-profiles', 'broker-contact-queue', 'broker-gender-remaining']) void qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ensureUserLead = async (a: CommandAccount, name: string) => {
    if (!user?.id || !a.phone) throw new Error('no_phone');
    // The WhatsApp field holds only the number found in a Yad2 chat (or saved by hand), never a copy of the phone.
    const { data: wa } = await supabase.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', a.id).eq('workspace_owner_id', a.id).maybeSingle();
    const { data, error } = await supabase.from('leads').insert({ full_name: name, phone_number: a.phone, workspace_owner_id: user.id, assigned_to: user.id, status: 'new', lead_stage: 'new', ...(wa?.whatsapp_phone ? { preferences: { whatsapp_number: wa.whatsapp_phone } } : {}) } as never).select('id').single();
    if (error) throw error;
    await userLeads.refetch();
    return (data as { id: string }).id;
  };
  /** The whole conversation with this user (official and personal WhatsApp, Rita's chats) on the chats page; back returns here. */
  function openConversation(a: CommandAccount) {
    setOpenId(a.id);
    navigate(`/super-admin?section=rita-chats&user=${encodeURIComponent(a.id)}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  }
  /** The photo or the name: the user's personal lead card in my own CRM (my workspace, same last 9 phone digits).
   *  The card is kept open here and the hero back arrow returns to it at the same scroll. No lead: nothing happens, none is created. */
  async function openLeadCard(a: CommandAccount) {
    const tail = String(a.phone ?? '').replace(/\D/g, '').slice(-9);
    if (!user?.id || tail.length < 9) return;
    const [{ data }, { data: wa }] = await Promise.all([
      supabase.from('leads').select('id, phone_number, preferences').eq('workspace_owner_id', user.id).ilike('phone_number', `%${tail.slice(-4)}`).order('created_at', { ascending: true }).limit(50),
      supabase.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', a.id).eq('workspace_owner_id', a.id).maybeSingle(),
    ]);
    const lead = ((data ?? []) as { id: string; phone_number: string | null; preferences: Record<string, unknown> | null }[]).find(l => String(l.phone_number ?? '').replace(/\D/g, '').slice(-9) === tail);
    if (!lead) return;
    // Keep the card's WhatsApp field on the real number found in Yad2.
    if (wa?.whatsapp_phone && lead.preferences?.['whatsapp_number'] !== wa.whatsapp_phone) {
      await supabase.from('leads').update({ preferences: { ...(lead.preferences ?? {}), whatsapp_number: wa.whatsapp_phone } } as never).eq('id', lead.id);
    }
    setOpenId(a.id);
    navigate(`/lead-crm/${lead.id}`, { state: { returnTo: window.location.pathname + window.location.search, returnScroll: window.scrollY } });
  }
  const leadOf = (phone: string | null | undefined) => { const d = String(phone ?? '').replace(/\D/g, ''); return userLeads.data?.get(d.startsWith('0') ? `972${d.slice(1)}` : d) ?? null; };
  // The user's own profile decides the wording; with no gender saved there, the male form.
  const genderOf = (a: { phone: string | null; gender?: string | null }) => (a.gender === 'female' ? 'female' : 'male');
  // After a reminder: the user's replies in my CRM chat with them (personal WhatsApp and the official one both land there).
  const replyLeadIds = [...new Set(visible.slice(0, limit).map(({ a }) => leadOf(a.phone)?.id).filter((x): x is string => !!x))];
  // Rita invitations waiting for their hour: the card shows the scheduled time instead of offering the invitation again.
  const replies = useQuery({
    queryKey: ['admin-user-replies', replyLeadIds.join(',')], enabled: replyLeadIds.length > 0, staleTime: 30_000, refetchInterval: 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data, error } = await supabase.from('messages').select('lead_id, content, created_at').in('lead_id', replyLeadIds).eq('direction', 'inbound').gte('created_at', since).order('created_at', { ascending: false }).limit(300);
      if (error) throw error;
      const byLead = new Map<string, { content: string; created_at: string; count: number }>();
      for (const m of (data ?? []) as { lead_id: string; content: string | null; created_at: string }[]) {
        const cur = byLead.get(m.lead_id);
        if (cur) cur.count += 1; else byLead.set(m.lead_id, { content: String(m.content ?? ''), created_at: m.created_at, count: 1 });
      }
      return byLead;
    },
  });
  /** The latest reply after the reminder, if any. */
  const [, setSeenTick] = useState(0);
  useEffect(() => { const on = () => setSeenTick(t => t + 1); window.addEventListener('admin-reply-seen', on); return () => window.removeEventListener('admin-reply-seen', on); }, []);
  const replyAfter = (a: CommandAccount, at: string) => { const id = leadOf(a.phone)?.id; const r = id ? replies.data?.get(id) : undefined; return r && Date.parse(r.created_at) > Date.parse(at) ? r : null; };
  // A follow up task, offered after a reply or when a reminder went unanswered; created only after the green confirm.
  const [followFor, setFollowFor] = useState<string | null>(null);
  const followTask = useMutation({
    mutationFn: async ({ a, name, replied }: { a: CommandAccount; name: string; replied: string | null }) => {
      if (!user?.id) throw new Error('no_user');
      const lead = leadOf(a.phone) ?? (a.phone ? { id: await ensureUserLead(a, name), full_name: name } : null);
      const when = new Date(); when.setDate(when.getDate() + 1); when.setHours(10, 0, 0, 0);
      const f = a.gender === 'female';
      const title = replied ? `לחזור ל${name} על התשובה ${f ? 'שלה' : 'שלו'}` : `לבדוק עם ${name} אם ${f ? 'ראתה' : 'ראה'} את התזכורת`;
      const { error } = await (supabase as any).from('scheduled_items').insert({
        user_id: user.id, workspace_owner_id: user.id, title, content: replied ? `${title}: "${replied.slice(0, 300)}"` : title,
        item_type: 'task', channel: 'internal', status: 'pending', scheduled_for: when.toISOString(),
        metadata: { lead_id: lead?.id ?? null, lead_name: lead?.full_name ?? name, action_type: 'follow_up', priority: 'medium', source: 'admin_user_reminder' },
      });
      if (error) throw error;
    },
    onSuccess: () => { setFollowFor(null); toast.success('המטלה נוספה למחר ב 10:00'); },
    onError: () => toast.error('לא ניתן ליצור את המטלה. נסו שוב.'),
  });

  // Hold the cards until every status input has arrived once, so they do not jump between tabs while loading.
  if (!allReady) return <UsersLoading />;

  return <section aria-label="מרכז שליטה במשתמשים" dir="rtl" className="space-y-3">
    <div ref={tabsRef} className={`sticky z-30 bg-background pt-[9px] pb-0`} style={{ top: -(padTop + (barHidden ? 0 : barH)), ...(lift ? { marginTop: -lift } : {}) }}>
    {/* Always above the tabs: the view switch on the left, and the search opens slowly beside it. */}
    {/* Folds at once (it is already out of sight); opens slowly from the top on the extra pull. */}
    <div className={`grid ${barHidden ? 'grid-rows-[0fr]' : 'grid-rows-[1fr] transition-[grid-template-rows] duration-300 ease-out'}`} inert={barHidden || undefined}>
    <div className="min-h-0 overflow-hidden">
    <div ref={barRef} className={`flex items-center gap-1.5 pb-1.5 transition-[opacity,transform] duration-300 ease-out ${barHidden ? '-translate-y-full opacity-0' : 'translate-y-0 opacity-100'}`}>
      <SearchReveal open={searchOpen} id="admin-users-search" className="min-w-0 flex-1">{searchSlot}</SearchReveal>
    </div>
    </div>
    </div>
    <div role="tablist" aria-label="סינון משתמשים לפי מצב" className="grid grid-cols-6 gap-1">
      {TABS.map(t => <button key={t.key} type="button" role="tab" aria-selected={!archiveView && tab === t.key} onClick={() => { if (t.key !== tab || archiveView) onTabChange?.(); setTab(t.key); setArchiveView(false); setOpenId(null); }}
        className={`flex flex-col items-center rounded-xl border px-1 py-2 transition ${t.tile} ${!archiveView && tab === t.key ? 'ring-2 ring-current ring-offset-1 ring-offset-background' : 'opacity-80 hover:opacity-100'}`}>
        <span className="text-lg font-extrabold leading-none tabular-nums">{count(t.key)}</span>
        <span className="mt-1 text-[11px] font-semibold">{t.label}</span>
      </button>)}
    </div>
    {/* Frozen with the tabs: the waiting list scrolls under the scan line and its tools. */}
    <div className="pt-1.5"><PendingBrokerToolbar onMatch={setBrokerMatchIds} waitingIds={waitingIds} leading={<Button variant="ghost" size="icon" className="h-8 w-7 shrink-0 text-muted-foreground" aria-label={view === 'cards' ? 'תצוגת רשימה' : 'תצוגת כרטיסיות'} title={view === 'cards' ? 'תצוגת רשימה' : 'תצוגת כרטיסיות'} onClick={() => setView(view === 'cards' ? 'list' : 'cards')}>{view === 'cards' ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}</Button>} /></div>
    </div>
    {belowTabs}
    <SelectionSlot />
    <BulkModeProgress />
    {/* The archive is one icon in the scanner bar, between importing brokers and sorting. */}
    {(archived.length > 0 || blockedCount > 0) && archiveSlot && createPortal(<Button size="icon" variant="ghost" className={`h-8 w-7 ${archiveView ? 'text-primary' : 'text-muted-foreground'}`} aria-pressed={archiveView} aria-label={`ארכיון (${archived.length}) וחסומים (${blockedCount})`} title={`ארכיון (${archived.length}) וחסומים (${blockedCount})`} onClick={() => { onTabChange?.(); setArchiveView(v => !v); setOpenId(null); }}><Archive className="h-4 w-4" /></Button>, archiveSlot)}
    {archiveView && !searching && <div role="tablist" aria-label="ארכיון" className="flex gap-1.5">{([['archive', 'ארכיון', archived.length], ['blocked', 'חסומים', blockedCount]] as const).map(([k, label, n]) => <button key={k} type="button" role="tab" aria-selected={archiveTab === k} className={`rounded-full border px-3 py-1 text-sm tabular-nums ${archiveTab === k ? 'border-primary bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-muted'}`} onClick={() => setArchiveTab(k)}>{label} ({n})</button>)}</div>}
    {archiveView && !searching && archiveTab === 'blocked' ? <BlockedContactsList /> : <>
    {!visible.length && <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
    {view === 'list' ? <div ref={listRef} className="relative [&_.app-table-scroll]:max-h-[var(--users-table-max)] [&_.app-table-scroll]:overscroll-y-auto" style={{ ['--users-table-max' as string]: `${fit.max}px`, scrollMarginTop: `${fit.top}px` }}>
      {listView()}
      {canDrag && <button type="button" {...handleProps} aria-label={full ? 'הצגת הלשוניות והחיפוש' : 'הגדלת הטבלה למסך מלא'} title={full ? 'גרירה למטה להצגת הלשוניות' : 'גרירה למעלה להגדלת הטבלה'} aria-pressed={full}
        className="absolute left-1/2 top-0 z-30 flex h-5 w-14 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab items-center justify-center active:cursor-grabbing">
        <DragGrip />
      </button>}
      {full && <div aria-hidden style={{ height: '100dvh' }} className="pointer-events-none absolute inset-x-0 top-full" />}
    </div> : <ul className={`space-y-2 ${waitingView ? '-mt-1.5' : ''}`}>
      {visible.slice(0, limit).map(({ a, s }) => {
        const st = STATUS[s];
        const open = openId === a.id;
        const female = a.gender === 'female';
        const name = a.full_name?.trim() || (a.phone ? formatPhoneDisplay(a.phone) : 'ללא שם');
        const last = pulse.lastActionOf(a.id);
        const signedIn = signedInOf(a);
        // The same line already shows when, so the action is written without its own time.
        const stageShort = last ? stageText(a.id, last, female).replace(/ · [^·]*$/, '') : signedIn ? `עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה` : isImported(a.id) ? `נפתח מייבוא, עוד לא ${female ? 'נכנסה' : 'נכנס'}` : `עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה`;
        const stage = last ? stageText(a.id, last, female) : signedIn ? `${female ? 'נכנסה' : 'נכנס'} ${ago(signedIn)}, עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה` : isImported(a.id) ? `נפתח מייבוא, עוד לא ${female ? 'נכנסה' : 'נכנס'}` : `${female ? 'נרשמה' : 'נרשם'}, עוד לא ${female ? 'ביצעה' : 'ביצע'} פעולה`;
        const credits = balanceOf(a.id) ?? 0;
        const phone = intlPhone(a.phone);
        const myNotes = notes.data?.[a.id] ?? [];
        // The latest reminder event: a personal WhatsApp send only opens the chat, so it waits for my "נשלחה" before it counts.
        const lastEvent = myNotes.find(n => n.kind === 'nudge' || n.kind === 'nudge_open' || n.kind === 'nudge_void');
        const lastNudge = lastEvent?.kind === 'nudge' ? lastEvent : undefined;
        const openNudge = lastEvent?.kind === 'nudge_open' ? lastEvent : undefined;
        const isNew = Date.parse(a.created_at) > since.current;
        const chat = lastChat.data?.get(a.id);
        // The list keeps 300 characters; an open card reads the same message in full from the conversation.
        const fullChat = open && chat ? openConv.data?.find(r => /^[rd]:/.test(r.id) && Math.abs(Date.parse(r.at) - Date.parse(chat.created_at)) < 1000)?.content : undefined;
        const chatLine = chat ? `${chat.role === 'user' ? (a.full_name?.trim().split(/\s+/)[0] || name) : 'ריטה'}: ${shownText(fullChat ?? chat.content).replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim()}` : '';
        return <li key={a.id} ref={el => { if (el) cardRefs.current.set(a.id, el); else cardRefs.current.delete(a.id); }} {...pressProps(a.id)} className={`select-none rounded-2xl border border-s-4 bg-card shadow-sm ${open ? '' : 'overflow-hidden'} [-webkit-touch-callout:none] ${st.edge} ${a.is_suspended ? 'opacity-60' : ''} ${selecting && selected.includes(a.id) ? 'ring-2 ring-primary' : ''}`}>
          {/* An open card keeps its head (face, name, counters and the first two lines with the time) pinned under the tabs;
              everything below it scrolls. */}
          <div className={open ? 'sticky z-20 rounded-t-2xl bg-card pb-1.5' : undefined} style={open ? { top: Math.max(0, (tabsH || fit.top) - padTop - (barHidden ? 0 : barH)) } : undefined}>
          <div className="relative flex items-start gap-2 px-2.5 pt-2.5">
            {/* Rita's mode for this user's conversation (mine or Rita's face, or the robot), the leftmost item of the counters row. */}
            {/* Always shown: the workspace mode until this user has a client card of their own; the first change creates it. */}
            <span className="absolute left-1 top-[11px] z-10"><LeadRitaModeBadge key={leadOf(a.phone)?.id ?? `u-${a.id}`} leadId={leadOf(a.phone)?.id} leadName={leadOf(a.phone)?.full_name ?? name} leadMode={leadOf(a.phone)?.rita_mode} leadAutopilot={leadOf(a.phone)?.ai_autopilot} ensureLead={() => ensureUserLead(a, name)} iconSize={30} className="h-10 w-10 [&_[data-rita-mode-dot]]:!h-[17px] [&_[data-rita-mode-dot]]:!w-[17px]" /></span>
            {selecting && <SelectBox label={`בחירת ${name}`} checked={selected.includes(a.id)} onChange={() => onToggleSelect(a.id)} />}
            <button type="button" aria-expanded={open} aria-label={`${open ? 'סגירת' : 'פתיחת'} הכרטיס של ${name}`} className="flex min-w-0 flex-1 items-start gap-2 text-right" onClick={() => tapCard(a, open)}>
              <span className="flex shrink-0 flex-col items-center justify-between gap-[6px] self-stretch"><span className="block shrink-0 rounded-full"><Face account={a} /></span>
              <ChevronDown aria-hidden className={`pointer-events-none mb-1 block h-4 w-4 text-muted-foreground transition-transform duration-200 ${open ? 'rotate-180' : ''}`} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  {isNew && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="חדש" />}
                  {/* The shield opens the account panel: license, user type and access. Without a license it shows on the open card only. */}
                  {(licenseOf?.(a.id) || open) && renderLicensePanel && <LicenseShield state={licenseOf?.(a.id) ?? null} onOpen={() => setLicenseOpenId(id => id === a.id ? null : a.id)} />}
                  {/* No role label and no status pill: the name gets the room, and its color is the status. */}
                  <span className={`min-w-0 cursor-pointer truncate text-sm font-bold ${st.name}`} title={st.label} aria-label={`${name}, ${st.label}`}>{name}</span>
                  {!genderSaved[a.id] && !a.gender && <span role="radiogroup" aria-label="מגדר" className="flex shrink-0" onPointerDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}>{([['male', 'גבר', '\u2642\uFE0E'], ['female', 'אישה', '\u2640\uFE0E']] as const).map(([g, label, icon]) => <span key={g} role="radio" aria-checked={false} tabIndex={0} aria-label={label} title={label} className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-base hover:bg-accent ${g === 'male' ? 'text-gender-male' : 'text-gender-female'} ${saveGender.isPending ? 'pointer-events-none opacity-50' : ''}`} onClick={e => { e.stopPropagation(); saveGender.mutate({ a, g }); }} onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); saveGender.mutate({ a, g }); } }}>{icon}</span>)}</span>}
                  <span className={`ms-auto flex shrink-0 items-center gap-2.5 text-xs tabular-nums text-muted-foreground me-14`}>
                    <span className="flex items-center gap-0.5" title="קרדיטים בארנק" aria-label={`${Math.round(credits)} קרדיטים בארנק`}>{Math.round(credits)}<CreditCoins className="h-3 w-3" aria-hidden /></span>
                    <span className="flex items-center gap-0.5" aria-label={`${ownListings(a.id)} נכסים שהמשתמש העלה, ${importedListings(a.id)} שייבאנו`}>{listingsCount(a.id)}<Home className="h-3 w-3" aria-hidden /></span>
                    {/* Buyers and renters in their own counter; sellers and landlords are covered by the listings (house). */}
                    {buyersOf(a.id) > 0 && <span className="flex items-center gap-0.5" title="קונים ושוכרים" aria-label={`${buyersOf(a.id)} קונים ושוכרים`}>{buyersOf(a.id)}<UserIcon className="h-3 w-3" aria-hidden /></span>}
                    <span className="flex items-center gap-0.5" title="הודעות בשיחה, שנשלחו והתקבלו" aria-label={`${chatTotalOf(a.id)} הודעות בשיחה`}>{chatTotalOf(a.id)}<MessageCircle className="h-3 w-3" aria-hidden /></span>
                  </span>
                </span>
                {/* One line: the status, what happened in the account, and when (the time is shown once). */}
                {(() => { const queued = s === 'waiting' ? scheduledInvites.data?.get(a.id) : undefined; const invited = s === 'waiting' && (lastNudge || !notInvited(a.id)); const delivery = invited && !queued ? inviteDelivery.data?.get(a.id) : undefined;
                  const when = queued ?? (invited ? [invitedAtOf?.(a.id), lastNudge?.created_at].filter(Boolean).sort().pop() : undefined) ?? (s === 'waiting' ? undefined : new Date(liveAt(a)).toISOString());
                  // The card's time is always the latest thing that happened: Rita's last message, the invitation's delivery, or a reminder I just sent.
                  const shownAt = [chat?.created_at, delivery?.at, when, lastNudge?.created_at].filter((x): x is string => !!x).reduce<string | undefined>((m, x) => !m || Date.parse(x) > Date.parse(m) ? x : m, undefined);
                  const nudgeLatest = !!lastNudge && (!chat || Date.parse(lastNudge.created_at) > Date.parse(chat.created_at));
                  return <>
                {/* A long status goes on to a second full line under the name, and only then ends with dots (the rest is in the open card). */}
                <span className="mt-1 block">
                <span className={`break-words text-right text-xs leading-6 text-foreground/80 ${open ? 'block' : 'line-clamp-3'}`} title={chatLine || stage}>
                {shownAt && <span className="float-left ms-2 mt-2.5 inline-flex items-center gap-1 whitespace-nowrap text-[11px] leading-6 tabular-nums text-muted-foreground">
                  {/* Whenever our message is the last one, WhatsApp's ticks before the time: one V sent, two delivered, two blue read. */}
                  {(() => { const ours = nudgeLatest || (chat ? chat.role !== 'user' : !!delivery); const ref = nudgeLatest ? lastNudge!.created_at : chat?.created_at; const d = inviteDelivery.data?.get(a.id); const fresh = d && (!ref || Date.parse(d.at) >= Date.parse(ref) - 60_000) ? d.status : null; const tick = !ours ? null : (fresh ?? (chat || nudgeLatest ? 'sent' : null)); return tick ? <span className="inline-flex [&_svg]:h-3.5 [&_svg]:w-3.5"><Ticks status={tick} /></span> : null; })()}
                  {statusWhen(shownAt)}
                </span>}
                  {/* The status itself is the name's color; only a paused account or an invitation keeps a small pill. */}
                  {suppressions.data?.has(a.id) && !a.is_suspended ? <span className="me-1.5 inline-block rounded-full bg-destructive/10 px-2 py-0.5 align-middle text-[11px] font-bold leading-4 text-destructive">הוסר מהתפוצה</span>
                    : (a.is_suspended || queued || invited) && <span className={`me-1.5 inline-block rounded-full px-2 py-0.5 align-middle text-[11px] font-bold leading-4 ${invited && !a.is_suspended ? 'bg-success/15 text-success' : st.chip}`}>{a.is_suspended ? 'מושהה' : queued ? 'הזמנה מתוזמנת' : 'נשלחה הזמנה'}</span>}
                  {/* The last line of the chat with Rita, whoever wrote it, in place of the action summary. */}
                  {(chatLine || stageShort) && <span className={`me-1.5 ${chatLine && chat?.role === 'user' ? 'text-blue-600 dark:text-blue-400' : ''}`}>{chatLine || stageShort}</span>}
                </span>
                </span>
                </>; })()}
              </span>
            </button>
          </div>
          </div>
          {/* The open card: the message continues in place above; right under it, the quick actions. */}
          {open && actionBar(a, s, credits, false)}
          {/* A license request waiting for my approval is the first thing to handle, also on a closed card. */}
          {licenseOf?.(a.id) === 'pending' && licenseOpenId !== a.id && <div className="mx-2.5 mt-2 flex items-center gap-2 rounded-lg bg-amber-500/15 px-2 py-1.5 text-xs">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
            <span className="min-w-0 flex-1 font-semibold">{female ? 'ממתינה' : 'ממתין'} לאישור רישיון תיווך</span>
            <Button size="sm" className="h-7 shrink-0 bg-amber-500 px-2.5 text-xs text-white hover:bg-amber-500/90" onClick={() => setLicenseOpenId(a.id)}>לטיפול</Button>
          </div>}
          {licenseOpenId === a.id && renderLicensePanel && <div className="mx-2.5 mt-2">{renderLicensePanel(a, () => setLicenseOpenId(null))}</div>}
          {openNudge && !a.is_suspended && <div className="mx-2.5 mt-2 flex items-center gap-2 rounded-lg bg-amber-500/15 px-2 py-1.5 text-xs">
            <span className="min-w-0 flex-1 font-semibold">התזכורת נפתחה בוואטסאפ שלי {ago(openNudge.created_at)}. נשלחה?</span>
            <Button size="sm" variant="outline" className="h-7 shrink-0 px-2.5 text-xs" disabled={saveNote.isPending} onClick={() => saveNote.mutate({ account: a, text: openNudge.content, kind: 'nudge_void' })}>לא</Button>
            <Button size="sm" className="h-7 shrink-0 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" disabled={saveNote.isPending} onClick={() => saveNote.mutate({ account: a, text: openNudge.content, kind: 'nudge' })}>נשלחה</Button>
          </div>}
          {/* The next open task (or my latest note) on this user, also on a closed card; a tap opens it on the tasks page. */}
          {(() => { const item = pinnedOf(a); if (!item) return null;
            return <button type="button" onClick={() => openItem(a, item)} className="mx-2.5 mt-2 flex w-[calc(100%-1.25rem)] items-start gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-right text-xs hover:bg-muted">
              {itemIcon(item.kind)}
              <span className={`min-w-0 flex-1 whitespace-pre-line break-words ${open ? '' : 'line-clamp-2'}`}>{item.text}</span>
              <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">{item.kind === 'note' ? ago(item.at) : statusWhen(item.at)}</span>
            </button>; })()}
          {/* An invitation that did not arrive: why, whether it will be tried again on its own, and a manual resend. */}
          {(() => { const d = open && !a.is_suspended ? inviteDelivery.data?.get(a.id) : undefined; if (d?.status !== 'failed') return null; const autoAt = autoReminders.data?.get(a.id);
            return <div className="mx-2.5 mt-2 space-y-1.5 rounded-lg bg-destructive/10 px-2 py-1.5 text-xs">
              <p className="font-semibold text-destructive">ההודעה האחרונה לא נמסרה ({statusWhen(d.at)})</p>
              <p>{messageFailureReason({ status_errors: d.error })}</p>
              <p className="text-muted-foreground">{autoAt ? `ניסיון נוסף יישלח אוטומטית ${new Date(autoAt).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}. אפשר גם לשלוח עכשיו.` : 'אין ניסיון חוזר אוטומטי. אפשר לשלוח שוב ידנית.'}</p>
              {archiveFor === a.id && <div className="flex items-center justify-end gap-2"><span className="min-w-0 flex-1">להעביר לארכיון? אפשר להחזיר משם בכל רגע.</span><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={archiveOne.isPending} onClick={() => setArchiveFor(null)}>ביטול</Button><Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" disabled={archiveOne.isPending} onClick={() => archiveOne.mutate(a.id)}>העברה לארכיון (1)</Button></div>}
              {phone && (resendFor === a.id
                ? <div className="flex items-center justify-end gap-2"><span className="min-w-0 flex-1">תזכורת הצטרפות מהוואטסאפ של ריטה</span><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={resend.isPending} onClick={() => setResendFor(null)}>ביטול</Button><Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" disabled={resend.isPending} onClick={() => resend.mutate(a)}>{resend.isPending ? 'שולחת…' : 'שליחה עכשיו (1)'}</Button></div>
                : <div className="flex justify-end gap-2">
                    {/* The number may be wrong: Rita's scanner line asks Yad2 again and, if it differs, saves the new one. */}
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" disabled={archiveOne.isPending} onClick={() => setArchiveFor(a.id)}><Archive className="h-3.5 w-3.5" aria-hidden />לארכיון</Button>
                    <Yad2RecheckButton brokerId={a.id} />
                    <Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => setResendFor(a.id)}>שליחה חוזרת</Button>
                  </div>)}
            </div>; })()}
          {/* The next step: its name, exactly the message that would go out, and one button. One step decides all three. */}
          {!a.is_suspended && suppressions.data?.get(a.id) && <RemovalNotice userId={a.id} female={genderOf(a) === 'female'} row={suppressions.data.get(a.id)!} />}
          {!openNudge && !a.is_suspended && !suppressions.data?.has(a.id) && (() => {
            const queuedAt = scheduledInvites.data?.get(a.id);
            const waitingUser = s === 'waiting';
            const firstInvite = waitingUser && notInvited(a.id) && !lastNudge;
            const step = pushStepOf(a, lastNudge?.content);
            const sentInvite = waitingUser && lastNudge && /^הזמנה/.test(lastNudge.content) ? lastNudge : undefined;
            const preview = firstInvite ? `היי ${firstName(a.full_name)}, כאן ריטה מTORAFF, מערכת עבודה למתווכים. ההצטרפות חינם, והנכסים שהכנו עבורך מחכים לבדיקה`.replace('היי ,', 'היי,')
              : waitingUser ? joinReminderText({ ...a, gender: genderOf(a) }, 'self', 'personal', adminFirst)
              : stepLine(step, a, false, nudgeOf(s), credits);
            // Closed card: only the step and its button; the message that would go out shows once the card is open.
            return <div className="mx-2.5 mt-2 space-y-1 rounded-lg bg-primary/5 px-2 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">{firstInvite && !queuedAt ? <b>עדיין לא נשלחה הזמנה</b> : <><span className="text-muted-foreground">הצעד הבא: </span><b>{NEXT_STEP_LABEL[step]}</b></>}</span>
                {phone && <WaWindowTimer lastInbound={waWindow.data?.get(a.id) ?? null} />}
                {phone && !queuedAt && declinedUsers.data?.has(a.id) && <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{a.gender === 'female' ? 'ענתה שלא מעוניינת' : 'ענה שלא מעוניין'}</span>}
                {phone && !queuedAt && !declinedUsers.data?.has(a.id) && waitingUser && !firstInvite && !repliedUsers.data?.has(a.id) && <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">{a.gender === 'female' ? 'לא ענתה להזמנה' : 'לא ענה להזמנה'}</span>}
                {phone && !queuedAt && !declinedUsers.data?.has(a.id) && (!waitingUser || firstInvite || !!repliedUsers.data?.has(a.id)) && <Button size="sm" className="h-auto min-h-7 shrink-0 flex-col gap-0 bg-success px-2.5 py-0.5 text-xs leading-tight text-success-foreground hover:bg-success/90" onClick={() => setNudge({ account: a, status: nudgeOf(s), credits, step })}>{waitingUser ? (firstInvite ? 'הזמנה' : 'תזכורת') : 'לצעד הבא'}{autoReminders.data?.get(a.id) && <AutoCountdown at={autoReminders.data.get(a.id)!} />}</Button>}
              </div>
              {queuedAt ? <p className="font-semibold">ההזמנה של ריטה מתוזמנת ל{new Date(queuedAt).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}</p>
                : open && <p className="text-foreground/80">{sentInvite && <span className="font-semibold text-success">ההזמנה נשלחה {ago(sentInvite.created_at)}. הבאה בתור: </span>}"{preview}"</p>}
            </div>;
          })()}
          {/* Quick actions show only on an open card. */}
          {!open && <div className="h-2.5" aria-hidden />}
          {open && addFor?.account.id === a.id && addCard(a, name)}
          {open && <SlideDown><p className="px-3 pt-2 text-xs text-muted-foreground">מאיפה {female ? 'הגיעה' : 'הגיע'}: <span className="font-medium text-foreground">{originOf(a)}</span></p>{details(a)}</SlideDown>}
        </li>;
      })}
    </ul>}
    {view !== 'list' && visible.length > limit && <div ref={el => { moreRef.current = el; }} role="status" className="py-3 text-center text-xs text-muted-foreground">טוענת עוד…</div>}
    </>}


    <UserNudgeDialog target={nudge ? { ...nudge, account: { ...nudge.account, gender: genderOf(nudge.account) }, ...(isImported(nudge.account.id) && !signedInOf(nudge.account as CommandAccount) ? (notInvited(nudge.account.id) && !(notes.data?.[nudge.account.id] ?? []).some(n => n.kind === 'nudge') ? { firstInvite: { roles: /יזמ/.test(roleLabel(nudge.account.id)) ? ['developer'] : ['agent'] } } : { reminder: true }) : {}) } : null} adminFirst={adminFirst} lead={nudge ? leadOf((nudge.account as CommandAccount).phone) as { id: string; rita_mode: string | null; ai_autopilot: boolean | null } | undefined : null} ensureLead={nudge ? () => ensureUserLead(nudge.account as CommandAccount, (nudge.account.full_name ?? '').trim() || 'משתמש') : undefined} onClose={() => setNudge(null)} onSent={(account, text, via, opened) => saveNote.mutate({ account: account as CommandAccount, text: `${via}:\n${text}`, kind: opened ? 'nudge_open' : 'nudge' })} />
  </section>;
}

/** Counts down to a message that goes out on its own: minutes and hours, and days only when there are any. */
function AutoCountdown({ at }: { at: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const left = Math.max(0, new Date(at).getTime() - now);
  if (!left) return null;
  const secs = Math.floor(left / 1000), mins = Math.floor(secs / 60), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60, sec = secs % 60;
  const clock = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  const text = d > 0 ? `${d === 1 ? 'יום' : `${d} ימים`} ו ${clock}` : clock;
  return <span className="text-[10px] font-normal tabular-nums opacity-90" title="התזכורת תישלח אוטומטית בעוד" aria-label={`נשלחת אוטומטית בעוד ${text}`}>אוטומטית בעוד {text}</span>;
}

/**
 * One broker's number asked again on Yad2, ahead of the whole scanner queue. The button itself says where it stands:
 * waiting in line, checking now, and then what Yad2 answered. The rest of the queue carries on after it.
 */
function Yad2RecheckButton({ brokerId }: { brokerId: string }) {
  const qc = useQueryClient();
  const key = ['broker-wa-recheck-one', brokerId];
  const state = useQuery({
    queryKey: key, staleTime: 3_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_broker_wa_recheck_one', { _broker: brokerId });
      if (error) return null;
      return ((data ?? []) as { job_status: string; result: string | null; found_phone: string | null; fixed_at: string | null; created_at: string; ahead: number }[])[0] ?? null;
    },
    refetchInterval: q => { const st = (q.state.data as { job_status?: string } | null | undefined)?.job_status; return st && ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(st) ? 4_000 : false; },
  });
  const start = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase.rpc as any)('start_broker_wa_recheck_one', { _broker: brokerId });
      if (error) throw new Error('הבדיקה ביד2 לא התחילה');
      const r = data as { ok?: boolean; error?: string };
      if (!r?.ok) throw new Error(r?.error === 'scanner_not_active' ? 'קו הסריקה לא פעיל כרגע' : r?.error === 'no_yad2_listing' ? 'אין למשתמש מודעה ביד2 לבדיקה' : 'הבדיקה ביד2 לא התחילה');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e: Error) => toast.error(e.message),
  });
  const r = state.data;
  const live = r && ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(r.job_status);
  const label = start.isPending ? 'מתחילה בדיקה…'
    : live ? (['sending', 'awaiting_reply'].includes(r!.job_status) ? 'בבדיקה ביד2 עכשיו…' : r!.ahead > 0 ? `בתור ביד2 (${r!.ahead} לפני)` : 'הבא בתור ביד2…')
    : r?.result === 'mismatch' ? (r.fixed_at ? `נמצא מספר חדש: ${formatPhoneDisplay(r.found_phone ?? '')}` : 'נמצא מספר אחר ביד2')
    : r?.result === 'match' ? 'ביד2 אותו מספר. בדיקה נוספת'
    : r?.result === 'no_phone' ? 'ביד2 אין מספר. בדיקה נוספת'
    : 'בדיקה חוזרת ביד2';
  return <Button size="sm" variant="outline" className={`h-7 gap-1 px-2.5 text-xs ${live ? 'border-success/60 text-success' : ''}`} disabled={start.isPending || !!live}
    onClick={() => start.mutate()} aria-live="polite">
    {live || start.isPending ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <ScanSearch className="h-3.5 w-3.5" aria-hidden />}{label}
  </Button>;
}

let usersShownOnce = false;
function useUsersShownOnce(ready: boolean) {
  if (ready) usersShownOnce = true;
  return ready || usersShownOnce;
}

/** In the middle of the screen: the TORAFF loading animation, and under it one short line. */
export function UsersLoading() {
  return <div role="status" dir="rtl" className="flex min-h-[55vh] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
    <ToraffLoader fullPage aria-label="טוענת משתמשים" />
    <span>טוענת משתמשים</span>
  </div>;
}

/** Open window: only a countdown to its close. Closed: a grey lock, so a free text message is known to need a template. */
function WaWindowTimer({ lastInbound }: { lastInbound: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const left = lastInbound ? new Date(lastInbound).getTime() + 24 * 3600_000 - now : 0;
  if (left <= 0) return <span className="shrink-0 text-muted-foreground" title="חלון השיחה בוואטסאפ הרשמי סגור" aria-label="חלון השיחה בוואטסאפ הרשמי סגור"><Lock className="h-4 w-4" /></span>;
  const h = Math.floor(left / 3600_000); const m = Math.floor((left % 3600_000) / 60_000); const sec = Math.floor((left % 60_000) / 1000);
  return <span className="shrink-0 tabular-nums text-xs font-bold text-success" dir="ltr" title="זמן עד לסגירת חלון השיחה בוואטסאפ הרשמי" aria-label={`חלון השיחה נסגר בעוד ${h} שעות ו ${m} דקות`}>{h}:{String(m).padStart(2, '0')}:{String(sec).padStart(2, '0')}</span>;
}
