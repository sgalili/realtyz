import { useLocation, useNavigate } from '@/lib/router-compat';
import { useReducedMotion } from 'framer-motion';
import { BrandIcon } from '@/components/BrandIcon';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { buildClientChatNavigation } from '@/lib/clientChatNavigation';
import { CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK, importedTaskTitle, importedTaskStatus, importedTaskDueAt, importedTaskAction, importedActivityNextAction } from '@/lib/crmImport';
import { timelineDate as asDate, timelineEvents, recentTimelineEvents, timelineMessageTarget, timelineInboxUrl, isOpenTimelineTask, shouldRotateTimeline, TIMELINE_ROTATION_MS, type TimelineEvent } from '@/lib/smartTimeline';
import { resolveLeadGender } from '@/lib/hebrewGender';
import { useEffect, useMemo, useState } from 'react';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Clock, Phone, MessageSquare, Home, StickyNote, Handshake, CalendarDays, Loader2,
  Sparkles, Plus, CheckCircle2, X, ChevronDown, FileSignature, Mail,
} from 'lucide-react';

import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  NOTE_CATEGORY_LABEL, detectNoteCategory, extractNoteAction,
  type NoteCategory, type SuggestedAction,
} from '@/lib/noteActions';

const KIND_STYLE: Record<string, { icon: typeof Phone; cls: string }> = {
  call: { icon: Phone, cls: 'bg-deal-blue/10 text-deal-blue' },
  message: { icon: MessageSquare, cls: 'bg-success/10 text-success' },
  showing: { icon: Home, cls: 'bg-warning/10 text-warning' },
  meeting: { icon: CalendarDays, cls: 'bg-social-messenger/10 text-social-messenger' },
  offer: { icon: Handshake, cls: 'bg-destructive/10 text-destructive' },
  note: { icon: StickyNote, cls: 'bg-muted text-muted-foreground' },
  task: { icon: CheckCircle2, cls: 'bg-primary/10 text-primary' },
  signature: { icon: FileSignature, cls: 'bg-signature/10 text-signature' },
  system: { icon: Clock, cls: 'bg-muted text-muted-foreground' },
};

const CATEGORIES: NoteCategory[] = ['note', 'call', 'message', 'showing', 'meeting', 'offer'];


const CHANNEL_STYLE: Record<string, string> = {
  whatsapp: 'bg-social-whatsapp/10 text-social-whatsapp',
  facebook: 'bg-social-facebook/10 text-social-facebook',
  messenger: 'bg-social-messenger/10 text-social-messenger',
  instagram: 'bg-social-instagram/10 text-social-instagram',
  email: 'bg-social-email/10 text-social-email',
  telegram: 'bg-social-telegram/10 text-social-telegram',
  sms: 'bg-social-sms/10 text-social-sms',
};
const CHANNEL_LABEL: Record<string, string> = { whatsapp: 'וואטסאפ', facebook: 'פייסבוק', messenger: 'מסנג׳ר', instagram: 'אינסטגרם', email: 'אימייל', telegram: 'טלגרם', sms: 'SMS', phone: 'טלפון', internal: 'פנימי', crm: 'CRM' };
const KIND_LABEL: Record<string, string> = { ...NOTE_CATEGORY_LABEL, task: 'משימות', system: 'מערכת', signature: 'חתימה' };
function EventIcon({ event }: { event: TimelineEvent }) {
  const Icon = KIND_STYLE[event.kind]?.icon ?? Clock;
  const branded = event.channel && ['whatsapp', 'facebook', 'messenger', 'instagram', 'telegram'].includes(event.channel);
  return <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${CHANNEL_STYLE[event.channel ?? ''] ?? (KIND_STYLE[event.kind] ?? KIND_STYLE.system).cls}`}>
    {branded ? <BrandIcon name={event.channel!} className="h-5 w-5" /> : event.channel === 'email' ? <Mail className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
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
}: {
  leadId?: string | null;
  listingId?: string | null;
  title?: string;
  className?: string;
  collapsible?: boolean;
  forceOpenKey?: number;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const workspaceOwnerId = useActiveWorkspaceOwnerId();
  const workspaceScope = workspaceOwnerId ?? user?.id ?? null;
  const navigate = useNavigate();
  const location = useLocation();
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [channelFilter, setChannelFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<NoteCategory>('note');
  const [autoCategory, setAutoCategory] = useState(true);
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);
  const [limit, setLimit] = useState(20);
  const [noteOpen, setNoteOpen] = useState(!collapsible);
  const [timelineOpen, setTimelineOpen] = useState(!collapsible);

  useEffect(() => {
    if (collapsible && forceOpenKey > 0) {
      setNoteOpen(true);
      setTimelineOpen(false);
    }
  }, [collapsible, forceOpenKey]);

  const scopeKey = leadId ? `lead:${leadId}` : listingId ? `listing:${listingId}` : 'none';

  const { data: timeline, isLoading } = useQuery({
    queryKey: ['smart-timeline', workspaceScope, scopeKey],
    enabled: !!workspaceScope && !!(leadId || listingId),
    staleTime: 15_000,
    // Keeps signature badges (pending → signed) current without a page refresh.
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,

    queryFn: async () => {
      const out: TimelineEvent[] = [];

      const activityFilter = leadId
        ? `thread_key.eq.lead:${leadId},metadata->>lead_id.eq.${leadId}`
        : `thread_key.eq.listing:${listingId},metadata->>listing_id.eq.${listingId}`;

      const [activity, msgs, meets, tours, tasks, docs, entity] = await Promise.all([
        readTimelineRows(() => (supabase as any)
          .from('interaction_activity_log')
          .select('id, action_type, platform, content, actor_label, actor_type, created_at, metadata')
          .eq('workspace_owner_id', workspaceScope)
          .or(activityFilter)
          .order('created_at', { ascending: false }), leadId ? undefined : 80),
        leadId
          ? readTimelineRows(() => (supabase as any)
              .from('messages')
              .select('id, content, channel, platform, sender_type, direction, created_at')
              .eq('lead_id', leadId)
              .order('created_at', { ascending: false }), leadId ? undefined : 60)
          : Promise.resolve({ data: [] }),
        leadId
          ? readTimelineRows(() => (supabase as any)
              .from('meetings')
              .select('id, title, description, starts_at, status, location')
              .eq('lead_id', leadId)
              .order('starts_at', { ascending: false }), leadId ? undefined : 30)
          : Promise.resolve({ data: [] }),
        listingId
          ? readTimelineRows(() => (supabase as any)
              .from('property_tours')
              .select('id, client_name, notes, scheduled_at, status')
              .eq('listing_id', listingId)
              .order('scheduled_at', { ascending: false }), leadId ? undefined : 30)
          : Promise.resolve({ data: [] }),
        readTimelineRows(() => (supabase as any)
          .from('scheduled_items')
          .select('id, title, content, status, scheduled_for, item_type, metadata')
          .or(leadId ? `metadata->>lead_id.eq.${leadId}` : `metadata->>listing_id.eq.${listingId}`)
          .order('scheduled_for', { ascending: false }), leadId ? undefined : 40),
        leadId
          ? readTimelineRows(() => (supabase as any)
              .from('closing_documents')
              .select('id, title, template_key, status, created_at, sent_at, signed_at, viewed_at')
              .eq('lead_id', leadId)
              .order('created_at', { ascending: false }), leadId ? undefined : 30)
          : Promise.resolve({ data: [] }),
        leadId ? supabase.from('leads').select('created_at,preferences,gender,full_name,profile_picture_url').eq('id',leadId).maybeSingle() : supabase.from('listings').select('created_at,source').eq('id',listingId ?? '').maybeSingle(),
      ]);

      if (entity.error) throw entity.error;
      const entityRow = entity.data as Record<string, unknown> | null;
      const female = !!leadId && resolveLeadGender({ gender: typeof entityRow?.['gender'] === 'string' ? entityRow['gender'] : null }) === 'female';
      if (entity.data?.created_at) {
        const row = entity.data as Record<string, unknown>;
        const prefs = row['preferences'] as Record<string, unknown> | null;
        const raw = String(prefs?.['source'] ?? prefs?.['lead_source'] ?? row['source'] ?? 'manual').toLowerCase();
        const sources: Record<string,string> = { manual:'ידנית',whatsapp:'וואטסאפ',facebook:'פייסבוק',instagram:'אינסטגרם',yad2:'יד2',homely:'הומלי',email:'אימייל',phone:'טלפון',form:'טופס',import:'ייבוא',sms:'SMS' };
        out.push({ id:`created-${leadId ?? listingId}`,kind:'system',label:female ? 'נוספה למערכת' : 'נוסף למערכת',detail:sources[raw] ?? raw,at:String(row['created_at']) });
      }

      // Digital-signature documents are rendered from the document table itself,
      // so the badge always reflects the live status (pending → signed).
      const signatureDocIds = new Set<string>();
      for (const r of (docs?.data ?? []) as any[]) {
        signatureDocIds.add(String(r.id));
        const signed = String(r.status ?? '') === 'signed' || !!r.signed_at;
        out.push({
          id: `doc-${r.id}`,
          kind: 'signature',
          label: `חתימה דיגיטלית · ${r.title ?? ''}`,
          detail: signed
            ? 'המסמך נחתם דיגיטלית על ידי הליד.'
            : r.viewed_at
              ? 'המסמך נשלח ונצפה, ממתין לחתימה.'
              : 'המסמך נשלח לחתימה דיגיטלית בוואטסאפ.',
          at: asDate(r.signed_at ?? r.sent_at ?? r.created_at),
          signatureStatus: signed ? 'signed' : 'pending',
        });
      }

      for (const r of (activity?.data ?? []) as any[]) {
        if (r.action_type === CRM_IMPORT_TASK) {
          out.push({ id: `act-${r.id}`, kind: 'task', label: importedTaskTitle(r),
            detail: String(r.content ?? ''), at: asDate(importedTaskDueAt(r) ?? r.created_at),
            channel: r.platform ?? 'crm', taskStatus: importedTaskStatus(r),
            actionGuidance: importedTaskAction(r) ?? 'יש לעיין במשימה ולבצע את הפעולה הנדרשת.',
          });
          continue;
        }
        const meta = (r.metadata ?? {}) as any;
        // Skip signature log rows we already render from closing_documents.
        if (
          (r.action_type === 'signature_request' || r.action_type === 'signature_signed') &&
          signatureDocIds.has(String(meta.document_id ?? ''))
        ) continue;

        const isSignature = String(r.action_type ?? '').startsWith('signature');
        const kind: any = isSignature ? 'signature' : (meta.note_category
          ?? (r.action_type === 'note' ? 'note' : r.platform === 'phone' ? 'call' : r.action_type === 'interaction' ? 'message' : 'system'));
        out.push({
          id: `act-${r.id}`,
          kind,
          label: isSignature
            ? `חתימה דיגיטלית · ${meta.document_title ?? ''}`
            : r.action_type === 'note'
              ? `הערה · ${NOTE_CATEGORY_LABEL[(meta.note_category as NoteCategory) ?? 'note']}`
              : `${r.action_type === 'interaction' ? 'אינטראקציה' : 'פעילות'} · ${r.platform}`,
          detail: String(r.content ?? ''),
          at: asDate(r.created_at),
          channel: r.platform ?? 'internal',
          ...(r.action_type === CRM_IMPORT_ACTIVITY ? {
            messageTarget: timelineMessageTarget(String(r.id), true),
            actionGuidance: importedActivityNextAction(r),
          } : {}),
          actor: r.actor_label ?? (r.actor_type === 'ai' ? 'AI' : null),
          ...(isSignature
            ? { signatureStatus: meta.signature_status === 'signed' ? 'signed' as const : 'pending' as const }
            : {}),
        });

      }

      for (const r of (msgs?.data ?? []) as any[]) {
        out.push({
          id: `msg-${r.id}`,
          channel: r.channel ?? r.platform ?? 'whatsapp',
          messageTarget: timelineMessageTarget(String(r.id)),
          kind: 'message',
          label: `${r.sender_type === 'voter' || r.direction === 'inbound' ? female ? 'הודעה מהלקוחה' : 'הודעה מהלקוח' : 'הודעה יוצאת'} · ${r.channel ?? r.platform ?? ''}`,
          detail: String(r.content ?? ''),
          at: asDate(r.created_at),
        });
      }

      for (const r of (meets?.data ?? []) as any[]) {
        out.push({
          id: `meet-${r.id}`,
          kind: 'meeting',
          label: `פגישה · ${r.status ?? ''}`,
          detail: [r.title, r.location, r.description].filter(Boolean).join(' · '),
          at: asDate(r.starts_at),
        });
      }

      for (const r of (tours?.data ?? []) as any[]) {
        out.push({
          id: `tour-${r.id}`,
          kind: 'showing',
          label: `סיור בנכס · ${r.status ?? ''}`,
          detail: [r.client_name, r.notes].filter(Boolean).join(' · '),
          at: asDate(r.scheduled_at),
        });
      }

      for (const r of (tasks?.data ?? []) as any[]) {
        if (String(r.item_type ?? '') === 'social_post') continue;
        out.push({
          id: `task-${r.id}`,
          taskStatus: String(r.status ?? 'pending'),
          actionGuidance: String(r.metadata?.next_action ?? r.metadata?.action_type ?? r.title ?? 'יש לעיין במשימה ולבצע את הפעולה הנדרשת.'),
          kind: 'task',
          label: `משימה · ${r.status ?? ''}`,
          detail: [r.title, r.content].filter(Boolean).join(' · '),
          at: asDate(r.scheduled_for),
        });
      }

      return { events: timelineEvents(out), identity: {
        name: typeof entityRow?.full_name === 'string' ? entityRow.full_name : 'ללא שם',
        avatarUrl: typeof entityRow?.profile_picture_url === 'string' ? entityRow.profile_picture_url : null,
      } };
    },
  });

  const suggestion: SuggestedAction | null = useMemo(
    () => (dismissedSuggestion ? null : extractNoteAction(note)),
    [note, dismissedSuggestion],
  );

  const effectiveCategory: NoteCategory = autoCategory && note.trim() ? detectNoteCategory(note) : category;

  const saveNote = useMutation({
    mutationFn: async (opts: { createTask: boolean }) => {
      const body = note.trim();
      if (!body) throw new Error('הערה ריקה');
      const { error } = await (supabase as any).from('interaction_activity_log').insert({
        user_id: user!.id,
        thread_key: scopeKey,
        platform: 'internal',
        action_type: 'note',
        actor_type: 'human',
        actor_id: user!.id,
        actor_label: 'סוכן',
        content: body,
        metadata: {
          lead_id: leadId ?? null,
          listing_id: listingId ?? null,
          note_category: effectiveCategory,
          source: 'smart_timeline',
        },
      });
      if (error) throw error;

      if (opts.createTask && suggestion) {
        const { error: taskErr } = await (supabase as any).from('scheduled_items').insert({
          user_id: user!.id,
          title: suggestion.title,
          content: body,
          item_type: 'task',
          channel: 'internal',
          status: 'pending',
          scheduled_for: suggestion.dueAt.toISOString(),
          metadata: {
            lead_id: leadId ?? null,
            listing_id: listingId ?? null,
            action_type: 'follow_up',
            priority: 'medium',
            source: 'smart_note_extraction',
          },
        });
        if (taskErr) throw taskErr;
      }

      if (leadId) {
        await (supabase as any).from('leads').update({ last_interaction_at: new Date().toISOString() }).eq('id', leadId);
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.createTask ? 'ההערה נשמרה ונוצרה משימת מעקב' : 'ההערה נשמרה');
      setNote('');
      setDismissedSuggestion(false);
      queryClient.invalidateQueries({ queryKey: ['smart-timeline', workspaceScope, scopeKey] });
      queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
    },
    onError: (e: any) => toast.error(e?.message ?? 'שמירת ההערה נכשלה'),
  });

  const events = timeline?.events ?? [];
  const filtered = timelineEvents(events, { channel: channelFilter, kind: kindFilter });
  const visible = filtered.slice(0, limit);
  const recent = recentTimelineEvents(events);
  const summary = recent[rotation % Math.max(1, recent.length)];
  const channels = [...new Set(events.flatMap(event => event.channel ? [event.channel] : []))];
  const kinds = [...new Set(events.map(event => event.kind))];
  useEffect(() => {
    setRotation(0);
    setLimit(20);
    setChannelFilter('');
    setKindFilter('');
  }, [scopeKey, workspaceScope]);
  useEffect(() => {
    if (!shouldRotateTimeline(recent.length, timelineOpen, hovered || focused, !!reducedMotion)) return;
    const timer = window.setInterval(() => setRotation(value => value + 1), TIMELINE_ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [recent.length, timelineOpen, hovered, focused, reducedMotion, scopeKey, workspaceScope]);
  const openMessage = (event: TimelineEvent) => {
    if (!leadId) return;
    const url = timelineInboxUrl(leadId, event);
    if (url) navigate(url, { state: buildClientChatNavigation({
      leadId, name: timeline?.identity.name ?? 'ללא שם', avatarUrl: timeline?.identity.avatarUrl,
      returnTo: location.pathname + location.search, returnScroll: window.scrollY, profileReturnLeadId: leadId,
    }) });
  };

  return (
    <div className={`flex flex-col gap-4 ${className ?? ''}`} dir="rtl">
      <div className={`rounded-xl border border-border bg-card p-3 ${noteOpen ? 'space-y-3' : ''}`}>
        <button type="button" className="flex w-full items-center justify-between gap-2 text-start" onClick={() => { if (collapsible) { setNoteOpen((value) => !value); setTimelineOpen(false); } }} aria-expanded={noteOpen}>
          <p className="flex items-center gap-2 text-sm font-bold text-foreground">
            <StickyNote className="h-4 w-4 text-primary" /> הערה מהירה
          </p>
          {collapsible && <ChevronDown className={`h-4 w-4 transition-transform ${noteOpen ? 'rotate-180' : ''}`} />}
        </button>
        <AnimatedExpansion open={noteOpen}>
          <div className="flex items-center justify-end gap-2">
            <Select
              value={autoCategory ? 'auto' : category}
              onValueChange={(v) => {
                if (v === 'auto') { setAutoCategory(true); return; }
                setAutoCategory(false);
                setCategory(v as NoteCategory);
              }}
            >
              <SelectTrigger className="h-8 w-[140px] text-xs font-semibold"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">סיווג אוטומטי</SelectItem>
                {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{NOTE_CATEGORY_LABEL[c]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        <Textarea
          value={note}
          onChange={(e) => { setNote(e.target.value); setDismissedSuggestion(false); }}
          rows={3}
          placeholder='מה קרה עכשיו? לדוגמה: "דיברתי בטלפון, לחזור אליו מחר ב-10:00"'
          className="resize-none text-sm"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="text-[11px]">{NOTE_CATEGORY_LABEL[effectiveCategory]}</Badge>
          <span className="text-[11px] text-muted-foreground">{format(new Date(), 'dd/MM/yyyy HH:mm')}</span>
          <Button
            size="sm"
            className="ms-auto font-bold"
            onClick={() => saveNote.mutate({ createTask: false })}
            disabled={!note.trim() || saveNote.isPending}
          >
            {saveNote.isPending ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <Plus className="me-1.5 h-4 w-4" />}
            שמור הערה
          </Button>
        </div>

        {suggestion && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" /> זוהתה משימת מעקב
            </p>
            <p className="text-sm font-semibold text-foreground">{suggestion.title}</p>
            <p className="text-[11px] text-muted-foreground">
              מועד מוצע: {format(suggestion.dueAt, 'dd/MM/yyyy HH:mm')} · {suggestion.reason}
            </p>
            <div className="flex items-center gap-2">
              <Button size="sm" className="text-xs font-bold" onClick={() => saveNote.mutate({ createTask: true })} disabled={saveNote.isPending}>
                שמור + צור משימה
              </Button>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setDismissedSuggestion(true)}>
                <X className="me-1 h-3.5 w-3.5" /> התעלם
              </Button>
            </div>
          </div>
        )}
        </AnimatedExpansion>
      </div>

      <div className="order-first rounded-xl border border-border bg-card p-3"
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
        <button type="button" className={`flex w-full items-center gap-2 text-start text-lg font-bold ${timelineOpen ? 'mb-3' : ''}`} onClick={() => { setTimelineOpen((value) => !value); if (collapsible) setNoteOpen(false); }} aria-expanded={timelineOpen}>
          <Clock className="h-5 w-5" /> {title}
          <Badge variant="outline" className="text-sm ms-auto">{events.length} אירועים</Badge>
          <ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${timelineOpen ? 'rotate-180' : ''}`} />
        </button>

        {!timelineOpen && <button type="button" className="mt-3 flex w-full items-center gap-3 rounded-lg bg-muted/40 p-4 text-start focus-visible:outline focus-visible:outline-ring" onClick={() => { setTimelineOpen(true); if (collapsible) setNoteOpen(false); }} aria-expanded={false} aria-label="הרחבת ציר הזמן">
          {summary ? <><EventIcon event={summary} /><span className="min-w-0 flex-1"><span className="block text-xl font-bold">{summary.label}</span><span className="mt-1 block line-clamp-2 text-lg text-foreground/80">{summary.detail || '—'}</span><span className="mt-2 block text-base font-medium text-muted-foreground">{format(new Date(summary.at), 'dd/MM/yyyy HH:mm')} · {recent.length > 1 ? `${rotation % recent.length + 1}/${recent.length}` : 'פעילות אחרונה'}</span></span></> : <span className="text-base text-muted-foreground">{isLoading ? 'טוען פעילות…' : 'אין אירועים מתועדים'}</span>}
        </button>}
        <AnimatedExpansion open={timelineOpen} autoReveal={false}>
        <div className="mb-4 space-y-2">
          <div className="flex flex-wrap gap-2" role="group" aria-label="סינון לפי ערוץ">
            {['', ...channels].map(channel => <Button key={channel} size="sm" className="text-base" variant={channelFilter === channel ? 'default' : 'outline'} aria-pressed={channelFilter === channel} onClick={() => { setChannelFilter(channel); setLimit(20); }}>{CHANNEL_LABEL[channel] ?? (channel || 'כל הערוצים')}</Button>)}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="סינון לפי סוג פעילות">
            {['', ...kinds].map(kind => <Button key={kind} size="sm" className="text-base" variant={kindFilter === kind ? 'default' : 'outline'} aria-pressed={kindFilter === kind} onClick={() => { setKindFilter(kind); setLimit(20); }}>{KIND_LABEL[kind] ?? 'כל הפעילויות'}</Button>)}
          </div>
        </div>
        {isLoading && (
          <div className="flex justify-center py-6 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
        )}
        {!isLoading && filtered.length === 0 && (
          <p className="py-4 text-center text-base text-muted-foreground">אין אירועים מתועדים</p>
        )}

        <div className="space-y-0">
          {visible.map((evt, idx) => {
            return (
              <div key={evt.id}>
                {(idx === 0 || isOpenTimelineTask(evt) !== isOpenTimelineTask(visible[idx - 1])) && <h3 className="mb-3 text-xl font-bold">{isOpenTimelineTask(evt) ? 'משימות פתוחות · מה לעשות עכשיו' : 'היסטוריית פעילות'}</h3>}
                <div className="flex gap-3">
                <div className="flex flex-col items-center">
                  <EventIcon event={evt} />
                  {idx < visible.length - 1 && <div className="mt-1 w-px flex-1 bg-border" />}
                </div>
                <div className="min-w-0 flex-1 pb-4">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold">{evt.label}</span>
                    {evt.taskStatus && <Badge variant="outline" className="text-sm">{evt.taskStatus}</Badge>}
                    {evt.actor && <span className="text-sm text-muted-foreground">· {evt.actor}</span>}
                    {evt.signatureStatus && (
                      <Badge
                        variant="outline"
                        className={`text-sm ${evt.signatureStatus === 'signed'
                          ? 'border-success/30 bg-success/10 text-success'
                          : 'border-warning/30 bg-warning/10 text-warning'}`}
                      >
                        {evt.signatureStatus === 'signed' ? 'נחתם' : 'ממתין לחתימה'}
                      </Badge>
                    )}

                    <span className="text-base font-medium text-muted-foreground ms-auto">
                      {format(new Date(evt.at), 'dd/MM/yyyy HH:mm')}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-lg leading-8 text-foreground/80">{evt.detail || '—'}</p>
                  {evt.actionGuidance && <p className="mt-2 rounded-lg bg-primary/5 p-3 text-lg font-semibold text-primary">הפעולה הבאה: {evt.actionGuidance}</p>}
                  {leadId && evt.messageTarget && <Button type="button" variant="link" className="h-auto px-0 py-2 text-base" onClick={() => openMessage(evt)}>פתיחה בשיחה</Button>}
                </div>
              </div>
              </div>
            );
          })}
        </div>

        {filtered.length > limit && (
          <Button variant="outline" size="sm" className="w-full text-base" onClick={() => setLimit((l) => l + 30)}>
            הצג עוד {filtered.length - limit} אירועים
          </Button>
        )}
        </AnimatedExpansion>
      </div>
    </div>
  );
}
