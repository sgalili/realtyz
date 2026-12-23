// Buyers / sellers pages as cards, in the same layout as the Super Admin users list: a folded card with the photo,
// name, heat and the last message with the client, opening in place to the full message and the action buttons.
// Everything here reads with the broker's own permissions (RLS): only the current workspace's clients show.
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronDown, IdCard, Phone } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import VoterAvatar from '@/components/VoterAvatar';
import { TemperatureGauge, stagePosition, temperatureColor } from '@/components/leads/TemperatureGauge';
import { WhatsAppTicks } from '@/components/inbox/WhatsAppTicks';
import { BrandIcon } from '@/components/BrandIcon';
import { TaskBellIcon } from '@/components/tasks/TaskBellIcon';
import SmartTimelineCard from '@/components/SmartTimelineCard';
import { formatPhoneDisplay, isValidIsraeliPhone } from '@/lib/formatPhone';
import { useNavigate } from '@/lib/router-compat';
import { cn } from '@/lib/utils';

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
  extra?: ReactNode;
};

type LastMessage = { lead_id: string; content: string | null; direction: string | null; channel: string | null; created_at: string; status: string | null };

/** The last message with each client: one call for the whole visible page. */
function useLastMessages(ids: string[]) {
  return useQuery({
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

export function ClientCardsList({ leads, selectMode, selectedIds, pressHandlers, onCaptureClick, onOpen, onOpenTask, onToggle }: {
  leads: ClientCardLead[];
  selectMode: boolean;
  selectedIds: Set<string>;
  /** Long press to start selecting, as in the table. */
  pressHandlers: (id: string) => Record<string, unknown>;
  /** True when the click was taken by a long press or a selection. */
  onCaptureClick: (id: string) => boolean;
  onOpen: (id: string) => void;
  onOpenTask: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<string | null>(null);
  const [activityId, setActivityId] = useState<string | null>(null);
  const { data: last = {} } = useLastMessages(leads.map(l => l.id));
  const { data: nextTasks = {} } = useNextTasks(leads.map(l => l.id));
  const iconBtn = 'inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-muted';

  return <ul className="space-y-2" dir="rtl" aria-label="לקוחות">
    {leads.map(lead => {
      const open = openId === lead.id;
      const picked = selectMode && selectedIds.has(lead.id);
      const msg = last[lead.id];
      const fromClient = msg?.direction === 'inbound';
      const author = msg ? (fromClient ? firstName(lead.name) : msg.channel === 'rita' ? 'ריטה' : 'אני') : '';
      const phoneOk = isValidIsraeliPhone(lead.phone);
      return <li key={lead.id} data-lead-row={lead.id} aria-selected={selectMode ? picked : undefined}
        className={cn('overflow-clip rounded-xl border bg-card transition-colors', picked ? 'border-primary bg-primary/5' : 'border-border')}>
        <div role="button" tabIndex={0} aria-expanded={open} {...pressHandlers(lead.id)}
          onClickCapture={event => { if (onCaptureClick(lead.id)) { event.stopPropagation(); event.preventDefault(); } }}
          onClick={() => { if (selectMode) { onToggle(lead.id); return; } setOpenId(open ? null : lead.id); }}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (selectMode) onToggle(lead.id); else setOpenId(open ? null : lead.id); } }}
          className={cn('flex cursor-pointer select-none items-start gap-3 p-3 [-webkit-touch-callout:none]', open && 'sticky top-0 z-10 rounded-t-xl bg-card')}>
          <VoterAvatar fullName={lead.name} profilePictureUrl={lead.photo} className="h-11 w-11 shrink-0" textClassName="text-sm" />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-base font-bold" style={{ color: temperatureColor(stagePosition(lead.stage, lead.score)) }}>{lead.name || 'ללא שם'}</span>
              {lead.kind && <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[11px]', lead.kind.cls)}>{lead.kind.label}</span>}
              <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">{msg ? when(msg.created_at) : ''}</span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {phoneOk && <span dir="ltr">{formatPhoneDisplay(lead.phone)}</span>}
              {lead.city && <span>{lead.city}</span>}
              {lead.activities ? <span>{lead.activities.toLocaleString('he-IL')} פעילויות</span> : null}
            </span>
            {msg?.content
              ? <span className={cn('mt-1 flex items-start gap-1 text-sm leading-6', fromClient ? 'text-primary' : 'text-foreground/80')}>
                  {!fromClient && msg.channel !== 'rita' && <WhatsAppTicks status={tickStatus(msg.status)} />}
                  <span className={cn('min-w-0 whitespace-pre-line break-words', !open && 'line-clamp-3')}><b className="font-semibold">{author}: </b>{msg.content}</span>
                </span>
              : <span className="mt-1 block text-sm text-muted-foreground">אין עדיין הודעות</span>}
            {nextTasks[lead.id] && (() => { const task = nextTasks[lead.id]!; const late = new Date(task.at).getTime() < Date.now(); return <span role="button" tabIndex={0} title="פתיחת המטלה בכרטיס הלקוח"
              onClick={event => { if (selectMode) return; event.stopPropagation(); onOpenTask(lead.id); }}
              onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); onOpenTask(lead.id); } }}
              className={cn('mt-1.5 flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs', late ? 'border-red-300 bg-red-50 text-red-700' : 'border-[#7c3aed]/25 bg-[#7c3aed]/5 text-[#5b21b6]')}>
              <TaskBellIcon className="h-4 w-4 shrink-0 text-[#7c3aed]" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate">{task.text}</span>
              <span className="shrink-0 tabular-nums">{late ? 'באיחור, ' : ''}{taskWhen(task.at)}</span>
            </span>; })()}
            {lead.extra}
          </span>
          <span className="flex shrink-0 flex-col items-center gap-1">
            <span title={`${lead.stage} · ציון חום ${lead.score}/100`}><TemperatureGauge stage={lead.stage} score={lead.score} /></span>
            <span className="text-[11px] font-medium leading-none text-muted-foreground">{lead.stage.replace(/^ליד /, '')}</span>
            <ChevronDown aria-hidden="true" className={cn('h-5 w-5 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </span>
        </div>
        {open && <div className="space-y-3 border-t border-border px-3 pb-3 pt-2">
          <div role="toolbar" aria-label={`פעולות עבור ${lead.name}`} className="flex flex-wrap items-center justify-center gap-1.5">
            <button type="button" className={iconBtn} title="כרטיס הלקוח" aria-label={`פתיחת הכרטיס של ${lead.name}`} onClick={() => onOpen(lead.id)}><IdCard className="h-[22px] w-[22px] text-primary" strokeWidth={1.8} /></button>
            {phoneOk && <button type="button" className={iconBtn} title="צ׳אט וואטסאפ" aria-label={`צ׳אט וואטסאפ עם ${lead.name}`} onClick={() => navigate(`/inbox?lead=${encodeURIComponent(lead.id)}&channel=whatsapp`)}><BrandIcon name="whatsapp" className="h-[22px] w-[22px]" /></button>}
            {phoneOk && <a className={iconBtn} href={`tel:${String(lead.phone).replace(/\D/g, '')}`} title="חיוג" aria-label={`חיוג אל ${lead.name}`}><Phone className="h-[22px] w-[22px] text-[#0b3982]" strokeWidth={1.8} /></a>}
            <button type="button" className={iconBtn} title="מטלה חדשה" aria-label={`מטלה חדשה ל${lead.name}`} onClick={() => onOpenTask(lead.id)}><TaskBellIcon className="h-[22px] w-[22px] text-[#7c3aed]" strokeWidth={1.8} /></button>
            <button type="button" className={cn(iconBtn, activityId === lead.id && 'bg-red-600/10')} title="פעילות אחרונה" aria-label={`הפעילות של ${lead.name}`} aria-expanded={activityId === lead.id} onClick={() => setActivityId(activityId === lead.id ? null : lead.id)}><Activity className="h-[22px] w-[22px] text-red-600" strokeWidth={1.8} /></button>
          </div>
          {activityId === lead.id && <SmartTimelineCard leadId={lead.id} title="פעילות אחרונה" />}
        </div>}
      </li>;
    })}
  </ul>;
}
