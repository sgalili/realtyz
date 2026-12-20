import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import type { ContactBroker } from './BrokerContactQueueCard';
import { BrokerWaReplyName } from './BrokerWaReplyName';

type Run = { ids: string[]; since: string; fixed: string[]; fixFailed: string[] };
type Row = { broker_id: string; full_name: string | null; saved_phone: string; found_phone: string | null; result: 'match' | 'mismatch' | 'no_phone' | null; name_ok: boolean | null; job_status: string };

const KEY = 'toraff:invite-precheck';
const WAITING = ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'];
const readRun = (): Run | null => { try { const v = localStorage.getItem(KEY); return v ? JSON.parse(v) as Run : null; } catch { return null; } };
const writeRun = (run: Run | null) => { try { if (run) localStorage.setItem(KEY, JSON.stringify(run)); else localStorage.removeItem(KEY); } catch { /* private mode */ } };
const rpc = (name: string, args: Record<string, unknown>) => (supabase.rpc as never as (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>)(name, args);

/**
 * Before the WhatsApp invitation stack: re-ask Yad2, from the scanner line only, for the next brokers.
 * A matching number goes to the stack; a different number Yad2 gives now is saved to the card first; anything unverified waits for the Super Admin.
 */
export function InvitePrecheck({ candidates, count, consent, adding, onAdd }: { candidates: ContactBroker[]; count: number; consent: boolean; adding: boolean; onAdd: (ids: string[]) => void }) {
  const [run, setRunState] = useState<Run | null>(readRun);
  const setRun = (next: Run | null) => { writeRun(next); setRunState(next); };
  const [confirming, setConfirming] = useState<'check' | 'unverified' | null>(null);
  const next = candidates.slice(0, Math.min(Math.max(count, 1), 100));

  const start = useMutation({
    mutationFn: async () => {
      const since = new Date(Date.now() - 5000).toISOString();
      const { data, error } = await rpc('start_broker_wa_audit_for', { _ids: next.map(b => b.user_id) });
      if (error) throw error;
      return { since, data: data as { ok: boolean; count?: number; error?: string } };
    },
    onSuccess: ({ since, data }) => {
      setConfirming(null);
      if (!data.ok) { toast.error('קו הסריקה לא פעיל כרגע. יש לחבר אותו מחדש בפאנל קו הסריקה'); return; }
      setRun({ ids: next.map(b => b.user_id), since, fixed: [], fixFailed: [] });
      toast.success(`נכנסו לבדיקה ${data.count ?? 0} מתווכים מקו הסריקה`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const results = useQuery({
    queryKey: ['broker-invite-precheck', run?.since, run?.ids.length],
    enabled: !!run,
    refetchIntervalInBackground: true,
    queryFn: async () => { const { data, error } = await rpc('get_broker_invite_precheck', { _ids: run!.ids, _since: run!.since }); if (error) throw error; return (data ?? []) as Row[]; },
    refetchInterval: q => ((q.state.data as Row[] | undefined)?.some(r => !r.result && WAITING.includes(r.job_status)) ? 30_000 : false),
  });

  // A different number from Yad2, with the broker's name in the reply, is saved to the card by itself, one at a time.
  const fixing = useRef(false);
  const rows = results.data ?? [];
  const byId = new Map(rows.map(r => [r.broker_id, r]));
  const toFix = run ? rows.filter(r => r.result === 'mismatch' && r.found_phone && r.name_ok !== false && !run.fixed.includes(r.broker_id) && !run.fixFailed.includes(r.broker_id)) : [];
  useEffect(() => {
    if (!run || fixing.current || !toFix.length) return;
    fixing.current = true;
    void (async () => {
      const fixed = [...run.fixed]; const fixFailed = [...run.fixFailed];
      for (const r of toFix) {
        try {
          const d = await brokerWhatsAppRequest<{ error?: string }>('broker-whatsapp-worker', { action: 'save_contact', broker_id: r.broker_id, phone: r.found_phone! });
          (d.error ? fixFailed : fixed).push(r.broker_id);
        } catch { fixFailed.push(r.broker_id); }
      }
      const latest = readRun();
      if (latest && latest.since === run.since) setRun({ ...latest, fixed, fixFailed });
      fixing.current = false;
    })();
  }, [toFix.map(r => r.broker_id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!run) {
    return <div className="space-y-2 rounded-md bg-muted/60 p-2 text-sm">
      <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-primary" />לפני ההזמנה בודקים ביד2 שהמספר השמור הוא הוואטסאפ האמיתי של כל מתווך.</p>
      {confirming !== 'check' ? <Button size="sm" variant="outline" disabled={!next.length} onClick={() => setConfirming('check')}>בדיקה מקדימה ביד2 ({next.length})</Button>
        : <div className="flex flex-wrap items-center gap-2"><span className="text-xs">הפניות יישלחו רק מקו הסריקה, למודעה אחרת של כל מתווך.</span><Button size="sm" className="btn-green-3d" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `בדיקה של ${next.length} מתווכים`}</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>ביטול</Button></div>}
    </div>;
  }

  // Only brokers still waiting for an invitation: once added to the stack they leave the list.
  const open = new Map(candidates.map(b => [b.user_id, b]));
  const ids = run.ids.filter(id => open.has(id));
  const isWaiting = (id: string) => { const r = byId.get(id); return !!r && !r.result && WAITING.includes(r.job_status); };
  const verified = ids.filter(id => byId.get(id)?.result === 'match' || run.fixed.includes(id));
  const fixedNow = ids.filter(id => run.fixed.includes(id));
  const waiting = ids.filter(id => isWaiting(id) || toFix.some(r => r.broker_id === id));
  const unverified = ids.filter(id => !verified.includes(id) && !waiting.includes(id));
  const why = (id: string) => { const r = byId.get(id); if (!r) return 'אין מודעה נוספת לבדיקה'; if (r.result === 'no_phone') return 'אין מספר בתשובה'; if (r.result === 'mismatch') return r.name_ok === false ? 'מספר אחר, והשם לא הופיע בתשובה' : 'העדכון נכשל'; return 'לא התקבלה תשובה'; };
  const plural = (n: number) => n === 1 ? 'מתווך אחד' : `${n} מתווכים`;

  return <div className="space-y-2 rounded-md bg-muted/60 p-2 text-sm">
    <p role="status" className="text-xs"><span className="text-lead-whatsapp">מאומתים {verified.length}</span>{fixedNow.length > 0 && <> (מתוכם עודכנו {fixedNow.length})</>} · ממתינים לתשובה {waiting.length} · <span className={unverified.length ? 'text-destructive' : ''}>לא אומתו {unverified.length}</span></p>
    {waiting.length > 0 && <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />הבדיקה ממשיכה גם אחרי סגירה. מספר שונה ביד2 מתעדכן בכרטיס לבד.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" className="btn-green-3d" disabled={!consent || !verified.length || adding} onClick={() => onAdd(verified)}>{adding ? <Loader2 className="h-4 w-4 animate-spin" /> : `הוספה לתור של ${plural(verified.length)} שאומתו`}</Button>
      <Button size="sm" variant="ghost" onClick={() => { setRun(null); setConfirming(null); }}>בדיקה חדשה</Button>
    </div>
    {!consent && verified.length > 0 && <p className="text-xs text-muted-foreground">יש לסמן את האישור למטה כדי להוסיף לתור.</p>}
    {unverified.length > 0 && <div className="space-y-1">
      <p className="text-xs font-medium">לא אומתו, ממתינים להחלטה שלך:</p>
      <ul className="max-h-48 space-y-1 overflow-y-auto">
        {unverified.map(id => { const b = open.get(id)!; const r = byId.get(id); return <li key={id} className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-1.5 text-xs">
          <b>{b.full_name || 'מתווך ללא שם'}</b>
          <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r?.saved_phone ?? b.whatsapp_phone ?? b.phone ?? '')}</span>
          {r?.found_phone && r.found_phone !== r.saved_phone && <span>ביד2 <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.found_phone)}</span></span>}
          <span className="text-muted-foreground">{why(id)}</span>
          <BrokerWaReplyName brokerId={id} />
        </li>; })}
      </ul>
      {confirming !== 'unverified' ? <Button size="sm" variant="outline" disabled={!consent || adding} onClick={() => setConfirming('unverified')}>הוספה לתור בכל זאת ({unverified.length})</Button>
        : <div className="flex flex-wrap items-center gap-2"><span className="text-xs">ההזמנה תישלח למספר השמור, בלי אימות ביד2.</span><Button size="sm" className="btn-green-3d" disabled={adding} onClick={() => { setConfirming(null); onAdd(unverified); }}>הוספה של {plural(unverified.length)}</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>ביטול</Button></div>}
    </div>}
  </div>;
}
