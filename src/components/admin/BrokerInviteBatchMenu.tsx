import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Filter, Layers, ListChecks, Mail, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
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
  const [count, setCount] = useState('10');
  const [confirmed, setConfirmed] = useState(false);
  const items = queue.data?.items ?? [];
  const eligible = channel ? batchCandidates(pending.data?.brokers ?? [], channel, items) : [];
  // Waiting brokers whose WhatsApp number a second Yad2 chat check already confirmed: the surest numbers in the stack.
  const rechecked = useQuery({ queryKey: ['broker-wa-rechecked'], staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_broker_wa_rechecked'); if (error) throw error; return new Set(((data ?? []) as { broker_id: string }[]).map(r => r.broker_id)); } });
  const waEligible = batchCandidates(pending.data?.brokers ?? [], 'whatsapp', items);
  const verifiedOf = (list: { user_id: string }[]) => rechecked.data ? list.filter(b => rechecked.data!.has(b.user_id)).length : null;
  const waVerified = verifiedOf(waEligible);
  const ordered = channel === 'whatsapp' && rechecked.data ? [...eligible.filter(b => rechecked.data!.has(b.user_id)), ...eligible.filter(b => !rechecked.data!.has(b.user_id))] : eligible;
  const active = items.filter(i => i.status === 'queued' || i.status === 'waiting_wa' || i.status === 'sending').length;
  const countValue = Number(count);
  const countValid = count.trim() !== '' && Number.isInteger(countValue) && countValue >= 1 && countValue <= Math.min(200, Math.max(1, eligible.length));
  const add = useMutation({ mutationFn: (ids: string[]) => call<{ added: number }>({ action: 'queue_add', channel, broker_ids: ids }), onSuccess: d => {
    toast.success(d.added ? `${d.added} נוספו לתור ויישלחו מהענן ברצף, גם אם הדף ייסגר` : 'לא נמצאו חשבונות מתאימים חדשים');
    setChannel(null); setConfirmed(false);
    void qc.invalidateQueries({ queryKey: ['broker-invite-queue'] });
  }, onError: (e: Error) => toast.error(e.message) });
  const open = (c: QueueChannel) => { setChannel(c); setConfirmed(false); setCount('10'); };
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
    <Dialog open={channel !== null} onOpenChange={v => { if (!v) setChannel(null); }}><DialogContent dir="rtl" className="text-right">
      <DialogHeader><DialogTitle>{channel === 'whatsapp' ? 'מחסנית הזמנות WhatsApp' : 'מחסנית הזמנות מייל'}</DialogTitle>
        <DialogDescription>{channel === 'whatsapp' ? 'מתווכים ממתינים עם יותר מנכס אחד ומספר WhatsApp אישי או נייד שמור בפרופיל.' : 'מתווכים ממתינים עם נכס אחד לפחות, כתובת מייל והסכמה מתועדת.'} מי שכבר בתור או קיבל הזמנה לא ייכלל שוב.</DialogDescription></DialogHeader>
      <p className="text-base">זמינים כעת: <b>{eligible.length}</b>{channel === 'whatsapp' && waVerified != null && <span className="text-muted-foreground"> (מהם <b className="text-success">{verifiedOf(eligible)}</b> אומתו בבדיקה חוזרת ביד2)</span>}</p>
      <label className="flex items-center gap-2 text-base">כמה לשלוח<Input type="number" inputMode="numeric" min={1} max={Math.max(1, Math.min(200, eligible.length))} className="h-10 w-24" value={count} onChange={e => setCount(e.target.value)} /></label>
      <label className="flex items-start gap-2 text-base"><Checkbox checked={confirmed} onCheckedChange={v => setConfirmed(v === true)} className="mt-1" />אני מאשר/ת שליחת הזמנה ראשונה {channel === 'whatsapp' ? 'מהמספר הרשמי בתבנית המאושרת' : 'במייל'} לנמענים שייבחרו</label>
      {/* The stack arrives already re-checked in Yad2, so it sends straight away: confirmed numbers first, then the rest. */}
      <DialogFooter className="flex-row justify-between gap-2"><Button variant="outline" onClick={() => setChannel(null)}>ביטול</Button><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={!confirmed || !eligible.length || !countValid || add.isPending} onClick={() => add.mutate(ordered.slice(0, Math.max(1, Math.min(countValue, 200))).map(b => b.user_id))}>{add.isPending ? 'מוסיף…' : `שליחת הזמנות (${countValid ? Math.min(countValue, eligible.length) : 0})`}</Button></DialogFooter>
    </DialogContent></Dialog>
    <InviteFunnelDialog open={funnel} onOpenChange={setFunnel} />
    <InviteTrackingDialog open={tracking} onOpenChange={setTracking} items={items} pending={pending.data?.brokers ?? []} />
  </>;
}

function InviteTrackingDialog({ open, onOpenChange, items, pending }: { open: boolean; onOpenChange: (v: boolean) => void; items: QueueItem[]; pending: ContactBroker[] }) {
  const sent = useSentBrokers(open);
  const people = new Map<string, ContactBroker>([...pending, ...(sent.data?.brokers ?? [])].map(b => [b.user_id, b]));
  const rows = [...new Set(items.filter(i => i.status !== 'returned').map(i => i.broker_id))].map(id => ({ id, b: people.get(id), wa: items.find(i => i.broker_id === id && i.channel === 'whatsapp' && i.status !== 'returned'), em: items.find(i => i.broker_id === id && i.channel === 'email' && i.status !== 'returned') }));
  const cell = (i?: QueueItem) => i ? <span className={i.status === 'sent' ? 'text-success' : i.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'} title={i.error ?? undefined}>{queueStatusLabel[i.status]}</span> : <span className="text-muted-foreground">—</span>;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto text-right sm:max-w-2xl">
    <DialogHeader><DialogTitle>מעקב שליחות</DialogTitle><DialogDescription>{rows.length} חשבונות במחסניות · נשלחו {items.filter(i => i.status === 'sent').length} · בתור {items.filter(i => i.status === 'queued' || i.status === 'sending').length} · נכשלו {items.filter(i => i.status === 'failed').length}</DialogDescription></DialogHeader>
    {rows.length === 0 ? <p className="text-base text-muted-foreground">עדיין לא נוספו מחסניות.</p> :
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2 text-right">שם</th><th className="p-2 text-right">WhatsApp</th><th className="p-2 text-right">מייל</th><th className="p-2 text-right">כניסה</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} className="border-b border-border/60"><td className="p-2 font-medium">{r.b?.full_name || '…'}</td><td className="p-2">{cell(r.wa)}</td><td className="p-2">{cell(r.em)}</td><td className="p-2">{r.b?.first_login_at ? <span className="text-success">התחבר</span> : <span className="text-muted-foreground">לא התחבר</span>}</td></tr>)}</tbody></table></div>}
  </DialogContent></Dialog>;
}

type FunnelRow = { template_name: string; first_sent: string; sent: number; delivered: number; read: number; failed: number; replied: number; positive: number; opted_out: number; auto_reply: number; link_requested: number; logged_in: number };
const FUNNEL_STEPS: [keyof FunnelRow, string][] = [['sent', 'נשלחו'], ['delivered', 'נמסרו'], ['read', 'נקראו'], ['replied', 'ענו'], ['positive', 'ענו בחיוב'], ['link_requested', 'ביקשו קישור כניסה'], ['logged_in', 'נכנסו לחשבון'], ['opted_out', 'ביקשו הסרה'], ['auto_reply', 'מענה אוטומטי'], ['failed', 'לא נמסרו']];

/** Every broker once, by the latest invitation: how far each template got them, with the share of those sent. */
function InviteFunnelDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const data = useQuery({ queryKey: ['invite-funnel'], enabled: open, staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_invite_funnel'); if (error) throw error; return (data ?? []) as FunnelRow[]; } });
  const rows = data.data ?? [];
  const total = rows.reduce((t, r) => { for (const [k] of FUNNEL_STEPS) (t as any)[k] = ((t as any)[k] ?? 0) + Number(r[k] ?? 0); return t; }, { template_name: 'סך הכול' } as FunnelRow);
  const cols = rows.length > 1 ? [...rows.map((r, i) => ({ ...r, template_name: `נוסח ${'אבגדהוזחטי'[i] ?? i + 1}` })), total] : rows.length ? [total] : [];
  const pct = (n: number, of: number) => of > 0 ? `${Math.round((n / of) * 100)}%` : '';
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-right">
    <DialogHeader><DialogTitle>משפך הזמנות</DialogTitle><DialogDescription>כל מתווך נספר פעם אחת, לפי ההזמנה האחרונה שנשלחה אליו. האחוז הוא מתוך מי שנשלח אליו.</DialogDescription></DialogHeader>
    {data.isLoading ? <p className="text-sm text-muted-foreground">טוענת…</p> : data.isError ? <p className="text-sm text-destructive">טעינת המשפך נכשלה</p> : !cols.length ? <p className="text-sm text-muted-foreground">עדיין לא נשלחו הזמנות</p> :
    <table className="w-full text-sm tabular-nums">
      <thead><tr className="border-b text-muted-foreground"><th className="py-1.5 text-start font-medium">שלב</th>{cols.map(c => <th key={c.template_name} className="py-1.5 text-center font-medium">{c.template_name}</th>)}</tr></thead>
      <tbody>{FUNNEL_STEPS.map(([k, label]) => <tr key={k} className="border-b last:border-0"><td className="py-1.5">{label}</td>{cols.map(c => <td key={c.template_name} className="py-1.5 text-center"><b>{Number(c[k] ?? 0)}</b>{k !== 'sent' && <span className="ms-1 text-xs text-muted-foreground">{pct(Number(c[k] ?? 0), Number(c.sent ?? 0))}</span>}</td>)}</tr>)}</tbody>
    </table>}
  </DialogContent></Dialog>;
}
