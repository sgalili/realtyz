import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, ListChecks, Mail, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { brokerWhatsAppRequest, BrokerInvitationSkipped } from '@/lib/brokerWhatsAppRequest';
import { batchCandidates, queueStatusLabel, type QueueChannel, type QueueItem } from '@/lib/brokerInviteQueue';
import { usePendingInvitations, useSentBrokers, type ContactBroker } from './BrokerContactQueueCard';
import { InvitePrecheck } from './InvitePrecheck';

const call = <T,>(body: Record<string, unknown>) => brokerWhatsAppRequest<T>('admin-broker-contact', body);

export function useInviteQueue() {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: ['broker-invite-queue', gate.uid], enabled: gate.enabled, retry: false, refetchOnWindowFocus: false, staleTime: 15000, refetchInterval: 30000, queryFn: () => call<{ items: QueueItem[] }>({ action: 'queue_list' }) });
}

/** Sends queued invitations one by one through the existing official flows while this screen is open. */
function useQueueRunner(items: QueueItem[] | undefined) {
  const qc = useQueryClient();
  const busy = useRef(false);
  useEffect(() => {
    const next = items?.find(i => i.status === 'queued');
    if (!next || busy.current) return;
    busy.current = true;
    void (async () => {
      let status: 'sent' | 'failed' | 'skipped' = 'failed'; let error: string | undefined;
      try {
        await call({ action: 'queue_mark', id: next.id, status: 'sending' });
        if (next.channel === 'whatsapp') {
          await brokerWhatsAppRequest('admin-broker-invitation', { action: 'send', broker_id: next.broker_id, request_id: next.id, consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: false });
          status = 'sent';
        } else {
          const { data, error: e } = await supabase.functions.invoke('admin-broker-email-invitation', { body: { action: 'send_batch', broker_id: next.broker_id } });
          if (e) throw e;
          const r = (data as { results?: { status: string; error?: string }[] })?.results?.[0];
          status = r?.status === 'sent' ? 'sent' : r?.status === 'skipped' ? 'skipped' : 'failed'; error = r?.error;
        }
      } catch (e) { if (e instanceof BrokerInvitationSkipped) status = 'skipped'; error = e instanceof Error ? e.message.slice(0, 280) : 'failed'; }
      await call({ action: 'queue_mark', id: next.id, status, ...(error ? { error } : {}) }).catch(() => undefined);
      await new Promise(r => setTimeout(r, 2500));
      busy.current = false;
      ['broker-invite-queue', 'broker-contact-queue', 'broker-contact-history', 'broker-sent-brokers'].forEach(k => void qc.invalidateQueries({ queryKey: [k] }));
    })();
  }, [items, qc]);
}

export function BrokerInviteBatchMenu() {
  const qc = useQueryClient();
  const queue = useInviteQueue();
  const pending = usePendingInvitations();
  useQueueRunner(queue.data?.items);
  const [channel, setChannel] = useState<QueueChannel | null>(null);
  const [tracking, setTracking] = useState(false);
  const [count, setCount] = useState('10');
  const [confirmed, setConfirmed] = useState(false);
  const items = queue.data?.items ?? [];
  const eligible = channel ? batchCandidates(pending.data?.brokers ?? [], channel, items) : [];
  // Waiting brokers whose WhatsApp number a second Yad2 chat check already confirmed: the surest numbers in the stack.
  const rechecked = useQuery({ queryKey: ['broker-wa-rechecked'], staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_broker_wa_rechecked'); if (error) throw error; return new Set(((data ?? []) as { broker_id: string }[]).map(r => r.broker_id)); } });
  const waEligible = batchCandidates(pending.data?.brokers ?? [], 'whatsapp', items);
  const verifiedOf = (list: { user_id: string }[]) => rechecked.data ? list.filter(b => rechecked.data!.has(b.user_id)).length : null;
  const waVerified = verifiedOf(waEligible);
  const active = items.filter(i => i.status === 'queued' || i.status === 'sending').length;
  const countValue = Number(count);
  const countValid = count.trim() !== '' && Number.isInteger(countValue) && countValue >= 1 && countValue <= Math.min(200, Math.max(1, eligible.length));
  const add = useMutation({ mutationFn: (ids: string[]) => call<{ added: number }>({ action: 'queue_add', channel, broker_ids: ids }), onSuccess: d => {
    toast.success(d.added ? `${d.added} נוספו לתור ויישלחו ברצף` : 'לא נמצאו חשבונות מתאימים חדשים');
    if (channel !== 'whatsapp') { setChannel(null); setConfirmed(false); }
    void qc.invalidateQueries({ queryKey: ['broker-invite-queue'] });
  }, onError: (e: Error) => toast.error(e.message) });
  const open = (c: QueueChannel) => { setChannel(c); setConfirmed(false); setCount('10'); };
  return <>
    <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild>
      <Button size="icon" variant="ghost" className="relative h-8 w-7 shrink-0" aria-label="בחירה מרוכזת לשליחת הזמנות" title="בחירה מרוכזת לשליחת הזמנות"><Layers className="h-4 w-4" />{active > 0 && <span className="absolute -top-0.5 end-0 h-2 w-2 rounded-full bg-lead-whatsapp" aria-label={`${active} בתור`} />}</Button>
    </DropdownMenuTrigger><DropdownMenuContent align="start" className="max-w-[calc(100vw-1rem)]">
      <DropdownMenuItem onSelect={() => open('whatsapp')}><MessageCircle className="me-2 h-4 w-4 text-lead-whatsapp" />מחסנית WhatsApp אוטומטית{waVerified != null && <span className="ms-1 text-muted-foreground">({waVerified} אומתו ביד2)</span>}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => open('email')}><Mail className="me-2 h-4 w-4" />מחסנית מייל הבאה</DropdownMenuItem>
      <DropdownMenuSeparator />
      {queue.isError && <><DropdownMenuItem disabled>לא ניתן לטעון את תור ההזמנות כרגע</DropdownMenuItem><DropdownMenuItem onSelect={() => void queue.refetch()}>ניסיון טעינה נוסף</DropdownMenuItem></>}
      <DropdownMenuItem onSelect={() => setTracking(true)}><ListChecks className="me-2 h-4 w-4" />מעקב שליחות ({items.filter(i => i.status !== 'returned').length})</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
    <Dialog open={channel !== null} onOpenChange={v => { if (!v) setChannel(null); }}><DialogContent dir="rtl" className="text-right">
      <DialogHeader><DialogTitle>{channel === 'whatsapp' ? 'מחסנית הזמנות WhatsApp' : 'מחסנית הזמנות מייל'}</DialogTitle>
        <DialogDescription>{channel === 'whatsapp' ? 'מתווכים ממתינים עם יותר מנכס אחד ומספר WhatsApp אישי או נייד שמור בפרופיל.' : 'מתווכים ממתינים עם נכס אחד לפחות, כתובת מייל והסכמה מתועדת.'} מי שכבר בתור או קיבל הזמנה לא ייכלל שוב.</DialogDescription></DialogHeader>
      <p className="text-base">זמינים כעת: <b>{eligible.length}</b>{channel === 'whatsapp' && waVerified != null && <span className="text-muted-foreground"> (מהם <b className="text-success">{verifiedOf(eligible)}</b> אומתו בבדיקה חוזרת ביד2)</span>}</p>
      <label className="flex items-center gap-2 text-base">{channel === 'whatsapp' ? 'כמה לבדוק ולכלול (עד 100)' : 'כמה לכלול במחסנית'}<Input type="number" inputMode="numeric" min={1} max={Math.max(1, channel === 'whatsapp' ? Math.min(100, eligible.length) : eligible.length)} className="h-10 w-24" value={count} onChange={e => setCount(e.target.value)} /></label>
      <label className="flex items-start gap-2 text-base"><Checkbox checked={confirmed} onCheckedChange={v => setConfirmed(v === true)} className="mt-1" />אני מאשר/ת שליחת הזמנה ראשונה {channel === 'whatsapp' ? 'מהמספר הרשמי בתבנית המאושרת' : 'במייל'} לנמענים שייבחרו</label>
      {channel === 'whatsapp' ? <>
        <InvitePrecheck candidates={eligible} count={countValid ? countValue : 0} consent={confirmed} adding={add.isPending} onAdd={ids => add.mutate(ids)} />
        <DialogFooter className="flex-row justify-start gap-2"><Button variant="outline" onClick={() => setChannel(null)}>סגירה</Button></DialogFooter>
      </> : <DialogFooter className="flex-row justify-between gap-2"><Button variant="outline" onClick={() => setChannel(null)}>ביטול</Button><Button disabled={!confirmed || !eligible.length || !countValid || add.isPending} onClick={() => add.mutate(eligible.slice(0, Math.max(1, Math.min(countValue, 200))).map(b => b.user_id))}>{add.isPending ? 'מוסיף…' : `הוספה לתור (${countValid ? Math.min(countValue, eligible.length) : 0})`}</Button></DialogFooter>}
    </DialogContent></Dialog>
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
