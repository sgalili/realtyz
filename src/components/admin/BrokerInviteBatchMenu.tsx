import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bot, Check, CheckCheck, Filter, Layers, Link2, ListChecks, Loader2, LogIn, Mail, MessageCircle, Phone, SendHorizontal, Sparkles, ThumbsDown, ThumbsUp, UserX, X } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { cn } from '@/lib/utils';
import { inviteFunnelReport } from '@/lib/inviteFunnelReport.functions';
import { applyFunnelRecommendations } from '@/lib/inviteFunnelApply.functions';
import { accountReadyCandidates, type AccountReadyCandidate } from '@/lib/accountReadyCandidates.functions';
import { clickFollowupCandidates, loginReminderCandidates, sendLoginReminders } from '@/lib/loginReminder.functions';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useRitaWorkspaceIdentity } from '@/hooks/useRitaWorkspaceIdentity';
import { RitaAvatar } from '@/components/RitaAvatar';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { accountReadyTemplateMessage, readAccountReadyTemplate, readClickFollowupTemplate, registerAccountReadyTemplate, registerClickFollowupTemplate, sendAccountReady, sendClickFollowup } from '@/lib/accountReadyWhatsApp';
import { InviteStackScheduler, InviteWaitingList } from './InviteStackScheduler';
import { batchCandidates, queueStatusLabel, type QueueChannel, type QueueItem } from '@/lib/brokerInviteQueue';
import { usePendingInvitations, useSentBrokers, type ContactBroker } from './BrokerContactQueueCard';

const call = <T,>(body: Record<string, unknown>) => brokerWhatsAppRequest<T>('admin-broker-contact', body);

export function useInviteQueue() {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: ['broker-invite-queue', gate.uid], enabled: gate.enabled, retry: false, refetchOnWindowFocus: false, refetchOnMount: false, staleTime: 5000, refetchInterval: q => q.state.status === 'error' ? false : ((q.state.data as { items: QueueItem[] } | undefined)?.items ?? []).some(i => i.status === 'queued' || i.status === 'waiting_wa' || i.status === 'sending') ? 5000 : 30000, queryFn: () => call<{ items: QueueItem[] }>({ action: 'queue_list' }) });
}

export function BrokerInviteBatchMenu() {
  const qc = useQueryClient();
  const queue = useInviteQueue();
  const pending = usePendingInvitations();
  const [channel, setChannel] = useState<QueueChannel | null>(null);
  const [tracking, setTracking] = useState(false);
  const [funnel, setFunnel] = useState(false);
  // The funnel's chosen range is remembered; the number beside the stack button counts invitations sent in it.
  const [funnelRange, setFunnelRangeState] = useState<FunnelRange[]>(readRanges);
  const setFunnelRange = (r: FunnelRange[]) => { setFunnelRangeState(r); try { localStorage.setItem(FUNNEL_RANGE_KEY, JSON.stringify(r)); } catch { /* storage unavailable */ } };
  const funnelData = useInviteFunnel(funnelRange, true);
  const items = queue.data?.items ?? [];
  const eligible = channel ? batchCandidates(pending.data?.brokers ?? [], channel, items) : [];
  // Waiting brokers whose WhatsApp number a second Yad2 chat check already confirmed: the surest numbers in the stack.
  const rechecked = useQuery({ queryKey: ['broker-wa-rechecked'], staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_broker_wa_rechecked'); if (error) throw error; return new Set(((data ?? []) as { broker_id: string }[]).map(r => r.broker_id)); } });
  const waEligible = batchCandidates(pending.data?.brokers ?? [], 'whatsapp', items);
  const verifiedOf = (list: { user_id: string }[]) => rechecked.data ? list.filter(b => rechecked.data!.has(b.user_id)).length : null;
  const waVerified = verifiedOf(waEligible);
  const ordered = channel === 'whatsapp' && rechecked.data ? [...eligible.filter(b => rechecked.data!.has(b.user_id)), ...eligible.filter(b => !rechecked.data!.has(b.user_id))] : eligible;
  const active = items.filter(i => i.status === 'queued' || i.status === 'waiting_wa' || i.status === 'sending').length;
  const open = (c: QueueChannel) => { setChannel(c); };
  return <>
    <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild>
      <Button size="icon" variant="ghost" className="relative h-8 w-7 shrink-0" aria-label="בחירה מרוכזת לשליחת הזמנות" title="בחירה מרוכזת לשליחת הזמנות"><Layers className="h-4 w-4" />{active > 0 && <span className="absolute -top-1 -start-1.5 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-lead-whatsapp px-1 text-[10px] font-bold leading-none tabular-nums text-white" aria-label={`${active} ממתינים לשליחה`}>{active}</span>}</Button>
    </DropdownMenuTrigger><DropdownMenuContent align="start" className="max-w-[calc(100vw-1rem)]">
      <DropdownMenuItem disabled={queue.isPending || queue.isError} onSelect={() => open('whatsapp')}><MessageCircle className="me-2 h-4 w-4 text-lead-whatsapp" />מחסנית WhatsApp אוטומטית{waVerified != null && <span className="ms-1 text-muted-foreground">({waVerified} אומתו ביד2)</span>}</DropdownMenuItem>
      <DropdownMenuItem disabled={queue.isPending || queue.isError} onSelect={() => open('email')}><Mail className="me-2 h-4 w-4" />מחסנית מייל הבאה</DropdownMenuItem>
      <DropdownMenuSeparator />
      {queue.isError && <><DropdownMenuItem disabled>לא ניתן לטעון את תור ההזמנות כרגע</DropdownMenuItem><DropdownMenuItem onSelect={() => void queue.refetch()}>ניסיון טעינה נוסף</DropdownMenuItem></>}
      <DropdownMenuItem onSelect={() => setTracking(true)}><ListChecks className="me-2 h-4 w-4" />מעקב שליחות ({items.filter(i => i.status !== 'returned').length})</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setFunnel(true)}><Filter className="me-2 h-4 w-4" />משפך הזמנות</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
    {funnelData.data && <button type="button" onClick={() => setFunnel(true)} style={{ marginInlineStart: -7 }} className="inline-flex shrink-0 items-center gap-0.5 px-1 text-sm font-semibold tabular-nums" title={`הזמנות שנשלחו: ${rangesLabel(funnelRange)}`} aria-label={`${funnelData.data.sent} הזמנות נשלחו, פתיחת משפך ההזמנות`}><Filter className="h-4 w-4 shrink-0" aria-hidden="true" />{funnelData.data.sent}</button>}
    <Dialog inline open={channel !== null} onOpenChange={v => { if (!v) setChannel(null); }}><DialogContent dir="rtl" className="text-right">
      <DialogHeader><DialogTitle>{channel === 'whatsapp' ? 'מחסנית הזמנות WhatsApp' : 'מחסנית הזמנות מייל'}</DialogTitle>
        <DialogDescription>{channel === 'whatsapp' ? 'מתווכים ממתינים עם יותר מנכס אחד ומספר WhatsApp אישי או נייד שמור בפרופיל.' : 'מתווכים ממתינים עם נכס אחד לפחות, כתובת מייל והסכמה מתועדת.'} מי שכבר בתור או קיבל הזמנה לא ייכלל שוב.</DialogDescription></DialogHeader>
      <p className="text-base">זמינים כעת: <b>{eligible.length}</b>{channel === 'whatsapp' && waVerified != null && <span className="text-muted-foreground"> (מהם <b className="text-success">{verifiedOf(eligible)}</b> אומתו בבדיקה חוזרת ביד2)</span>}</p>
      {/* Consent is part of opening the stack: the approved official template is always used. */}
      {channel && <InviteStackScheduler key={channel} channel={channel} orderedIds={ordered.map(b => b.user_id)} onDone={() => setChannel(null)} />}
      <InviteWaitingList items={items.filter(i => i.channel === channel)} names={new Map((pending.data?.brokers ?? []).map(b => [b.user_id, b.full_name]))} />
    </DialogContent></Dialog>
    <InviteFunnelDialog open={funnel} onOpenChange={setFunnel} range={funnelRange} setRange={setFunnelRange} />
    <InviteTrackingDialog open={tracking} onOpenChange={setTracking} items={items} pending={pending.data?.brokers ?? []} />
  </>;
}

function InviteTrackingDialog({ open, onOpenChange, items, pending }: { open: boolean; onOpenChange: (v: boolean) => void; items: QueueItem[]; pending: ContactBroker[] }) {
  const sent = useSentBrokers(open);
  const people = new Map<string, ContactBroker>([...pending, ...(sent.data?.brokers ?? [])].map(b => [b.user_id, b]));
  const rows = [...new Set(items.filter(i => i.status !== 'returned').map(i => i.broker_id))].map(id => ({ id, b: people.get(id), wa: items.find(i => i.broker_id === id && i.channel === 'whatsapp' && i.status !== 'returned'), em: items.find(i => i.broker_id === id && i.channel === 'email' && i.status !== 'returned') }));
  const cell = (i?: QueueItem) => i ? <span className={i.status === 'sent' ? 'text-success' : i.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'} title={i.error ?? undefined}>{queueStatusLabel[i.status]}</span> : <span className="text-muted-foreground">—</span>;
  return <Dialog inline open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto text-right sm:max-w-2xl">
    <DialogHeader><DialogTitle>מעקב שליחות</DialogTitle><DialogDescription>{rows.length} חשבונות במחסניות · נשלחו {items.filter(i => i.status === 'sent').length} · בתור {items.filter(i => i.status === 'queued' || i.status === 'sending').length} · נכשלו {items.filter(i => i.status === 'failed').length}</DialogDescription></DialogHeader>
    {rows.length === 0 ? <p className="text-base text-muted-foreground">עדיין לא נוספו מחסניות.</p> :
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2 text-right">שם</th><th className="p-2 text-right">WhatsApp</th><th className="p-2 text-right">מייל</th><th className="p-2 text-right">כניסה</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} className="border-b border-border/60"><td className="p-2 font-medium">{r.b?.full_name || '…'}</td><td className="p-2">{cell(r.wa)}</td><td className="p-2">{cell(r.em)}</td><td className="p-2">{r.b?.first_login_at ? <span className="text-success">התחבר</span> : <span className="text-muted-foreground">לא התחבר</span>}</td></tr>)}</tbody></table></div>}
  </DialogContent></Dialog>;
}

type FunnelRow = { sent: number; delivered: number; read: number; failed: number; replied: number; positive: number; negative: number; called: number; opted_out: number; auto_reply: number; link_requested: number; logged_in: number };
type StepIcon = (props: { className?: string }) => JSX.Element;
const FUNNEL_STEPS: [keyof FunnelRow | 'replied_other', string, StepIcon][] = [
  ['sent', 'נשלחו', p => <Check {...p} className={cn(p.className, 'text-slate-500')} />],
  ['delivered', 'נמסרו', p => <CheckCheck {...p} className={cn(p.className, 'text-slate-500')} />],
  ['read', 'נקראו', p => <CheckCheck {...p} className={cn(p.className, 'text-[#53bdeb]')} />],
  ['replied', 'ענו', p => <MessageCircle {...p} className={cn(p.className, 'text-sky-600')} />],
  ['positive', 'בחיוב', p => <ThumbsUp {...p} className={cn(p.className, 'text-[#16a34a]')} />],
  ['negative', 'בשלילה', p => <ThumbsDown {...p} className={cn(p.className, 'text-[#ef4444]')} />],
  ['opted_out', 'ביקשו הסרה', p => <UserX {...p} className={cn(p.className, 'text-orange-600')} />],
  ['replied_other', 'בלי הכרעה', p => <MessageCircle {...p} className={cn(p.className, 'text-slate-400')} />],
  ['called', 'שיחת טלפון עם ריטה', p => <Phone {...p} className={cn(p.className, 'text-[#ef4444]')} />],
  ['link_requested', 'ביקשו קישור כניסה', p => <Link2 {...p} className={cn(p.className, 'text-violet-600')} />],
  ['logged_in', 'נכנסו לחשבון', p => <LogIn {...p} className={cn(p.className, 'text-[#16a34a]')} />],
  ['auto_reply', 'מענה אוטומטי', p => <Bot {...p} className={cn(p.className, 'text-slate-500')} />],
  ['failed', 'לא נמסרו', p => <AlertTriangle {...p} className={cn(p.className, 'text-[#ef4444]')} />],
];
/** The rows that split "ענו": they add up to it, shown indented under it. */
const REPLY_PARTS = new Set(['positive', 'negative', 'opted_out', 'replied_other']);
/** Everyone who replied falls in exactly one part: positive first, then declined, then removal, the rest undecided. */
const stepValue = (row: FunnelRow, k: string) => {
  const n = (key: keyof FunnelRow) => Number(row[key] ?? 0);
  if (k === 'opted_out') return Math.min(n('opted_out'), Math.max(0, n('replied') - n('positive') - n('negative')));
  if (k === 'replied_other') return Math.max(0, n('replied') - n('positive') - n('negative') - n('opted_out'));
  return n(k as keyof FunnelRow);
};
const FUNNEL_RANGES = [['all', 'הכול'], ['today', 'היום'], ['yesterday', 'אתמול'], ['thisweek', 'השבוע'], ['week', '7 ימים'], ['thismonth', 'החודש'], ['month', '30 ימים'], ['custom', 'בחירה']] as const;
type FunnelRange = typeof FUNNEL_RANGES[number][0];
const readRanges = (): FunnelRange[] => { try { const raw = localStorage.getItem(FUNNEL_RANGE_KEY); const v = raw?.startsWith('[') ? JSON.parse(raw) : [raw]; const ok = (Array.isArray(v) ? v : []).filter((r: string) => FUNNEL_RANGES.some(x => x[0] === r)); return ok.length ? ok : ['all']; } catch { return ['all']; } };
const rangesLabel = (rs: FunnelRange[], custom?: { from: string; to: string }) => rs.map(r => r === 'custom' && custom ? `${custom.from.split('-').reverse().join('.')} עד ${custom.to.split('-').reverse().join('.')}` : FUNNEL_RANGES.find(x => x[0] === r)?.[1] ?? '').join(' + ');
/** Several ranges together: from the earliest start to the latest end (an open end is now), so no broker counts twice. */
const rangesSpan = (rs: FunnelRange[], custom = readCustom()): FunnelSpan => {
  if (!rs.length || rs.includes('all')) return { from: null, to: null };
  const spans = rs.map(r => rangeSpan(r, custom));
  const from = spans.map(s => s.from!).sort()[0];
  const to = spans.some(s => !s.to) ? null : spans.map(s => s.to!).sort().reverse()[0];
  return { from, to };
};
type FunnelSpan = { from: string | null; to: string | null };
const CUSTOM_KEY = 'toraff:invite-funnel-custom';
const dayStart = (ymd: string) => new Date(`${ymd}T00:00:00`);
const readCustom = (): { from: string; to: string } => { try { const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? 'null'); if (v?.from && v?.to) return v; } catch { /* storage unavailable */ } const t = new Date().toLocaleDateString('en-CA'); return { from: t, to: t }; };
/** The window of a range: from its first moment up to (not including) its end; a chosen range includes its last day. */
const rangeSpan = (r: FunnelRange, custom = readCustom()): FunnelSpan => {
  if (r === 'all') return { from: null, to: null };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (r === 'today') return { from: today.toISOString(), to: null };
  if (r === 'yesterday') { const y = new Date(today); y.setDate(y.getDate() - 1); return { from: y.toISOString(), to: today.toISOString() }; }
  // This week starts on the last Sunday; this month on its first day.
  if (r === 'thisweek') { const w = new Date(today); w.setDate(w.getDate() - w.getDay()); return { from: w.toISOString(), to: null }; }
  if (r === 'thismonth') { const m = new Date(today); m.setDate(1); return { from: m.toISOString(), to: null }; }
  if (r === 'custom') { const end = dayStart(custom.to); end.setDate(end.getDate() + 1); return { from: dayStart(custom.from).toISOString(), to: end.toISOString() }; }
  const d = new Date(); d.setDate(d.getDate() - (r === 'week' ? 7 : 30)); return { from: d.toISOString(), to: null };
};

/** Every broker once, by the latest invitation in the range: how far they got, with the share of those sent, and a report with suggestions. */
const FUNNEL_RANGE_KEY = 'toraff:invite-funnel-range';
function useInviteFunnel(range: FunnelRange[], enabled: boolean, custom?: { from: string; to: string }) {
  const { from, to } = useMemo(() => rangesSpan(range, custom), [range.join(), custom?.from, custom?.to]);
  return useQuery({ queryKey: ['invite-funnel', from, to], enabled, staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_invite_funnel', to ? { _from: from, _to: to } : { _from: from }); if (error) throw error; return ((data ?? [])[0] ?? null) as FunnelRow | null; } });
}

type FunnelReport = { at: string; label: string; text: string; from?: string | null };
const REPORTS_KEY = 'toraff:invite-funnel-reports';
const readReports = (): FunnelReport[] => { try { const v = JSON.parse(localStorage.getItem(REPORTS_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

function InviteFunnelDialog({ open, onOpenChange, range, setRange }: { open: boolean; onOpenChange: (v: boolean) => void; range: FunnelRange[]; setRange: (r: FunnelRange[]) => void }) {
  const [custom, setCustomState] = useState(readCustom);
  const setCustom = (v: { from: string; to: string }) => { setCustomState(v); try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(v)); } catch { /* storage unavailable */ } };
  const { from, to } = useMemo(() => rangesSpan(range, custom), [range.join(), custom]);
  const data = useInviteFunnel(range, open, custom);
  const row = data.data;
  const runReport = useServerFn(inviteFunnelReport);
  const label = rangesLabel(range, custom);
  // Every report stays in the history under the button, with its date and time, even after the page reloads.
  const [history, setHistory] = useState<FunnelReport[]>(readReports);
  const [openReport, setOpenReport] = useState<number | null>(null);
  const report = useMutation({ mutationFn: () => runReport({ data: { from, to, label: range.includes('custom') ? 'טווח שנבחר' : label } }), onSuccess: d => {
    const next = [{ at: new Date().toISOString(), label, text: d.text, from }, ...history].slice(0, 30);
    setHistory(next); setOpenReport(0); try { localStorage.setItem(REPORTS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  }, onError: e => toast.error(e instanceof Error ? e.message : 'יצירת הדוח נכשלה') });
  const chip = (active: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold transition-colors', active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground');
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => { if (open) setTarget(document.getElementById('scanner-inline-panel')); }, [open]);
  if (!open) return null;
  // The panel sits under the pinned toolbar, so it scrolls inside itself: the report button and the rest are always reachable.
  const panel = <section dir="rtl" aria-label="משפך הזמנות" className="max-h-[calc(100dvh-300px)] min-h-[240px] space-y-3 overflow-y-auto overscroll-contain rounded-lg border border-border bg-background p-3 text-right">
    <div className="flex items-center justify-between"><h2 className="text-lg font-bold">משפך הזמנות</h2><Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="סגירת משפך ההזמנות" onClick={() => onOpenChange(false)}><X className="h-5 w-5" /></Button></div>
    {/* Several ranges can be chosen together; "הכול" stands alone. */}
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="טווח">{FUNNEL_RANGES.map(([k, label]) => { const on = range.includes(k); return <button key={k} type="button" aria-pressed={on} className={chip(on)} onClick={() => {
      const next = k === 'all' ? ['all'] as FunnelRange[] : on ? range.filter(r => r !== k) : [...range.filter(r => r !== 'all'), k];
      setRange(next.length ? next : ['all']); report.reset();
    }}>{label}</button>; })}</div>
    {range.includes('custom') && <div className="grid grid-cols-2 gap-2 text-sm">
      <label className="grid gap-1"><span className="text-muted-foreground">מתאריך</span><input type="date" className="h-10 rounded-md border bg-background px-2" value={custom.from} max={custom.to} onChange={e => { if (e.target.value) { setCustom({ ...custom, from: e.target.value }); report.reset(); } }} /></label>
      <label className="grid gap-1"><span className="text-muted-foreground">עד תאריך</span><input type="date" className="h-10 rounded-md border bg-background px-2" value={custom.to} min={custom.from} onChange={e => { if (e.target.value) { setCustom({ ...custom, to: e.target.value }); report.reset(); } }} /></label>
    </div>}
    {/* Who said yes and never signed in: first in the panel, so it is found without scrolling. */}
    <LoginReminderSend />
    <AccountReadySend />
    <ClickFollowupSend />
    {data.isLoading ? <p className="text-sm text-muted-foreground">טוענת…</p> : data.isError ? <p className="text-sm text-destructive">טעינת המשפך נכשלה</p> : !row || !Number(row.sent) ? <p className="text-sm text-muted-foreground">לא נשלחו הזמנות בטווח הזה</p> :
    <table className="w-full text-sm tabular-nums">
      <tbody>{FUNNEL_STEPS.map(([k, label, Icon]) => { const v = stepValue(row, k); const part = REPLY_PARTS.has(k); return <tr key={k} className={cn('border-b last:border-0', part && 'border-dashed')}>
        <td className="py-2"><span className={cn('flex items-center gap-2', part && 'ps-6 text-muted-foreground')}><Icon className="h-4 w-4 shrink-0" />{label}</span></td>
        <td className="py-2 text-start"><span className="inline-flex items-baseline gap-[2px]"><b style={{ fontSize: part ? 15 : 17 }}>{v.toLocaleString('en-US')}</b></span></td>
      </tr>; })}</tbody>
    </table>}
    {!!row && Number(row.sent) > 0 && <FunnelVariants from={from} to={to} />}
    {history.length > 0 && <div className="space-y-2"><p className="text-sm font-semibold">דוחות קודמים</p>
      {history.map((h, n) => <div key={h.at} className="rounded-lg border border-border">
        <button type="button" aria-expanded={openReport === n} onClick={() => setOpenReport(openReport === n ? null : n)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-sm">
          <span className="font-semibold">{h.label}</span><span className="tabular-nums text-muted-foreground">{new Date(h.at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></button>
        {openReport === n && <ReportBody report={h} />}
      </div>)}</div>}
    {/* Pinned to the bottom of the panel: the report button, and under an open report Rita's chat row. */}
    {!!row && Number(row.sent) > 0 && <div className="sticky bottom-0 z-10 -mx-3 -mb-3 space-y-2 border-t border-border bg-background px-3 py-2">
      <Button type="button" className="w-full text-white" style={{ backgroundColor: '#16a34a' }} disabled={report.isPending} onClick={() => report.mutate()}>
        {report.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{report.isPending ? 'ריטה מנתחת את ההזמנות…' : 'דוח והצעות לשיפור ההמרה'}
      </Button>
      {openReport !== null && history[openReport] && <ReportRitaComposer report={history[openReport]!} />}
    </div>}
  </section>;
  return target ? createPortal(panel, target) : panel;
}

/** A short report: insights as lines, each recommendation with a checkbox; the green button carries the checked ones out at once
 *  and the results land as done cards in the tasks screen. */
function ReportBody({ report }: { report: FunnelReport }) {
  const qc = useQueryClient();
  const runApply = useServerFn(applyFunnelRecommendations);
  const [picked, setPicked] = useState<number[]>([]);
  let section = '';
  const recs: string[] = [];
  const blocks: { kind: 'h' | 'p' | 'rec'; text: string; idx?: number }[] = [];
  for (const line of report.text.split('\n')) {
    const t = line.trim(); if (!t) continue;
    if (t.startsWith('##')) { section = t.replace(/^#+\s*/, ''); blocks.push({ kind: 'h', text: section }); continue; }
    const body = t.replace(/^([•*-]|\d+[.)])\s*/, '');
    if (/המלצ|צעדים/.test(section)) { recs.push(body); blocks.push({ kind: 'rec', text: body, idx: recs.length - 1 }); }
    else blocks.push({ kind: 'p', text: body });
  }
  const applying = useMutation({
    mutationFn: (list: string[]) => runApply({ data: { recommendations: list, label: report.label.slice(0, 40), from: report.from ?? null } }),
    onSuccess: r => {
      setPicked([]); void qc.invalidateQueries();
      toast.success(`בוצעו ${r.done} ${r.done === 1 ? 'המלצה' : 'המלצות'}${r.dev ? `, ${r.dev} לפיתוח` : ''}`, { description: 'הפירוט במשימות, בלשונית הושלמו', action: { label: 'למשימות', onClick: () => { window.location.href = '/tasks?filter=completed'; } } });
    },
    onError: e => toast.error(e instanceof Error ? e.message : 'הביצוע נכשל'),
  });
  const apply = () => { if (picked.length && !applying.isPending) applying.mutate([...picked].sort((a, b) => a - b).map(i => recs[i]!)); };
  return <div className="space-y-1.5 border-t border-border bg-muted/30 p-3 text-sm leading-relaxed">
    {blocks.map((b, i) => b.kind === 'h' ? <p key={i} className="pt-2 font-bold first:pt-0">{b.text}</p>
      : b.kind === 'p' ? <p key={i} className="whitespace-pre-wrap">• {b.text}</p>
      : <label key={i} className="flex cursor-pointer items-start gap-2"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#16a34a]" checked={picked.includes(b.idx!)} onChange={e => setPicked(p => e.target.checked ? [...p, b.idx!] : p.filter(x => x !== b.idx))} /><span>{b.text}</span></label>)}
    {picked.length > 0 && <Button type="button" className="mt-2 w-full text-white" style={{ backgroundColor: '#16a34a' }} disabled={applying.isPending} onClick={apply}>{applying.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{applying.isPending ? 'מבצעת…' : `לבצע ${picked.length} ${picked.length === 1 ? 'המלצה' : 'המלצות'}`}</Button>}
  </div>;
}

/** Rita's chat row under an open funnel report: the first message carries the report, so she answers about it. */
function ReportRitaComposer({ report }: { report: FunnelReport }) {
  const { scope } = useRitaWorkspaceIdentity();
  const [text, setText] = useState('');
  const [sentFor, setSentFor] = useState<string | null>(null);
  const send = () => {
    const t = text.trim(); if (!t || !scope) return;
    const when = new Date(report.at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    // My question comes first and is the thing to answer; the report follows only as context, the first time.
    const message = sentFor === report.at ? t : `${t}\n\n(עני קודם על השאלה שלי, בקצרה. הקשר: דוח משפך ההזמנות, ${report.label}, ${when}. אם אאשר לבצע משהו, בצעי מיד בלי לשאול שוב.)\n\n${report.text.slice(0, 3000)}`;
    window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: false } }));
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('rita:send', { detail: { text: message, scope } })), 150);
    setSentFor(report.at); setText('');
  };
  return <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
    <RitaAvatar className="h-8 w-8 shrink-0" />
    <Input value={text} onChange={e => setText(e.target.value)} placeholder="ממשיכים עם ריטה על ההמלצות" aria-label="הודעה לריטה על הדוח" className="h-10 flex-1 rounded-full" />
    <Button type="submit" size="icon" disabled={!text.trim()} aria-label="שליחה לריטה" className="h-10 w-10 shrink-0 rounded-full text-white" style={{ backgroundColor: '#16a34a' }}><SendHorizontal className="h-5 w-5 rotate-180" /></Button>
  </form>;
}

/** A square preview of the invitation banner; a tap opens it full screen with an X. */
function BannerThumb({ banner }: { banner: string }) {
  const [open, setOpen] = useState(false);
  const src = `/wa/invite-${banner.toLowerCase()}.jpg`;
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`תצוגה מלאה של באנר ${banner}`} className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-border"><img src={src} alt="" className="h-full w-full object-cover" loading="lazy" /></button>
    {open && createPortal(<div role="dialog" aria-label={`באנר ${banner}`} className="fixed inset-0 z-[200] flex items-center justify-center bg-white p-4" onClick={() => setOpen(false)}>
      <button type="button" aria-label="סגירה" className="absolute left-3 top-3 rounded-full p-2 text-foreground" onClick={() => setOpen(false)}><X className="h-6 w-6" /></button>
      <img src={src} alt={`באנר ${banner}`} className="max-h-full max-w-full object-contain" onClick={e => e.stopPropagation()} />
    </div>, document.body)}
  </>;
}

type VariantRow = { template_name: string; banner: string; sent: number; delivered: number; read: number; replied: number; positive: number; opted_out: number; logged_in: number };
/** The same range split by version (the template and the A/B banner), to see which wording and picture convert better. */
function FunnelVariants({ from, to }: { from: string | null; to: string | null }) {
  const q = useQuery({ queryKey: ['invite-funnel-variants', from, to], staleTime: 60_000, queryFn: async () => {
    const { data, error } = await (supabase as any).rpc('super_admin_invite_funnel_variants', to ? { _from: from, _to: to } : { _from: from });
    if (error) throw error; return (data ?? []) as VariantRow[];
  } });
  const rows = (q.data ?? []).filter(r => Number(r.sent) > 0);
  if (q.isError || rows.length < 2) return null;
  // Counts of brokers, not percentages.
  const pct = (n: number, _of: number) => Number(n ?? 0).toLocaleString('en-US');
  return <div className="space-y-1.5 pt-3">
    <p className="text-sm font-semibold">השוואת גרסאות</p>
    <div className="overflow-x-auto"><table className="min-w-full whitespace-nowrap text-xs tabular-nums [&_td]:px-3 [&_th]:px-3">
      <thead><tr className="border-b text-muted-foreground"><th className="py-1.5 text-right font-medium">גרסה</th><th className="py-1.5 font-medium">נשלחו</th><th className="py-1.5 font-medium">נקראו</th><th className="py-1.5 font-medium">ענו</th><th className="py-1.5 font-medium">בחיוב</th><th className="py-1.5 font-medium">נכנסו</th><th className="py-1.5 font-medium">הסרה</th></tr></thead>
      <tbody>{rows.map(r => <tr key={`${r.template_name}-${r.banner}`} className="border-b last:border-0 text-center">
        <td className="py-1.5 text-right"><span className="flex items-center gap-2"><BannerThumb banner={r.banner} /><span className="font-semibold">באנר {r.banner}</span></span></td>
        <td className="py-1.5 font-bold">{Number(r.sent)}</td>
        <td className="py-1.5">{pct(r.read, r.sent)}</td>
        <td className="py-1.5">{pct(r.replied, r.sent)}</td>
        <td className="py-1.5" style={{ color: '#16a34a' }}>{pct(r.positive, r.sent)}</td>
        <td className="py-1.5 font-semibold" style={{ color: '#16a34a' }}>{pct(r.logged_in, r.sent)}</td>
        <td className="py-1.5" style={{ color: '#ea580c' }}>{pct(r.opted_out, r.sent)}</td>
      </tr>)}</tbody>
    </table></div>
  </div>;
}

/** A free reminder, with the number already filled at sign in, to who got the login button and did not sign in,
 *  while their own last message is under 23 hours old. The list shows first; nothing goes out until the green button. */
function LoginReminderSend() {
  const qc = useQueryClient();
  const fetchCands = useServerFn(loginReminderCandidates);
  const sendFn = useServerFn(sendLoginReminders);
  const cands = useQuery({ queryKey: ['login-reminder-candidates'], staleTime: 30_000, refetchInterval: 60_000, queryFn: () => fetchCands() });
  const [off, setOff] = useState<Set<string>>(new Set());
  const list = cands.data ?? [];
  const chosen = list.filter(c => !off.has(c.broker_id));
  const send = useMutation({
    mutationFn: () => sendFn({ data: { ids: chosen.map(c => c.broker_id) } }),
    onSuccess: d => { toast.success(`נשלחו ${d.sent}${d.skipped ? `, ${d.skipped} דולגו` : ''}`); qc.invalidateQueries({ queryKey: ['login-reminder-candidates'] }); },
    onError: e => toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'),
  });
  if (!list.length) return null;
  const until = (iso: string) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  return <div className="space-y-1.5">
    <p className="text-sm font-semibold">תזכורת כניסה</p>
    <ul className="max-h-48 overflow-y-auto overscroll-contain divide-y rounded-lg border text-xs">
      {list.map(c => <li key={c.broker_id}><label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5">
        <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#16a34a]" checked={!off.has(c.broker_id)} onChange={() => setOff(prev => { const n = new Set(prev); if (n.has(c.broker_id)) n.delete(c.broker_id); else n.add(c.broker_id); return n; })} />
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.full_name || 'ללא שם'}</span><span className="block truncate text-muted-foreground">״{c.last_text}״</span></span>
        <span className="shrink-0 tabular-nums text-muted-foreground">עד {until(c.closes_at)}</span>
      </label></li>)}
    </ul>
    <Button type="button" className="w-full" disabled={send.isPending || !chosen.length} onClick={() => send.mutate()} style={{ backgroundColor: '#16a34a', color: '#fff' }}>
      {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} אישור ושליחה ל {chosen.length}
    </Button>
  </div>;
}

type ReadyVariant = { banner: string; sent: number; replied: number; logged_in: number; opted_out: number };
const readyBanner = (id: string) => (['A', 'B', 'C'] as const)[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 3];
/** "Your account is ready" (image, property count, login button) to brokers who said yes and never signed in.
 *  The list shows first; nothing goes out until the green button with the count. Banners A/B/C rotate by broker. */
/** Opened the login link and did not finish: one short help message with the phone already filled in.
 *  Whoever got another message from us in the last 20 hours waits, and shows when they can get it. */
function ClickFollowupSend() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const fetchCands = useServerFn(clickFollowupCandidates);
  const cands = useQuery({ queryKey: ['click-followup-candidates'], staleTime: 60_000, queryFn: () => fetchCands() });
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const list = cands.data ?? [];
  const ready = list.filter(c => !c.ready_at || Date.parse(c.ready_at) <= Date.now());
  const chosen = ready.filter(c => !unchecked.has(c.broker_id));
  const template = useQuery({ queryKey: ['click-followup-template'], enabled: open, retry: false, staleTime: 0, queryFn: readClickFollowupTemplate });
  const register = useMutation({
    mutationFn: registerClickFollowupTemplate,
    onSuccess: status => { qc.setQueryData(['click-followup-template'], status); },
    onError: e => toast.error(e instanceof Error ? e.message : 'הרישום נכשל'),
  });
  const send = useMutation({
    mutationFn: () => sendClickFollowup(chosen.map(c => c.broker_id)),
    onSuccess: d => { toast.success(`נשלחו ${d.sent}${d.skipped ? `, ${d.skipped} דולגו` : ''}`); setOpen(false); qc.invalidateQueries({ queryKey: ['click-followup-candidates'] }); },
    onError: e => { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); void template.refetch(); },
  });
  if (cands.isLoading || cands.isError || !list.length) return null;
  const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {open && ready.length > 0 && <input type="checkbox" aria-label="בחירת כולם" className="h-4 w-4 shrink-0 accent-[#16a34a]" checked={chosen.length === ready.length} onChange={() => setUnchecked(chosen.length === ready.length ? new Set(ready.map(c => c.broker_id)) : new Set())} />}
        <p className="text-sm font-semibold">לחצו ולא נכנסו</p>
      </div>
      <button type="button" className="text-xs font-semibold underline underline-offset-2" onClick={() => setOpen(o => !o)}>{open ? 'סגירה' : `${list.length} מתווכים`}</button>
    </div>
    {open && <div className="space-y-2">
      <ul className="max-h-48 overflow-y-auto overscroll-contain divide-y rounded-lg border text-xs">
        {list.map(c => { const waiting = !!c.ready_at && Date.parse(c.ready_at) > Date.now(); return <li key={c.broker_id}><label className={cn('flex items-center gap-2 px-2.5 py-1.5', waiting ? 'opacity-60' : 'cursor-pointer')}>
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#16a34a]" disabled={waiting} checked={!waiting && !unchecked.has(c.broker_id)} onChange={() => setUnchecked(prev => { const n = new Set(prev); if (n.has(c.broker_id)) n.delete(c.broker_id); else n.add(c.broker_id); return n; })} />
          <span className="min-w-0 flex-1 truncate font-semibold">{c.full_name || 'ללא שם'}</span>
          <span className="shrink-0 text-muted-foreground">{waiting ? `אפשר מ${when(c.ready_at!)}` : `לחץ ${c.clicks > 1 ? `${c.clicks} פעמים` : 'פעם אחת'}`}</span>
        </label></li>; })}
      </ul>
      {template.isPending ? <p className="text-xs text-muted-foreground">בודקת אישור תבנית…</p> : template.data !== 'APPROVED' && <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{template.isError ? 'בדיקת התבנית נכשלה' : accountReadyTemplateMessage(template.data ?? 'UNKNOWN')}</span>
        {template.data === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={register.isPending} onClick={() => register.mutate()}>שליחת התבנית לאישור</Button>}
        <Button size="sm" variant="ghost" disabled={template.isFetching || register.isPending} onClick={() => void template.refetch()}>בדיקת אישור מחדש</Button>
      </div>}
      <Button type="button" className="w-full" disabled={send.isPending || !chosen.length || template.data !== 'APPROVED' || template.isFetching || register.isPending} onClick={() => send.mutate()} style={{ backgroundColor: '#16a34a', color: '#fff' }}>
        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} אישור ושליחה ל {chosen.length}
      </Button>
    </div>}
  </div>;
}

function AccountReadySend() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const fetchCands = useServerFn(accountReadyCandidates);
  const cands = useQuery({ queryKey: ['account-ready-candidates'], staleTime: 60_000, queryFn: () => fetchCands() });
  // A clear "כן" is checked by default; any other human reply is shown with its words, for the Super Admin to decide.
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [checkedOther, setCheckedOther] = useState<Set<string>>(new Set());
  const isOn = (c: AccountReadyCandidate) => c.real_yes ? !unchecked.has(c.broker_id) : checkedOther.has(c.broker_id);
  const toggle = (c: AccountReadyCandidate) => (c.real_yes ? setUnchecked : setCheckedOther)(prev => { const n = new Set(prev); if (n.has(c.broker_id)) n.delete(c.broker_id); else n.add(c.broker_id); return n; });
  const variants = useQuery({ queryKey: ['account-ready-variants'], staleTime: 60_000, queryFn: async () => {
    const { data, error } = await (supabase as any).rpc('super_admin_account_ready_variants');
    if (error) throw error; return (data ?? []) as ReadyVariant[];
  } });
  const list = cands.data ?? [];
  const chosen = list.filter(isOn);
  const template = useQuery({ queryKey: ['account-ready-template'], enabled: open, retry: false, staleTime: 0, queryFn: readAccountReadyTemplate });
  const register = useMutation({
    mutationFn: registerAccountReadyTemplate,
    onSuccess: status => { qc.setQueryData(['account-ready-template'], status); },
    onError: e => toast.error(e instanceof Error ? e.message : 'הרישום נכשל'),
  });
  const send = useMutation({
    mutationFn: () => sendAccountReady(chosen.map(c => c.broker_id)),
    onSuccess: d => { toast.success(`נשלחו ${d.sent}${d.skipped ? `, ${d.skipped} דולגו` : ''}`); setOpen(false); qc.invalidateQueries({ queryKey: ['account-ready-candidates'] }); qc.invalidateQueries({ queryKey: ['account-ready-variants'] }); },
    onError: e => { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); void template.refetch(); },
  });
  const rows = (variants.data ?? []).filter(r => Number(r.sent) > 0);
  if (cands.isLoading) return <p className="text-sm text-muted-foreground">טוענת את מי שאמרו כן ולא נכנסו…</p>;
  if (cands.isError) return <p role="alert" className="text-sm text-destructive">טעינת רשימת אמרו כן ולא נכנסו נכשלה</p>;
  if (!list.length && !rows.length) return <p className="text-sm text-muted-foreground">אין כרגע מי שאמר כן ולא נכנס</p>;
  // Counts of brokers, not percentages.
  const pct = (n: number, _of: number) => Number(n ?? 0).toLocaleString('en-US');
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm font-semibold">החשבון שלך מוכן</p>
      {list.length > 0 && <button type="button" className="text-xs font-semibold underline underline-offset-2" onClick={() => setOpen(o => !o)}>{open ? 'סגירה' : `${list.filter(c => c.real_yes).length} אמרו כן ולא נכנסו`}</button>}
    </div>
    {rows.length > 0 && <div className="overflow-x-auto"><table className="min-w-full whitespace-nowrap text-xs tabular-nums [&_td]:px-3 [&_th]:px-3">
      <thead><tr className="border-b text-muted-foreground"><th className="py-1.5 text-right font-medium">באנר</th><th className="py-1.5 font-medium">נשלחו</th><th className="py-1.5 font-medium">ענו</th><th className="py-1.5 font-medium">נכנסו</th><th className="py-1.5 font-medium">הסרה</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.banner} className="border-b last:border-0 text-center">
        <td className="py-1.5 text-right"><span className="flex items-center gap-2"><BannerThumb banner={r.banner} /><span className="font-semibold">באנר {r.banner}</span></span></td>
        <td className="py-1.5 font-bold">{Number(r.sent)}</td>
        <td className="py-1.5">{pct(r.replied, r.sent)}</td>
        <td className="py-1.5 font-semibold" style={{ color: '#16a34a' }}>{pct(r.logged_in, r.sent)}</td>
        <td className="py-1.5" style={{ color: '#ea580c' }}>{pct(r.opted_out, r.sent)}</td>
      </tr>)}</tbody>
    </table></div>}
    {open && list.length > 0 && <div className="space-y-2">
      <ul className="max-h-48 overflow-y-auto overscroll-contain divide-y rounded-lg border text-xs">
        {list.map(c => <li key={c.broker_id}><label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5">
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#16a34a]" checked={isOn(c)} onChange={() => toggle(c)} />
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.full_name || 'ללא שם'}</span><span className="block truncate text-muted-foreground">״{c.reply}״</span></span>
          <span className="shrink-0 text-muted-foreground">באנר {readyBanner(c.broker_id)}</span>
        </label></li>)}
      </ul>
      {template.isPending ? <p className="text-xs text-muted-foreground">בודקת אישור תבנית…</p> : template.data !== 'APPROVED' && <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{template.isError ? 'בדיקת התבנית נכשלה' : accountReadyTemplateMessage(template.data ?? 'UNKNOWN')}</span>
        {template.data === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={register.isPending} onClick={() => register.mutate()}>שליחת התבנית לאישור</Button>}
        <Button size="sm" variant="ghost" disabled={template.isFetching || register.isPending} onClick={() => void template.refetch()}>בדיקת אישור מחדש</Button>
      </div>}
      <Button type="button" className="w-full" disabled={send.isPending || !chosen.length || template.data !== 'APPROVED' || template.isFetching || register.isPending} onClick={() => send.mutate()} style={{ backgroundColor: '#16a34a', color: '#fff' }}>
        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} אישור ושליחה ל {chosen.length}
      </Button>
    </div>}
  </div>;
}
