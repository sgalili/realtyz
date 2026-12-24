import { useLocation, useNavigate } from '@/lib/router-compat';
import { HandSignature } from '@/components/icons/HandSignature';
import { useReducedMotion } from 'framer-motion';
import { BrandIcon } from '@/components/BrandIcon';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { buildClientChatNavigation } from '@/lib/clientChatNavigation';
import { CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK, importedTaskTitle, importedTaskStatus, importedTaskDueAt, importedTaskAction, importedActivityNextAction } from '@/lib/crmImport';
import { timelineDate as asDate, timelineEvents, recentTimelineEvents, timelineMessageTarget, timelineInboxUrl, isOpenTimelineTask, shouldRotateTimeline, TIMELINE_ROTATION_MS, timelineChannelHebrew, timelineStatusHebrew, timelineHebrew, uniqueTimelineText, timelineTextOutsideLabel, timelineSourceUrl, nextTimelineSlide, TIMELINE_AUTOPLAY_MS, timelineStatusInLabel, type TimelineEvent } from '@/lib/smartTimeline';
import { resolveLeadGender } from '@/lib/hebrewGender';
import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { normalizeTimelinePanelHeight, shouldCollapseTimelinePanel, TIMELINE_PANEL_DEFAULT_HEIGHT, timelinePanelHeightFromDrag, timelinePanelStorageKey } from '@/lib/timelinePanelSize';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BellRing, Footprints, MessagesSquare, Check as CheckIcon, ChevronLeft as ArrowLeftIcon, ChevronRight as ArrowRightIcon, X as XIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from '@/components/ui/carousel';
import {
  Clock, Phone, MessageSquare, Home, StickyNote, Handshake, CalendarDays, Loader2,
  ChevronDown, ChevronsUpDown, Mail, ListFilter, CheckCircle2, Settings2, MessageSquareText, Pause, Play, Link2,
} from 'lucide-react';
import { format } from 'date-fns';
import { NOTE_CATEGORY_LABEL } from '@/lib/noteActions';

/** Within 48 hours in words (היום, אתמול, מחר) with the time; anything else by date. */
function tickerWhen(at: Date | string | null | undefined) {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((dayStart(d) - dayStart(new Date())) / 86400000);
  const time = format(d, 'HH:mm');
  const word = diff === 0 ? 'היום' : diff === -1 ? 'אתמול' : diff === 1 ? 'מחר' : null;
  return word ? `${word}, ${time}` : `${format(d, 'dd.MM.yyyy')}, ${time}`;
}
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';

const KIND_STYLE: Record<string, { icon: ComponentType<{ className?: string }>; cls: string }> = {
  call: { icon: Phone, cls: 'bg-deal-blue/10 text-deal-blue' },
  message: { icon: MessageSquare, cls: 'bg-success/10 text-success' },
  showing: { icon: Home, cls: 'bg-warning/10 text-warning' },
  meeting: { icon: CalendarDays, cls: 'bg-social-messenger/10 text-social-messenger' },
  offer: { icon: Handshake, cls: 'bg-destructive/10 text-destructive' },
  note: { icon: StickyNote, cls: 'bg-muted text-muted-foreground' },
  task: { icon: TaskBellIcon, cls: 'bg-lead-task/10 text-lead-task' },
  signature: { icon: HandSignature, cls: 'bg-signature/10 text-signature' },
  system: { icon: Settings2, cls: 'bg-muted text-muted-foreground' },
};

const CHANNEL_STYLE: Record<string, string> = {
  whatsapp: 'bg-social-whatsapp/10 text-social-whatsapp',
  facebook: 'bg-social-facebook/10 text-social-facebook',
  messenger: 'bg-social-messenger/10 text-social-messenger',
  instagram: 'bg-social-instagram/10 text-social-instagram',
  email: 'bg-social-email/10 text-social-email',
  telegram: 'bg-social-telegram/10 text-social-telegram',
  sms: 'bg-social-sms/10 text-social-sms',
};
const TIMELINE_FILTER_CHANNELS = ['whatsapp', 'facebook', 'messenger', 'instagram', 'telegram', 'email', 'sms'];
const KIND_LABEL: Record<string, string> = { ...NOTE_CATEGORY_LABEL, task: 'משימות', system: 'מערכת', signature: 'חתימה' };
/** A task shows its own type (tour, task, call, note), the same icons and colours as the new task form, without a plus. */
const TASK_TYPE_ICON: Record<string, { icon: ComponentType<{ className?: string }>; cls: string }> = {
  meeting: { icon: Footprints, cls: 'bg-sale/10 text-sale' },
  follow_up: { icon: BellRing, cls: 'bg-lead-task/10 text-lead-task' },
  call_summary: { icon: MessagesSquare, cls: 'bg-lead-phone/10 text-lead-phone' },
  note: { icon: StickyNote, cls: 'bg-[#0b3982]/10 text-[#0b3982]' },
};

function EventIcon({ event, bare = false, small = false }: { event: TimelineEvent; bare?: boolean; small?: boolean }) {
  const taskIcon = event.kind === 'task' ? TASK_TYPE_ICON[event.taskType ?? ''] ?? TASK_TYPE_ICON.follow_up : null;
  if (taskIcon) {
    const TaskIcon = taskIcon.icon;
    const color = taskIcon.cls.split(' ').filter(name => name.startsWith('text-')).join(' ');
    if (small) return <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center self-center ${color}`}><TaskIcon className="h-4 w-4" /></span>;
    return <span aria-hidden="true" className={bare ? `flex h-6 w-6 shrink-0 items-center justify-center ${color}` : `flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${taskIcon.cls}`}><TaskIcon className="h-5 w-5" /></span>;
  }
  const Icon = KIND_STYLE[event.kind]?.icon ?? Clock;
  const branded = event.channel && ['whatsapp', 'facebook', 'messenger', 'instagram', 'telegram'].includes(event.channel);
  const style = CHANNEL_STYLE[event.channel ?? ''] ?? (KIND_STYLE[event.kind] ?? KIND_STYLE.system)!.cls;
  const color = style.split(' ').filter(name => name.startsWith('text-')).join(' ');
  if (small) return <span aria-hidden="true" className={`inline-flex h-4 w-4 shrink-0 items-center justify-center self-center ${color}`}>
    {branded ? <BrandIcon name={event.channel!} className="h-4 w-4" /> : event.channel === 'email' ? <Mail className="h-4 w-4" /> : event.channel === 'sms' ? <MessageSquareText className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
  </span>;
  return <span aria-hidden="true" className={bare ? `flex h-6 w-6 shrink-0 items-center justify-center ${color}` : `flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${style}`}>
    {branded ? <BrandIcon name={event.channel!} className="h-5 w-5" /> : event.channel === 'email' ? <Mail className="h-5 w-5" /> : event.channel === 'sms' ? <MessageSquareText className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
  </span>;
}

async function readTimelineRows(makeQuery: () => any, listingLimit?: number): Promise<{ data: any[] }> {
  const rows: any[] = [];
  const size = listingLimit ?? 500;
  for (let from = 0; ; from += size) {
    const { data, error } = await makeQuery().order('id', { ascending: false }).range(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (listingLimit || (data?.length ?? 0) < size) return { data: rows };
  }
}

export default function SmartTimelineCard({
  leadId,
  listingId,
  title = 'ציר זמן ופעילות',
  className,
  collapsible = false,
  forceOpenKey = 0,
  resizable = false,
  inPanel = false,
}: {
  leadId?: string | null;
  listingId?: string | null;
  title?: string;
  className?: string;
  collapsible?: boolean;
  forceOpenKey?: number;
  resizable?: boolean;
  /** Inside a tool panel whose head already names it: no own title, count or fold arrow; always open. */
  inPanel?: boolean;
}) {
  const { user } = useAuth();
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const workspaceScope = workspaceOwnerId ?? user?.id ?? null;
  const navigate = useNavigate();
  const location = useLocation();
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [channelFilters, setChannelFilters] = useState<string[]>([]);
  const [kindFilters, setKindFilters] = useState<string[]>([]);
  const [limit, setLimit] = useState(20);
  const [timelineOpen, setTimelineOpen] = useState(!collapsible || inPanel);
  // The open task in view can be closed from here: V asks whether it was done, X asks why it is cancelled.
  const queryClient = useQueryClient();
  const [taskAction, setTaskAction] = useState<{ id: string; mode: 'done' | 'cancel' } | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const [taskBusy, setTaskBusy] = useState(false);
  const closeTask = async (eventId: string, mode: 'done' | 'cancel') => {
    const id = eventId.replace(/^task-/, '');
    setTaskBusy(true);
    try {
      let patch: Record<string, unknown> = { status: mode === 'done' ? 'completed' : 'cancelled' };
      if (mode === 'cancel') {
        const { data: row } = await (supabase as any).from('scheduled_items').select('metadata').eq('id', id).maybeSingle();
        patch = { ...patch, metadata: { ...((row?.metadata ?? {}) as Record<string, unknown>), cancel_reason: cancelReason, cancelled_at: new Date().toISOString() } };
      }
      const { error } = await (supabase as any).from('scheduled_items').update(patch).eq('id', id);
      if (error) throw error;
      toast.success(mode === 'done' ? 'המשימה סומנה כבוצעה' : 'המשימה בוטלה');
      setTaskAction(null); setCancelReason(null);
      for (const key of ['smart-timeline', 'client-tasks', 'command-center-tasks', 'leads-next-task', 'lead-timeline-counts']) void queryClient.invalidateQueries({ queryKey: [key] });
    } catch {
      toast.error(mode === 'done' ? 'לא ניתן לסמן כבוצע. נסו שוב.' : 'לא ניתן לבטל את המשימה. נסו שוב.');
    } finally {
      setTaskBusy(false);
    }
  };
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [slide, setSlide] = useState(0);
  // Which way the folded ticker moved last: the next item comes in from the left, a swipe back from the right.
  const [tickerFrom, setTickerFrom] = useState<'left' | 'right'>('left');
  const swipeRef = useRef<{ x: number; y: number; swiped: boolean } | null>(null);
  const [panelHeight, setPanelHeight] = useState(TIMELINE_PANEL_DEFAULT_HEIGHT);
  const [draftHeight, setDraftHeight] = useState<number | null>(null);
  const resizeRef = useRef<{ pointerId: number; startY: number; startHeight: number; height: number } | null>(null);
  const heightStorageKey = timelinePanelStorageKey(user?.id, workspaceOwnerId);
  const displayedHeight = draftHeight ?? panelHeight;

  useEffect(() => {
    if (!resizable) return;
    try {
      const saved = window.localStorage.getItem(heightStorageKey);
      setPanelHeight(saved === null ? TIMELINE_PANEL_DEFAULT_HEIGHT : normalizeTimelinePanelHeight(Number(saved)));
    } catch {
      setPanelHeight(TIMELINE_PANEL_DEFAULT_HEIGHT);
    }
  }, [heightStorageKey, resizable]);

  useEffect(() => {
    if (collapsible && forceOpenKey > 0) setTimelineOpen(true);
  }, [collapsible, forceOpenKey]);

  const scopeKey = leadId ? `lead:${leadId}` : listingId ? `listing:${listingId}` : 'none';

  const { data: timeline, isLoading } = useQuery({
    queryKey: ['smart-timeline', workspaceScope, scopeKey],
    enabled: !!workspaceScope && !!(leadId || listingId),
    staleTime: 15_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const out: TimelineEvent[] = [];
      const activityFilter = leadId
        ? `thread_key.eq.lead:${leadId},metadata->>lead_id.eq.${leadId}`
        : `thread_key.eq.listing:${listingId},metadata->>listing_id.eq.${listingId}`;
      const [activity, msgs, meets, tours, tasks, docs, entity] = await Promise.all([
        readTimelineRows(() => (supabase as any).from('interaction_activity_log').select('id, action_type, platform, content, actor_label, actor_type, created_at, metadata').eq('workspace_owner_id', workspaceScope).or(activityFilter).order('created_at', { ascending: false }), leadId ? undefined : 80),
        leadId ? readTimelineRows(() => (supabase as any).from('messages').select('id, content, channel, platform, sender_type, direction, created_at').eq('lead_id', leadId).order('created_at', { ascending: false }), leadId ? undefined : 60) : Promise.resolve({ data: [] }),
        leadId ? readTimelineRows(() => (supabase as any).from('meetings').select('id, title, description, starts_at, status, location').eq('lead_id', leadId).order('starts_at', { ascending: false }), leadId ? undefined : 30) : Promise.resolve({ data: [] }),
        listingId ? readTimelineRows(() => (supabase as any).from('property_tours').select('id, client_name, notes, scheduled_at, status').eq('listing_id', listingId).order('scheduled_at', { ascending: false }), leadId ? undefined : 30) : Promise.resolve({ data: [] }),
        readTimelineRows(() => (supabase as any).from('scheduled_items').select('id, title, content, status, scheduled_for, item_type, metadata').or(leadId ? `metadata->>lead_id.eq.${leadId}` : `metadata->>listing_id.eq.${listingId}`).order('scheduled_for', { ascending: false }), leadId ? undefined : 40),
        leadId ? readTimelineRows(() => (supabase as any).from('closing_documents').select('id, title, template_key, status, created_at, sent_at, signed_at, viewed_at').eq('lead_id', leadId).order('created_at', { ascending: false }), leadId ? undefined : 30) : Promise.resolve({ data: [] }),
        leadId ? supabase.from('leads').select('created_at,preferences,gender,full_name,profile_picture_url').eq('id',leadId).maybeSingle() : supabase.from('listings').select('created_at,source').eq('id',listingId ?? '').maybeSingle(),
      ]);
      if (entity.error) throw entity.error;
      const entityRow = entity.data as Record<string, unknown> | null;
      const female = !!leadId && resolveLeadGender({ gender: typeof entityRow?.['gender'] === 'string' ? entityRow['gender'] : null }) === 'female';
      if (entity.data?.created_at) {
        const row = entity.data as Record<string, unknown>;
        const prefs = row['preferences'] as Record<string, unknown> | null;
        const raw = String(prefs?.['source'] ?? prefs?.['lead_source'] ?? row['source'] ?? 'manual').toLowerCase();
        out.push({ id:`created-${leadId ?? listingId}`,kind:'system',label:`${female ? 'נוספה למערכת' : 'נוסף למערכת'} ${timelineChannelHebrew(raw)}`.trim(),detail:'',at:String(row['created_at']) });
      }
      const signatureDocIds = new Set<string>();
      for (const r of (docs?.data ?? []) as any[]) {
        signatureDocIds.add(String(r.id));
        const signed = String(r.status ?? '') === 'signed' || !!r.signed_at;
        out.push({ id:`doc-${r.id}`,kind:'signature',label:uniqueTimelineText('חתימה דיגיטלית',r.title),detail:signed ? 'המסמך נחתם דיגיטלית על ידי הלקוח.' : r.viewed_at ? 'המסמך נשלח ונצפה, ממתין לחתימה.' : 'המסמך נשלח לחתימה דיגיטלית בוואטסאפ.',at:asDate(r.signed_at ?? r.sent_at ?? r.created_at),signatureStatus:signed ? 'signed' : 'pending' });
      }
      for (const r of (activity?.data ?? []) as any[]) {
        if (r.action_type === CRM_IMPORT_TASK) {
          out.push({ id:`act-${r.id}`,kind:'task',taskType:'follow_up',label:importedTaskTitle(r),detail:String(r.content ?? ''),at:asDate(importedTaskDueAt(r) ?? r.created_at),channel:r.platform ?? 'crm',taskStatus:importedTaskStatus(r),actionGuidance:importedTaskAction(r) ?? 'יש לעיין במשימה ולבצע את הפעולה הנדרשת.' });
          continue;
        }
        const meta = (r.metadata ?? {}) as any;
        if ((r.action_type === 'signature_request' || r.action_type === 'signature_signed') && signatureDocIds.has(String(meta.document_id ?? ''))) continue;
        const isSignature = String(r.action_type ?? '').startsWith('signature');
        const kind: TimelineEvent['kind'] = isSignature ? 'signature' : (meta.note_category ?? (r.action_type === 'note' ? 'note' : r.platform === 'phone' ? 'call' : r.action_type === 'interaction' ? 'message' : 'system'));
        out.push({
          id:`act-${r.id}`,kind,
          label:isSignature ? uniqueTimelineText('חתימה דיגיטלית',meta.document_title) : r.action_type === 'note' ? uniqueTimelineText('הערה',NOTE_CATEGORY_LABEL[(meta.note_category as keyof typeof NOTE_CATEGORY_LABEL) ?? 'note']) : uniqueTimelineText(timelineHebrew(r.action_type,'פעילות'),timelineChannelHebrew(r.platform)),
          detail:String(r.content ?? ''),at:asDate(r.created_at),channel:r.platform ?? 'internal',
          ...(r.action_type === CRM_IMPORT_ACTIVITY ? { messageTarget:timelineMessageTarget(String(r.id),true),actionGuidance:importedActivityNextAction(r) } : {}),
          actor:r.actor_label ?? (r.actor_type === 'ai' ? 'ריטה' : null),
          ...(isSignature ? { signatureStatus:meta.signature_status === 'signed' ? 'signed' as const : 'pending' as const } : {}),
        });
      }
      for (const r of (msgs?.data ?? []) as any[]) {
        out.push({ id:`msg-${r.id}`,channel:r.channel ?? r.platform ?? 'whatsapp',messageTarget:timelineMessageTarget(String(r.id)),kind:'message',label:uniqueTimelineText(r.sender_type === 'voter' || r.direction === 'inbound' ? female ? 'הודעה מהלקוחה' : 'הודעה מהלקוח' : 'הודעה יוצאת',timelineChannelHebrew(r.channel ?? r.platform)),detail:String(r.content ?? ''),at:asDate(r.created_at) });
      }
      for (const r of (meets?.data ?? []) as any[]) out.push({ id:`meet-${r.id}`,kind:'meeting',label:uniqueTimelineText('פגישה',timelineStatusHebrew(r.status)),detail:uniqueTimelineText(r.title,r.location,r.description),at:asDate(r.starts_at) });
      for (const r of (tours?.data ?? []) as any[]) out.push({ id:`tour-${r.id}`,kind:'showing',label:uniqueTimelineText('סיור בנכס',timelineStatusHebrew(r.status)),detail:uniqueTimelineText(r.client_name,r.notes),at:asDate(r.scheduled_at) });
      for (const r of (tasks?.data ?? []) as any[]) {
        if (String(r.item_type ?? '') === 'social_post') continue;
        out.push({ id:`task-${r.id}`,taskStatus:String(r.status ?? 'pending'),taskType:String(r.metadata?.action_type ?? 'follow_up'),actionGuidance:timelineHebrew(r.metadata?.next_action ?? r.metadata?.action_type,r.title ?? 'יש לעיין במשימה ולבצע את הפעולה הנדרשת.'),kind:'task',label:uniqueTimelineText('משימה',timelineStatusHebrew(r.status)),detail:uniqueTimelineText(r.title,r.content),at:asDate(r.scheduled_for) });
      }
      return { events:timelineEvents(out),identity:{ name:typeof entityRow?.full_name === 'string' ? entityRow.full_name : 'ללא שם',avatarUrl:typeof entityRow?.profile_picture_url === 'string' ? entityRow.profile_picture_url : null } };
    },
  });

  const events = timeline?.events ?? [];
  const filtered = timelineEvents(events,{ channels:channelFilters,kinds:kindFilters });
  const visible = filtered.slice(0,limit);
  const recent = recentTimelineEvents(events);
  const summary = recent[rotation % Math.max(1,recent.length)];
  const channels = [...new Set(events.flatMap(event => event.channel ? [event.channel] : []))];
  const kinds = [...new Set(events.map(event => event.kind))];
  const filterOptions = useMemo(() => [
    // Only communication channels with their own logo get a channel filter; phone/CRM/internal
    // channels are already covered by the call/task/system kind icons, so they would duplicate them.
    ...channels.filter(channel => TIMELINE_FILTER_CHANNELS.includes(channel)).map(channel => ({ key:`channel:${channel}`,label:timelineChannelHebrew(channel),count:events.filter(event => event.channel === channel).length,event:events.find(event => event.channel === channel)! })),
    ...kinds.map(kind => ({ key:`kind:${kind}`,label:KIND_LABEL[kind] ?? kind,count:events.filter(event => event.kind === kind).length,event:events.find(event => event.kind === kind)! })),
  ],[events,channels.join('|'),kinds.join('|')]);
  useEffect(() => { setRotation(0);setLimit(20);setChannelFilters([]);setKindFilters([]);setSlide(0); },[scopeKey,workspaceScope]);
  useEffect(() => { setSlide(0);setLimit(20);carouselApi?.scrollTo(0,true); },[channelFilters,kindFilters,carouselApi]);
  useEffect(() => {
    if (!carouselApi) return;
    const select = () => setSlide(carouselApi.selectedScrollSnap());
    carouselApi.on('select',select);
    return () => { carouselApi.off('select',select); };
  },[carouselApi]);
  useEffect(() => {
    if (!shouldRotateTimeline(recent.length,timelineOpen,hovered || focused,!!reducedMotion)) return;
    const timer = window.setInterval(() => setRotation(value => value + 1),TIMELINE_ROTATION_MS);
    return () => window.clearInterval(timer);
  },[recent.length,timelineOpen,hovered,focused,reducedMotion,scopeKey,workspaceScope]);
  const [autoplay,setAutoplay] = useState(false);
  /** The folded ticker stands still by default. Play (top left, on the date's line) advances at once, then every 10 seconds;
   * the choice is kept for every client card in the same workspace. */
  const tickerKey = `toraff:timeline-ticker-play:${workspaceScope ?? 'none'}`;
  const [tickerPaused,setTickerPaused] = useState(true);
  useEffect(() => { try { setTickerPaused(window.localStorage.getItem(tickerKey) !== '1'); } catch { setTickerPaused(true); } },[tickerKey]);
  const toggleTicker = () => {
    const next = !tickerPaused;
    setTickerPaused(next);
    try { window.localStorage.setItem(tickerKey,next ? '0' : '1'); } catch { /* storage unavailable */ }
    if (!next && visible.length > 1) { setTickerFrom('left'); setSlide(value => (value + 1) % visible.length); }
  };
  const [holding,setHolding] = useState(false);
  useEffect(() => { setAutoplay(!reducedMotion && !tickerPaused); },[reducedMotion,tickerPaused]);
  useEffect(() => {
    if (!carouselApi || !autoplay || holding || !timelineOpen || visible.length < 2) return;
    const timer = window.setInterval(() => carouselApi.scrollTo(nextTimelineSlide(carouselApi.selectedScrollSnap(),visible.length)),TIMELINE_AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  },[carouselApi,autoplay,holding,timelineOpen,visible.length]);
  // Collapsed, the counter keeps running in a loop; opening shows the same activity.
  useEffect(() => {
    if (timelineOpen || !resizable || reducedMotion || tickerPaused || visible.length < 2) return;
    const timer = window.setInterval(() => { setTickerFrom('left'); setSlide(value => (value + 1) % visible.length); },10_000);
    return () => window.clearInterval(timer);
  },[timelineOpen,resizable,reducedMotion,tickerPaused,visible.length,slide]);
  useEffect(() => { if (timelineOpen && carouselApi) carouselApi.scrollTo(slide,true); },[timelineOpen,carouselApi]); // eslint-disable-line react-hooks/exhaustive-deps
  const openSource = (event: TimelineEvent) => {
    if (event.messageTarget) { openMessage(event); return; }
    const url = timelineSourceUrl(event);
    if (url) navigate(url,{ state:{ returnTo:location.pathname + location.search,returnScroll:window.scrollY } });
  };
  const openMessage = (event: TimelineEvent) => {
    if (!leadId) return;
    const url = timelineInboxUrl(leadId,event);
    if (url) navigate(url,{ state:buildClientChatNavigation({ leadId,name:timeline?.identity.name ?? 'ללא שם',avatarUrl:timeline?.identity.avatarUrl,returnTo:location.pathname + location.search,returnScroll:window.scrollY,profileReturnLeadId:leadId }) });
  };
  const toggleFilter = (key: string) => {
    const [facet,value] = key.split(':');
    if (!value) return;
    if (facet === 'channel') setChannelFilters(current => current.includes(value) ? current.filter(item => item !== value) : [...current,value]);
    else setKindFilters(current => current.includes(value) ? current.filter(item => item !== value) : [...current,value]);
  };
  const panelRef = useRef<HTMLDivElement>(null);
  // The panel never grows past the longest activity: beyond it there would be only empty space.
  const contentMaxHeight = () => {
    const items = panelRef.current?.querySelectorAll<HTMLElement>('[data-timeline-content]');
    if (!items?.length) return Infinity;
    return Math.max(TIMELINE_PANEL_DEFAULT_HEIGHT, ...Array.from(items, item => item.scrollHeight + 34));
  };
  const commitPanelHeight = (height: number) => {
    if (shouldCollapseTimelinePanel(height)) {
      setTimelineOpen(false);
      return;
    }
    const next = normalizeTimelinePanelHeight(Math.min(height, contentMaxHeight()));
    setPanelHeight(next);
    try { window.localStorage.setItem(heightStorageKey, String(next)); } catch { /* Storage may be unavailable in private browsing. */ }
  };
  const beginResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!resizable || !timelineOpen) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = { pointerId:event.pointerId,startY:event.clientY,startHeight:panelHeight,height:panelHeight };
    setDraftHeight(panelHeight);
  };
  const moveResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const height = Math.min(timelinePanelHeightFromDrag(drag.startHeight,event.clientY - drag.startY), contentMaxHeight());
    drag.height = height;
    setDraftHeight(height);
  };
  const finishResize = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const drag = resizeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    resizeRef.current = null;
    setDraftHeight(null);
    if (!cancelled) commitPanelHeight(drag.height);
  };
  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown' && event.key !== 'Home') return;
    event.preventDefault();
    event.stopPropagation();
    commitPanelHeight(event.key === 'Home' ? 0 : panelHeight + (event.key === 'ArrowUp' ? -32 : 32));
  };
  const resizeHandle = (side: 'left' | 'right') => <button
    key={side}
    type="button"
    aria-label={`שינוי גובה ציר הזמן מהפינה ה${side === 'left' ? 'שמאלית' : 'ימנית'} התחתונה`}
    title="גרירה לשינוי הגובה; מקש הבית לכיווץ"
    aria-keyshortcuts="ArrowUp ArrowDown Home"
    onPointerDown={beginResize}
    onPointerMove={moveResize}
    onPointerUp={event => finishResize(event)}
    onPointerCancel={event => finishResize(event,true)}
    onKeyDown={resizeWithKeyboard}
    onContextMenu={event => event.preventDefault()}
    className={`absolute bottom-0 ${side === 'left' ? 'left-0' : 'right-0'} z-10 inline-flex h-5 w-5 cursor-ns-resize touch-none items-end justify-end border-0 bg-transparent p-0.5 text-muted-foreground/60 shadow-none hover:text-foreground focus-visible:outline-none focus-visible:text-foreground`}
  ><svg viewBox="0 0 10 10" className={`h-2.5 w-2.5 ${side === 'left' ? '-scale-x-100' : ''}`} aria-hidden="true"><path d="M9 3 3 9M9 6 6 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" /></svg></button>;

  return <div className={`flex flex-col gap-4 ${className ?? ''}`} dir="rtl">
    <div className={`${inPanel ? '' : 'rounded-xl border border-border bg-card p-3'} ${!timelineOpen && resizable ? 'cursor-pointer' : ''}`} onClick={!timelineOpen && resizable ? () => setTimelineOpen(true) : undefined} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
      {!inPanel && <div className={`relative flex w-full items-center gap-2 text-lg font-bold ${timelineOpen ? 'mb-3' : ''}`}>
        <button type="button" className="flex min-w-0 flex-1 touch-pan-y items-center gap-2 text-start" aria-expanded={timelineOpen}
          onClick={event => { if (swipeRef.current?.swiped) { event.stopPropagation(); swipeRef.current = null; return; } setTimelineOpen(value => !value); }}
          onTouchStart={event => { const touch = event.touches[0]; if (touch) swipeRef.current = { x:touch.clientX,y:touch.clientY,swiped:false }; }}
          onTouchEnd={event => {
            const start = swipeRef.current; const touch = event.changedTouches[0];
            if (!start || !touch || timelineOpen || !resizable || visible.length < 2) return;
            const dx = touch.clientX - start.x;
            if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(touch.clientY - start.y)) return;
            start.swiped = true;
            // A swipe to the right continues the ticker's own direction; to the left goes back one.
            setTickerFrom(dx > 0 ? 'left' : 'right');
            setSlide(value => (value + (dx > 0 ? 1 : visible.length - 1)) % visible.length);
          }}>
          {!resizable && <Clock className="h-5 w-5" />}
          {/* Folded, the title runs through the activities one by one (titles only, one line); open, it is the card title. */}
          {resizable && !timelineOpen && visible.length > 0
            ? (() => {
              const evt = visible[Math.min(slide, visible.length - 1)]!;
              const detail = timelineTextOutsideLabel(evt.label, evt.detail);
              // The title with its date at the end of the same line (today, yesterday or tomorrow in words, a date otherwise), then one line of the content.
              return <span key={slide} aria-live="polite" className={`block min-w-0 flex-1 motion-reduce:animate-none ${tickerFrom === 'left' ? 'animate-[timeline-ticker-from-left_420ms_ease-out]' : 'animate-[timeline-ticker-from-right_420ms_ease-out]'}`}>
                <span className={`flex min-w-0 items-baseline gap-1.5 ${visible.length > 1 ? 'pl-9' : ''}`}>
                  <EventIcon event={evt} small />
                  <span className="min-w-0 flex-1 truncate text-base font-bold leading-6">{evt.label}</span>
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{tickerWhen(evt.at)}</span>
                </span>
                {/* The second line leaves room on the left for the counter and the expand arrow. */}
                <span className="block min-h-7 truncate pl-20 text-xs font-normal leading-7 text-muted-foreground">{detail}</span>
              </span>;
            })()
            : <span>{title}</span>}
          {!resizable && <Badge variant="outline" className="text-sm">{events.filter(e => !e.id.startsWith('created-')).length} אירועים</Badge>}
        </button>
        {/* Folded ticker: pause / play sits right above the expand arrow; the date ends in line with the counter's left side. */}
        {resizable && !timelineOpen && visible.length > 1 && <button type="button" onClick={event => { event.stopPropagation(); toggleTicker(); }} onPointerDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()} aria-label={tickerPaused ? 'הפעלת ההרצה האוטומטית' : 'עצירת ההרצה האוטומטית'} title={tickerPaused ? 'הפעלה' : 'עצירה'} className="absolute left-0 top-0 inline-flex h-6 w-7 items-center justify-center text-muted-foreground hover:text-foreground">{tickerPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>}
        {/* Folded ticker: the date runs to the card's left edge, so the counter and arrow drop to the content line below it. */}
        <div className={`flex shrink-0 items-center gap-1 ${resizable && !timelineOpen && visible.length > 0 ? 'absolute bottom-0 left-0' : 'ms-auto'}`}>
          {resizable && visible.length > 0 && <>
            {timelineOpen && visible.length > 1 && <button type="button" onClick={() => setAutoplay(value => !value)} aria-label={autoplay ? 'עצירת אנימציה' : 'הפעלת אנימציה'} title={autoplay ? 'עצירת אנימציה' : 'הפעלת אנימציה'} className="inline-flex h-7 w-7 items-center justify-center text-muted-foreground hover:text-foreground">{autoplay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>}
            <span dir="ltr" className="text-sm font-medium text-muted-foreground tabular-nums">{Math.min(slide + 1, visible.length)} / {visible.length}</span>
          </>}
          <button type="button" onClick={() => setTimelineOpen(value => !value)} aria-expanded={timelineOpen} aria-label={timelineOpen ? 'כיווץ היסטוריית הפעילות' : 'הרחבת היסטוריית הפעילות'} title={timelineOpen ? 'כיווץ' : 'הרחבה'} className="inline-flex h-7 w-7 items-center justify-center text-muted-foreground hover:text-foreground"><ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${timelineOpen ? 'rotate-180' : ''}`} /></button>
        </div>
      </div>}
      {!timelineOpen && !resizable && <button type="button" className="mt-3 flex w-full items-start gap-3 rounded-lg bg-muted/40 p-4 text-start focus-visible:outline focus-visible:outline-ring" onClick={() => setTimelineOpen(true)} aria-expanded={false} aria-label="הרחבת ציר הזמן">
        {summary ? <><EventIcon event={summary} /><span className="min-w-0 flex-1"><span className="block text-xl font-bold">{summary.label}</span>{timelineTextOutsideLabel(summary.label,summary.detail) && <span className="mt-1 block line-clamp-2 text-lg text-foreground/80">{timelineTextOutsideLabel(summary.label,summary.detail)}</span>}<span className="mt-2 block text-base font-medium text-muted-foreground">{format(new Date(summary.at),'dd/MM/yyyy HH:mm')} · {recent.length > 1 ? `${rotation % recent.length + 1}/${recent.length}` : 'פעילות אחרונה'}</span></span></> : <span className="text-base text-muted-foreground">{isLoading ? 'טוען פעילות…' : 'אין אירועים מתועדים'}</span>}
      </button>}
      <AnimatedExpansion open={timelineOpen} autoReveal={false}>
        <div ref={panelRef} data-testid={resizable ? 'timeline-resizable-panel' : undefined} className={resizable ? 'relative flex min-h-0 flex-col overflow-hidden' : ''} style={resizable ? { height:displayedHeight } : undefined}>
          {!resizable && !inPanel && <div className="scrollbar-none mb-4 flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="סינון אירועי ציר הזמן">
            <button type="button" aria-label="כל הפעילויות" title="כל הפעילויות" aria-pressed={!channelFilters.length && !kindFilters.length} onClick={() => { setChannelFilters([]);setKindFilters([]); }} className={`inline-flex h-9 shrink-0 items-center gap-1 border-0 bg-transparent px-1 shadow-none ${!channelFilters.length && !kindFilters.length ? 'text-foreground' : 'text-muted-foreground opacity-60'}`}><ListFilter className="h-5 w-5" /><span className="text-xs tabular-nums">({events.length})</span></button>
            {filterOptions.map(option => {
              const active = option.key.startsWith('channel:') ? channelFilters.includes(option.key.slice(8)) : kindFilters.includes(option.key.slice(5));
              return <button key={option.key} type="button" aria-label={`${option.label}, ${option.count} אירועים`} title={option.label} aria-pressed={active} onClick={() => toggleFilter(option.key)} className={`inline-flex h-9 shrink-0 items-center gap-0.5 border-0 bg-transparent px-1 shadow-none ${active ? 'opacity-100' : 'opacity-45'}`}><EventIcon event={option.event} bare /><span className={`text-xs tabular-nums ${active ? 'text-foreground' : 'text-muted-foreground'}`}>({option.count})</span></button>;
            })}
          </div>}
          {isLoading && <div className="flex flex-1 items-center justify-center py-6 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>}
          {!isLoading && !filtered.length && <p className="flex flex-1 items-center justify-center py-4 text-center text-base text-muted-foreground">אין אירועים מתועדים</p>}
          {!!visible.length && <>
            {inPanel ? <div className="space-y-2">
              {/* Inside a tool panel: every activity one under the other (no swiping), a task with V and X at its top left. */}
              {visible.map(evt => {
                const detail = evt.kind === 'task' ? timelineTextOutsideLabel(evt.label,evt.detail).split('\n').filter(line => !/^\s*סטטוס\s*:/.test(line)).join('\n').trim() : timelineTextOutsideLabel(evt.label,evt.detail);
                const hasSource = !!((leadId && evt.messageTarget) || timelineSourceUrl(evt));
                const closable = isOpenTimelineTask(evt) && evt.id.startsWith('task-');
                // "נוסף למערכת ידנית" and its date on one short line.
                if (evt.id.startsWith('created-')) return <div key={evt.id} className="flex items-center gap-2 rounded-lg bg-muted/30 px-3 py-2"><EventIcon event={evt} bare /><span className="min-w-0 flex-1 truncate text-base font-bold">{evt.label}</span><span dir="ltr" className="shrink-0 text-sm tabular-nums text-muted-foreground">{format(new Date(evt.at),'dd/MM/yyyy HH:mm')}</span></div>;
                return <div key={evt.id} className="relative rounded-lg bg-muted/30 p-3">
                  {closable && <span className="absolute left-2 top-2 flex items-center gap-1.5">
                    <button type="button" aria-label="המשימה בוצעה" title="בוצעה" onClick={() => { setCancelReason(null); setTaskAction(a => a?.id === evt.id && a.mode === 'done' ? null : { id: evt.id, mode: 'done' }); }} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#16a34a]/40 bg-[#16a34a]/10 text-[#16a34a] hover:bg-[#16a34a]/20"><CheckIcon className="h-4 w-4" strokeWidth={2.5} /></button>
                    <button type="button" aria-label="ביטול המשימה" title="ביטול" onClick={() => { setCancelReason(null); setTaskAction(a => a?.id === evt.id && a.mode === 'cancel' ? null : { id: evt.id, mode: 'cancel' }); }} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-red-300 bg-red-50 text-red-600 hover:bg-red-100"><XIcon className="h-4 w-4" strokeWidth={2.5} /></button>
                  </span>}
                  <p className={`text-base font-bold leading-7 ${closable ? 'pl-[76px]' : ''}`}><span className="me-1.5 inline-block align-[-6px]"><EventIcon event={evt} bare /></span>{evt.label}</p>
                  {detail && <p className="whitespace-pre-wrap break-words text-base leading-7 text-foreground/80">{detail}</p>}
                  {hasSource && <button type="button" className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" onClick={() => openSource(evt)} aria-label="מעבר למקור הפעילות"><Link2 className="h-4 w-4" />{evt.messageTarget ? 'פתיחה בשיחה' : 'מעבר למקור'}</button>}
                  <div className="mt-2 flex items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>{evt.taskStatus && !timelineStatusInLabel(evt.label, evt.taskStatus) ? <Badge variant="outline" className="text-xs">{timelineStatusHebrew(evt.taskStatus)}</Badge> : null}</span>
                    <span dir="ltr" className="tabular-nums">{format(new Date(evt.at),'dd/MM/yyyy HH:mm')}</span>
                  </div>
            {taskAction?.id === evt.id && <div role="alert" className={`mt-3 space-y-2 rounded-lg border p-3 ${taskAction.mode === 'done' ? 'border-[#16a34a]/30 bg-[#16a34a]/5' : 'border-red-200 bg-red-50/60'}`}>
              <p className="text-base font-semibold">{taskAction.mode === 'done' ? 'האם המשימה בוצעה?' : 'למה מבטלים את המשימה?'}</p>
              {taskAction.mode === 'cancel' && <div className="flex flex-wrap gap-2" role="group" aria-label="סיבת הביטול">
                {['הלקוח ביטל', 'כבר לא רלוונטי', 'נקבע מועד אחר', 'בוצעה בדרך אחרת', 'נוצרה בטעות'].map(reason => <button key={reason} type="button" aria-pressed={cancelReason === reason} onClick={() => setCancelReason(reason)} className={`rounded-full border px-3 py-1 text-sm ${cancelReason === reason ? 'border-red-500 bg-red-500 text-white' : 'border-border bg-card hover:bg-muted'}`}>{reason}</button>)}
              </div>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => { setTaskAction(null); setCancelReason(null); }}>חזרה</Button>
                <Button type="button" variant="success" size="sm" disabled={taskBusy || (taskAction.mode === 'cancel' && !cancelReason)} onClick={() => void closeTask(taskAction.id, taskAction.mode)}>{taskBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckIcon className="h-4 w-4" />}{taskAction.mode === 'done' ? 'כן, בוצעה' : 'ביטול המשימה'}</Button>
              </div>
            </div>}
                </div>;
              })}
            </div> : <>
            {!resizable && isOpenTimelineTask(visible[Math.min(slide,visible.length - 1)]!) && <div className="mb-3 flex shrink-0 items-center gap-3"><span className="min-w-0 flex-1" />{(() => { const current = visible[Math.min(slide, visible.length - 1)]; return current && isOpenTimelineTask(current) && current.id.startsWith('task-') ? <span className="flex shrink-0 items-center gap-1.5">
              <button type="button" aria-label="המשימה בוצעה" title="בוצעה" onClick={() => { setCancelReason(null); setTaskAction(a => a?.id === current.id && a.mode === 'done' ? null : { id: current.id, mode: 'done' }); }} className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#16a34a]/40 bg-[#16a34a]/10 text-[#16a34a] hover:bg-[#16a34a]/20"><CheckIcon className="h-5 w-5" strokeWidth={2.5} /></button>
              <button type="button" aria-label="ביטול המשימה" title="ביטול" onClick={() => { setCancelReason(null); setTaskAction(a => a?.id === current.id && a.mode === 'cancel' ? null : { id: current.id, mode: 'cancel' }); }} className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-red-300 bg-red-50 text-red-600 hover:bg-red-100"><XIcon className="h-5 w-5" strokeWidth={2.5} /></button>
            </span> : null; })()}</div>}
            {!resizable && taskAction && visible.some(e => e.id === taskAction.id) && <div role="alert" className={`mb-3 space-y-2 rounded-lg border p-3 ${taskAction.mode === 'done' ? 'border-[#16a34a]/30 bg-[#16a34a]/5' : 'border-red-200 bg-red-50/60'}`}>
              <p className="text-base font-semibold">{taskAction.mode === 'done' ? 'האם המשימה בוצעה?' : 'למה מבטלים את המשימה?'}</p>
              {taskAction.mode === 'cancel' && <div className="flex flex-wrap gap-2" role="group" aria-label="סיבת הביטול">
                {['הלקוח ביטל', 'כבר לא רלוונטי', 'נקבע מועד אחר', 'בוצעה בדרך אחרת', 'נוצרה בטעות'].map(reason => <button key={reason} type="button" aria-pressed={cancelReason === reason} onClick={() => setCancelReason(reason)} className={`rounded-full border px-3 py-1 text-sm ${cancelReason === reason ? 'border-red-500 bg-red-500 text-white' : 'border-border bg-card hover:bg-muted'}`}>{reason}</button>)}
              </div>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => { setTaskAction(null); setCancelReason(null); }}>חזרה</Button>
                <Button type="button" variant="success" size="sm" disabled={taskBusy || (taskAction.mode === 'cancel' && !cancelReason)} onClick={() => void closeTask(taskAction.id, taskAction.mode)}>{taskBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckIcon className="h-4 w-4" />}{taskAction.mode === 'done' ? 'כן, בוצעה' : 'ביטול המשימה'}</Button>
              </div>
            </div>}
            <div className="relative">
            <Carousel onPointerDown={() => setHolding(true)} onPointerUp={() => setHolding(false)} onPointerCancel={() => setHolding(false)} onPointerLeave={() => setHolding(false)} onTouchStart={() => setHolding(true)} onTouchEnd={() => setHolding(false)} opts={{ direction:'rtl',align:'start',loop:false,duration:40 }} setApi={setCarouselApi} className={`w-full ${resizable ? 'min-h-0 flex-1 [&>div]:h-full' : ''}`} aria-label="גלריית אירועי ציר הזמן">
              <CarouselContent className={`ml-0 ${resizable ? 'h-full' : ''}`}>
                {visible.map(evt => {
                  // A task says its status once (the badge): no "סטטוס:" line and no next action box beside it.
                  const detail = evt.kind === 'task' ? timelineTextOutsideLabel(evt.label,evt.detail).split('\n').filter(line => !/^\s*סטטוס\s*:/.test(line)).join('\n').trim() : timelineTextOutsideLabel(evt.label,evt.detail);
                  const guidance = evt.kind === 'task' && !resizable ? '' : timelineTextOutsideLabel(evt.label,evt.actionGuidance);
                  const hasSource = !!((leadId && evt.messageTarget) || timelineSourceUrl(evt));
                  return <CarouselItem key={evt.id} className={`pl-0 ${resizable ? 'h-full min-h-0' : ''}`} aria-label={evt.label}>
                    <div role={hasSource ? 'link' : undefined} tabIndex={hasSource ? 0 : undefined} onClick={hasSource ? () => { if (!window.getSelection()?.toString()) openSource(evt); } : undefined} onKeyDown={hasSource ? event => { if (event.key === 'Enter') openSource(evt); } : undefined} className={`flex items-start overflow-hidden rounded-lg bg-muted/30 p-4 ${resizable ? 'gap-0' : 'gap-3'} ${hasSource ? 'cursor-pointer hover:bg-muted/50' : ''} ${resizable ? 'h-full min-h-0' : 'min-h-44'} w-full`}>
                      <div data-timeline-content aria-label={resizable ? 'תוכן הפעילות' : undefined} className={`min-w-0 flex-1 ${resizable ? 'h-full min-h-0 overflow-y-auto overscroll-contain pe-1' : ''}`}>
                        {resizable && <div className="mb-1 flex items-center gap-2 text-sm font-medium text-muted-foreground sm:text-base"><span dir="ltr" className="tabular-nums">{format(new Date(evt.at),'dd/MM/yyyy HH:mm')}</span></div>}
                        <div className="mb-1 w-full">
                          <div className="flex min-w-0 w-full flex-wrap items-center gap-2">{!resizable && <EventIcon event={evt} />}<span className={`text-lg font-bold ${resizable && displayedHeight <= TIMELINE_PANEL_DEFAULT_HEIGHT ? 'line-clamp-1' : ''}`}>{evt.label}</span>{evt.taskStatus && !timelineStatusInLabel(evt.label, evt.taskStatus) && <Badge variant="outline" className="text-sm">{timelineStatusHebrew(evt.taskStatus)}</Badge>}{evt.actor && <span className="text-sm text-muted-foreground">· {timelineHebrew(evt.actor,String(evt.actor))}</span>}{evt.signatureStatus && <Badge variant="outline" className={`text-sm ${evt.signatureStatus === 'signed' ? 'border-success/30 bg-success/10 text-success' : 'border-warning/30 bg-warning/10 text-warning'}`}>{evt.signatureStatus === 'signed' ? 'נחתם' : 'ממתין לחתימה'}</Badge>}</div>
                        </div>
                        {detail && <p className={`whitespace-pre-wrap break-words text-lg leading-8 text-foreground/80 ${resizable && displayedHeight <= TIMELINE_PANEL_DEFAULT_HEIGHT ? 'line-clamp-1' : ''}`}>{detail}</p>}
                        {guidance && guidance !== detail && (!resizable || displayedHeight > TIMELINE_PANEL_DEFAULT_HEIGHT) && <p className="mt-2 rounded-lg bg-primary/5 p-3 text-lg font-semibold text-primary">הפעולה הבאה: {guidance}</p>}
                        {hasSource && <button type="button" className="mt-2 inline-flex items-center gap-1 text-base font-medium text-primary hover:underline" onClick={event => { event.stopPropagation();openSource(evt); }} aria-label="מעבר למקור הפעילות">{!resizable && <Link2 className="h-4 w-4" />}{evt.messageTarget ? 'פתיחה בשיחה' : 'מעבר למקור'}</button>}
                        {!resizable && <div className="mt-2 flex justify-end text-sm font-medium text-muted-foreground"><span dir="ltr" className="tabular-nums">{format(new Date(evt.at),'dd/MM/yyyy HH:mm')}</span></div>}
                      </div>
                    </div>
                  </CarouselItem>;
                })}
              </CarouselContent>
            </Carousel>
            {/* Arrows on both sides, at the panel's middle, so it is clear the items swipe left and right. */}
            {!resizable && visible.length > 1 && <>
              {/* No back arrow on the first item and no next arrow on the last. */}
              {slide > 0 && <button type="button" aria-label="הפעילות הקודמת" title="הקודמת" onClick={() => carouselApi?.scrollPrev()} className="absolute right-0 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 translate-x-1/3 items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-sm disabled:opacity-30"><ArrowRightIcon className="h-5 w-5" /></button>}
              {slide < visible.length - 1 && <button type="button" aria-label="הפעילות הבאה" title="הבאה" onClick={() => carouselApi?.scrollNext()} className="absolute left-0 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 -translate-x-1/3 items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-sm disabled:opacity-30"><ArrowLeftIcon className="h-5 w-5" /></button>}
            </>}
            </div>
            </>}
          </>}
          {filtered.length > limit && <Button variant="outline" size="sm" className="mt-3 w-full shrink-0 text-base" onClick={() => setLimit(value => value + 30)}>הצג עוד {filtered.length - limit} אירועים</Button>}
          {resizable && <>{resizeHandle('right')}{resizeHandle('left')}</>}
        </div>
      </AnimatedExpansion>
    </div>
  </div>;
}
