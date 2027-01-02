// Buyers / sellers pages as cards, in the same layout as the Super Admin users list: a folded card with the photo,
// name, heat and the last message with the client, opening in place to the full message and the action buttons.
// Everything here reads with the broker's own permissions (RLS): only the current workspace's clients show.
import { labelsBottom, lockPageScroll, pinUnderLabels } from '@/lib/stickyLabels';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Phone } from 'lucide-react';
import { BrandIcon } from '@/components/BrandIcon';
import { ToolCountBadge } from '@/components/tasks/TaskBellIcon';
import { useClientWhatsAppMessageCount } from '@/hooks/useClientToolBadges';
import { supabase } from '@/integrations/supabase/client';
import VoterAvatar from '@/components/VoterAvatar';
import { TemperatureRing, stagePosition, temperatureColor } from '@/components/leads/TemperatureGauge';
import { LeadRitaModeBadge } from '@/components/inbox/LeadRitaModeBadge';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import { formatPhoneDisplay, isValidIsraeliPhone } from '@/lib/formatPhone';
import { cn } from '@/lib/utils';
import { isWaPlaceholder, waMessageImage, waMessageText } from '@/lib/waMessagePreview';
import { ChatImageThumb } from '@/components/inbox/MediaMessage';

export type ClientCardLead = {
  id: string;
  name: string;
  phone: string | null;
  city: string | null;
  photo: string | null;
  kind: { label: string; cls: string } | null;
  stage: string;
  score: number;
  activities?: number;
  ritaMode?: string | null;
  autopilot?: boolean | null;
  extra?: ReactNode;
};

type LastMessage = { lead_id: string; content: string | null; direction: string | null; channel: string | null; created_at: string; status: string | null; raw?: Record<string, any> | null; meta?: Record<string, any> | null; byRita?: boolean };

/** Every last message read so far: a card never loses its line while a new page or a refresh is loading. */
const lastMessageCache: Record<string, LastMessage> = {};
/** The last message with each client: one call for the whole visible page. */
function useLastMessages(ids: string[]) {
  const query = useQueryLastMessages(ids);
  if (query.data) Object.assign(lastMessageCache, query.data);
  const merged: Record<string, LastMessage> = {};
  for (const id of ids) { const m = query.data?.[id] ?? lastMessageCache[id]; if (m) merged[id] = m; }
  return { ...query, data: merged };
}
function useQueryLastMessages(ids: string[]) {
  return useQuery({
    placeholderData: previous => previous,
    queryKey: ['leads-last-message', ids],
    enabled: ids.length > 0,
    staleTime: 20_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const out: Record<string, LastMessage> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await (supabase.rpc as any)('leads_last_message', { _lead_ids: ids.slice(i, i + 200) });
        if (error) throw error;
        for (const row of (data ?? []) as LastMessage[]) out[row.lead_id] = row;
      }
      // Messages with no text of their own (an image, a reaction, a contact): read what they really were.
      // Our own messages: whether Rita wrote them, so the card signs them "ריטה" and not "אני".
      const bare = Object.values(out).filter(m => m.channel !== 'rita' && (isWaPlaceholder(m.content) || m.direction === 'outbound')).map(m => m.lead_id);
      for (let i = 0; i < bare.length; i += 100) {
        const { data } = await (supabase as any).from('messages').select('lead_id,created_at,content,metadata,sender_type')
          .in('lead_id', bare.slice(i, i + 100)).order('created_at', { ascending: false }).limit(400);
        for (const r of (data ?? []) as { lead_id: string; created_at: string; content: string | null; metadata: Record<string, any> | null; sender_type: string | null }[]) {
          const m = out[r.lead_id];
          if (m && !m.raw && r.content === m.content && Math.abs(new Date(r.created_at).getTime() - new Date(m.created_at).getTime()) < 1000) { m.raw = r.metadata?.raw ?? {}; m.meta = r.metadata ?? {}; m.byRita = r.sender_type === 'ai'; }
        }
      }
      return out;
    },
  });
}

type NextTask = { id: string; text: string; at: string };
/** Each client's nearest open task, for the pinned strip: one call for the whole visible page (RLS keeps it to the workspace). */
function useNextTasks(ids: string[]) {
  return useQuery({
    queryKey: ['leads-next-task', ids],
    enabled: ids.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const out: Record<string, NextTask> = {};
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await (supabase as any).from('scheduled_items').select('id,title,content,scheduled_for,metadata')
          .eq('item_type', 'task').eq('status', 'pending').in('metadata->>lead_id', ids.slice(i, i + 150))
          .order('scheduled_for', { ascending: true }).limit(1000);
        if (error) throw error;
        for (const r of (data ?? []) as { id: string; title: string | null; content: string | null; scheduled_for: string; metadata: { lead_id?: string } | null }[]) {
          const lead = r.metadata?.lead_id; const text = (r.title || r.content || '').trim();
          if (lead && text && !out[lead]) out[lead] = { id: r.id, text, at: r.scheduled_for };
        }
      }
      return out;
    },
  });
}

type LastActivity = { lead_id: string; kind: string; content: string; created_at: string };
/** The latest non-message activity per client (task, meeting, logged action), for the card's activity line. */
function useLastActivities(ids: string[]) {
  return useQuery({
    queryKey: ['leads-last-activity', ids],
    enabled: ids.length > 0,
    staleTime: 20_000,
    queryFn: async () => {
      const out: Record<string, LastActivity> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await (supabase.rpc as any)('leads_last_activity', { _lead_ids: ids.slice(i, i + 200) });
        if (error) throw error;
        for (const row of (data ?? []) as LastActivity[]) out[row.lead_id] = row;
      }
      return out;
    },
  });
}

/** Every message that came in from the client reads in blue. */
const INBOUND_BLUE = 'hsl(214 90% 48%)';
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'הלקוח';
function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (days <= 0) return time;
  if (days === 1) return `אתמול ${time}`;
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}
/** When a task is due: today / tomorrow by the hour, otherwise the date. */
function taskWhen(iso: string) {
  const d = new Date(iso);
  const days = Math.round((new Date(d.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (days === 0) return `היום ${time}`;
  if (days === 1) return `מחר ${time}`;
  if (days === -1) return `אתמול ${time}`;
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}
const tickStatus = (s: string | null) => (s === 'read' || s === 'delivered' || s === 'failed' ? s : 'sent') as 'read' | 'delivered' | 'failed' | 'sent';

/** Only the WhatsApp messages with the client, as a red bubble on the green WhatsApp button. */
function MessageCountBadge({ leadId }: { leadId: string }) {
  // Only WhatsApp: the chats in every channel are counted on the blue chats button in the open card.
  const { data = 0 } = useClientWhatsAppMessageCount(leadId);
  return data > 0 ? <ToolCountBadge count={data} /> : null;
}

export function ClientCardsList({ leads, selectMode, selectedIds, pressHandlers, onCaptureClick, onToggle, renderTools, onOpenCard, onOpenChange }: {
  leads: ClientCardLead[];
  selectMode: boolean;
  selectedIds: Set<string>;
  /** Long press to start selecting, as in the table. */
  pressHandlers: (id: string) => Record<string, unknown>;
  /** True when the click was taken by a long press or a selection. */
  onCaptureClick: (id: string) => boolean;
  /** The expanded card's tools row and its panels (the client card's own tools). */
  renderTools: (id: string, openOn?: 'task' | 'activity' | 'whatsapp') => ReactNode;
  /** Told whether one card is open (the page hides its add button meanwhile). */
  onOpenChange?: (open: boolean) => void;
  /** The photo opens the client's full card. */
  onOpenCard: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { onOpenChange?.(!!openId); }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  // The pinned task strip opens the card with its tasks panel already open (a fresh mount each time).
  const [taskOpen, setTaskOpen] = useState<{ id: string; n: number; panel: 'task' | 'activity' | 'whatsapp' } | null>(null);
  const openOnPanel = (id: string, panel: 'task' | 'activity' | 'whatsapp') => { setOpenId(id); setTaskOpen(current => ({ id, panel, n: (current?.n ?? 0) + 1 })); };
  const openOnTask = (id: string) => openOnPanel(id, 'task');
  // The open card's head stays pinned and its tools row pins right under it, so the tools never slide out of view.
  const headRef = useRef<HTMLDivElement | null>(null);
  const [, setHeadH] = useState(0);
  // The site header and the blue hero never fade: the white shade starts under the hero.
  const [shadeTop, setShadeTop] = useState(0);
  const [cardMax, setCardMax] = useState<number | null>(null);
  useEffect(() => {
    if (!openId) return;
    // The labels and the hero never fade: the white shade starts under them.
    const top = () => setShadeTop(Math.max(0, labelsBottom()));
    // The open card pins right under the labels; then the page stops and only the card's content scrolls until it folds.
    const fit = () => { const li = document.querySelector(`[data-lead-row="${openId}"]`); if (li) setCardMax(Math.max(240, Math.round(window.innerHeight - li.getBoundingClientRect().top - 12))); };
    let unlock: (() => void) | null = null;
    const li = document.querySelector(`[data-lead-row="${openId}"]`);
    const scroller = li ? pinUnderLabels(li) : null;
    const t = window.setTimeout(() => { top(); fit(); if (scroller) unlock = lockPageScroll(scroller); }, 450);
    top();
    return () => { window.clearTimeout(t); setCardMax(null); unlock?.(); };
  }, [openId]);
  useEffect(() => {
    const el = headRef.current;
    if (!el || !openId) return;
    const measure = () => setHeadH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [openId]);
  const { data: last = {} } = useLastMessages(leads.map(l => l.id));
  const { data: nextTasks = {} } = useNextTasks(leads.map(l => l.id));
  const { data: activities = {} } = useLastActivities(leads.map(l => l.id));

  return <>
  {/* While a card is open everything behind it fades to white; a tap there folds the card. */}
  {openId && <div aria-hidden="true" className="fixed inset-x-0 bottom-0 z-20 bg-white/90 dark:bg-background/90" style={{ top: shadeTop }} onClick={() => setOpenId(null)} />}
  <ul className="space-y-2" dir="rtl" aria-label="לקוחות">
    {leads.map(lead => {
      const open = openId === lead.id;
      const picked = selectMode && selectedIds.has(lead.id);
      const msg = last[lead.id];
      const fromClient = msg?.direction === 'inbound';
      const author = msg ? (fromClient ? firstName(lead.name) : msg.channel === 'rita' || msg.byRita ? 'ריטה' : 'אני') : '';
      const msgText = msg ? waMessageText(msg.content, msg.raw) : '';
      const msgImage = msg?.raw ? waMessageImage(msg.raw, msg.meta) : null;
      const viaWhatsApp = msg?.channel === 'whatsapp';
      const phoneOk = isValidIsraeliPhone(lead.phone);
      const act = activities[lead.id];
      return <li key={lead.id} data-lead-row={lead.id} aria-selected={selectMode ? picked : undefined} style={open ? { ['--card-head-h' as string]: '0px', ...(cardMax ? { maxHeight: cardMax } : {}) } : undefined}
        className={cn('overflow-clip rounded-xl border bg-card transition-colors', picked ? 'border-primary bg-primary/5' : 'border-border', open && 'relative z-30 flex max-h-[calc(100dvh-140px)] flex-col shadow-lg')}>
        <div ref={open ? headRef : undefined} role="button" tabIndex={0} aria-expanded={open} {...pressHandlers(lead.id)}
          onClickCapture={event => { if (onCaptureClick(lead.id)) { event.stopPropagation(); event.preventDefault(); } }}
          onClick={() => { if (selectMode) { onToggle(lead.id); return; } setOpenId(open ? null : lead.id); }}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (selectMode) onToggle(lead.id); else setOpenId(open ? null : lead.id); } }}
          className={cn('relative flex cursor-pointer select-none items-start gap-3 p-3 [-webkit-touch-callout:none]', open && 'shrink-0 rounded-t-xl bg-card')}>
          <span role="link" tabIndex={-1} title="כרטיס הלקוח" aria-label={`הכרטיס של ${lead.name || 'הלקוח'}`} className="shrink-0" onClick={event => { if (selectMode) return; event.stopPropagation(); onOpenCard(lead.id); }}>
            <span title={`${lead.stage} · ציון חום ${lead.score}/100`} className="mt-2 block"><TemperatureRing stage={lead.stage} score={lead.score}><VoterAvatar fullName={lead.name} profilePictureUrl={lead.photo} className="h-11 w-11" textClassName="text-sm" /></TemperatureRing></span>
            {/* The image of the last message, as a rounded square under the photo. */}
            {msgImage && <ChatImageThumb mediaId={msgImage.mediaId} directUrl={msgImage.directUrl} className="mx-auto mt-2 h-12 w-12 rounded-lg" />}
          </span>
          {/* The text runs to 8px before the fold arrow; only the name row leaves room for Rita, WhatsApp and the receiver. */}
          <span className="min-w-0 flex-1 pl-8">
            <span className="flex min-h-9 min-w-0 items-center gap-2 pl-[84px]">
              <span className="truncate text-base font-bold" style={{ color: temperatureColor(stagePosition(lead.stage, lead.score)) }}>{lead.name || 'ללא שם'}</span>
              {lead.kind && <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[11px]', lead.kind.cls)}>{lead.kind.label}</span>}
            </span>
            {msg && (msgText || msgImage)
              ? <span className={cn('block min-w-0 break-words text-sm leading-6', !open && 'line-clamp-2', !open ? '' : 'whitespace-pre-line')} style={{ color: fromClient ? INBOUND_BLUE : undefined }}>
                  {/* As in WhatsApp: the logo, our delivery ticks, the date and time, then the sender and the text, all on one baseline; the second line runs under them. */}
                  {viaWhatsApp && <BrandIcon name="whatsapp" className="me-1 inline-block h-3.5 w-3.5 align-[-2px] text-[#25D366]" />}
                  {viaWhatsApp && !fromClient && <span className="me-1 inline-block align-[-2px]"><WhatsAppTicks status={tickStatus(msg.status)} /></span>}
                  <span className="me-1.5 text-[12px] text-muted-foreground tabular-nums">{when(msg.created_at)}</span>
                  <b className="font-semibold">{author}: </b>{open ? msgText : msgText.replace(/\s*\n+\s*/g, ' ')}
                </span>
              : null}
            {/* The latest activity: the counter first, then the kind and up to two lines (all of it once the card is open); a tap opens the activity panel. */}
            {act && <span role="button" tabIndex={0} title="הפעילות האחרונה" onClick={event => { if (selectMode || open) return; event.stopPropagation(); openOnPanel(lead.id, 'activity'); }}
              onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); openOnPanel(lead.id, 'activity'); } }}
              className="mt-0.5 block min-w-0 text-xs leading-5 text-muted-foreground hover:text-foreground">
              <span className={cn('block min-w-0 break-words', open ? 'whitespace-pre-line' : 'line-clamp-2')}>
                <span className="me-1.5 text-[12px] tabular-nums">{when(act.created_at)}</span>
                <b className="font-semibold text-foreground">פעילות אחרונה: </b>{open ? act.content : act.content.replace(/\s*\n+\s*/g, ' ')}
              </span>
            </span>}
            {nextTasks[lead.id] && (() => { const task = nextTasks[lead.id]!; const late = new Date(task.at).getTime() < Date.now(); return <span role="button" tabIndex={0} title="פתיחת המטלה בכרטיס הלקוח"
              onClick={event => { if (selectMode) return; event.stopPropagation(); openOnTask(lead.id); }}
              onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); openOnTask(lead.id); } }}
              className={cn('mt-1.5 flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs', late ? 'border-red-300 bg-red-50 text-red-700' : 'border-[#7c3aed]/25 bg-[#7c3aed]/5 text-[#5b21b6]')}>
              <TaskBellIcon className="h-4 w-4 shrink-0 text-[#7c3aed]" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate">{task.text}</span>
              <span className="shrink-0 tabular-nums">{late ? 'באיחור, ' : ''}{taskWhen(task.at)}</span>
            </span>; })()}
            {lead.extra}
          </span>
          {/* Rita's mode for this client (as on the Super Admin cards); the arrow sits under it, or at the bottom when the card runs longer. */}
          <span className="absolute left-3 top-3 flex items-center gap-1.5">
            {/* Rita's mode, then WhatsApp (our chat panel on the card) and the red receiver (dials). */}
            <span onClick={event => { if (selectMode) return; event.stopPropagation(); }}><LeadRitaModeBadge leadId={lead.id} leadName={lead.name} leadMode={lead.ritaMode as never} leadAutopilot={lead.autopilot ?? undefined} iconSize={30} className="h-10 w-10 [&_[data-rita-mode-dot]]:!h-[17px] [&_[data-rita-mode-dot]]:!w-[17px]" /></span>
            {phoneOk && <>
              <button type="button" aria-label={`וואטסאפ ל${lead.name || 'לקוח'}`} title="וואטסאפ" onClick={event => { if (selectMode) return; event.stopPropagation(); openOnPanel(lead.id, 'whatsapp'); }}
                className="relative inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm"><BrandIcon name="whatsapp" className="h-4 w-4" /><MessageCountBadge leadId={lead.id} /></button>
              <a href={`tel:${String(lead.phone ?? '').replace(/[^\d+]/g, '')}`} aria-label={`חיוג ל${lead.name || 'לקוח'}`} title="חיוג" onClick={event => { if (selectMode) { event.preventDefault(); return; } event.stopPropagation(); }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#ef4444] text-white shadow-sm"><Phone className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} /></a>
            </>}
          </span>
          {/* The fold arrow at the bottom, centred under the red receiver. */}
          <ChevronDown aria-hidden="true" className={cn('absolute bottom-3 h-5 w-5 text-muted-foreground transition-transform', phoneOk ? 'left-4' : 'left-[22px]', open && 'rotate-180')} />
        </div>
        {/* The open card keeps its height: its head stays put and only what is inside scrolls (the tools row pins at the top of it). */}
        {open && <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain border-t border-border px-3 pb-4">
          <div key={taskOpen?.id === lead.id ? `t${taskOpen.n}` : 'tools'}>{renderTools(lead.id, taskOpen?.id === lead.id ? taskOpen.panel : undefined)}</div>
        </div>}
      </li>;
    })}
  </ul>
  </>;
}
