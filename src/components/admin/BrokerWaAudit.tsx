import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { batchCandidates, type QueueItem } from '@/lib/brokerInviteQueue';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import type { ContactBroker } from './BrokerContactQueueCard';
import { BrokerWaReplyName } from './BrokerWaReplyName';

type AuditRow = { broker_id: string; full_name: string | null; whatsapp_phone: string; source: string; reply_text: string | null; reply_phone: string | null; verdict: Verdict; dup_count: number };
type SampleRow = { broker_id: string; full_name: string | null; saved_phone: string; found_phone: string | null; result: 'match' | 'mismatch' | 'no_phone' | null; name_ok: boolean | null; job_status: string; reply_text: string | null };
type Verdict = 'ok' | 'review' | 'mismatch' | 'duplicate' | 'no_reply' | 'manual' | 'profile';

const verdictLabels: Record<Verdict, string> = {
  ok: 'תואם', review: 'לבדיקה', mismatch: 'לא תואם', duplicate: 'כפול', no_reply: 'בלי תשובה שמורה', manual: 'הוזן ידנית', profile: 'מהפרופיל',
};
const verdictHelp: Record<Verdict, string> = {
  ok: 'המספר והשם בתשובת יד2 תואמים לכרטיס',
  review: 'המספר תואם לתשובה, אבל שם המתווך לא מופיע בה. כדאי לוודא',
  mismatch: 'המספר בכרטיס שונה מהמספר שבתשובת יד2',
  duplicate: 'אותו מספר רשום אצל יותר ממתווך אחד',
  no_reply: 'נשמר מיד2 אבל אין תשובה שמורה להשוואה',
  manual: 'הוזן ידנית על ידי סופר אדמין או הלקוח',
  profile: 'נלקח מהפרופיל של המתווך',
};
const order: Verdict[] = ['mismatch', 'duplicate', 'review', 'no_reply', 'ok', 'manual', 'profile'];
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args);

const COUNT_KEY = 'toraff:broker-wa-audit-count';
const clampCount = (n: number) => Math.min(200, Math.max(1, Math.round(Number.isFinite(n) ? n : 30)));
const readCount = () => { try { const v = typeof window !== 'undefined' ? localStorage.getItem(COUNT_KEY) : null; return v ? clampCount(Number(v)) : 30; } catch { return 30; } };
type NextResult = { ok: boolean; count?: number; asked?: number; fresh?: number; busy?: number; unusable?: number; error?: string };

const AUDIT_ON_KEY = 'toraff:broker-wa-audit-on';
const readOn = () => { try { return typeof window !== 'undefined' && localStorage.getItem(AUDIT_ON_KEY) === '1'; } catch { return false; } };
const AUDIT_EVENT = 'toraff:broker-wa-audit-on';
function setAuditOnStored(on: boolean) { try { if (on) localStorage.setItem(AUDIT_ON_KEY, '1'); else localStorage.removeItem(AUDIT_ON_KEY); } catch { /* private mode */ } window.dispatchEvent(new Event(AUDIT_EVENT)); }
function useAuditOn() {
  const [on, setOn] = useState(readOn);
  useEffect(() => { const sync = () => setOn(readOn()); window.addEventListener(AUDIT_EVENT, sync); window.addEventListener('storage', sync); return () => { window.removeEventListener(AUDIT_EVENT, sync); window.removeEventListener('storage', sync); }; }, []);
  return on;
}

/** The audit and the sample keep checking in the background (survives closing the panel and refreshing) until stopped on purpose. */
function useBrokerWaAuditQueries() {
  const auditOn = useAuditOn();
  const audit = useQuery({
    queryKey: ['broker-wa-audit'], enabled: auditOn, staleTime: 60_000, refetchInterval: auditOn ? 120_000 : false, refetchIntervalInBackground: true, retry: 2,
    queryFn: async () => { const all: AuditRow[] = []; for (let from = 0; ; from += 1000) { const { data, error } = await rpc('audit_broker_whatsapp_contacts').range(from, from + 999); if (error) throw error; all.push(...((data ?? []) as AuditRow[])); if (!data || data.length < 1000) return all; } },
  });
  const sample = useQuery({
    queryKey: ['broker-wa-audit-sample'], refetchIntervalInBackground: true,
    queryFn: async () => { const { data, error } = await rpc('get_broker_wa_audit_sample'); if (error) throw error; return (data ?? []) as SampleRow[]; },
    refetchInterval: q => ((q.state.data as SampleRow[] | undefined)?.some(r => !r.result && isWaiting(r.job_status)) ? 30_000 : false),
  });
  return { auditOn, audit, sample };
}

/** Mounted outside the collapsible block so the checks go on while the panel is closed. */
export function BrokerWaAuditWatcher() { useBrokerWaAuditQueries(); return null; }

/** Step 1 audits saved numbers against their Yad2 reply; step 2 re-asks Yad2, through the dedicated scanner line only, about the next brokers in the WhatsApp invitation stack. */
export function BrokerWaAudit({ scannerActive, blockedReason, scannerPhone }: { scannerActive: boolean; blockedReason?: string | null; scannerPhone?: string | null }) {
  const qc = useQueryClient();
  const { auditOn, audit, sample } = useBrokerWaAuditQueries();
  const [show, setShow] = useState<Verdict | null>(null);
  const [confirming, setConfirming] = useState(false);
  const gate = useSuperAdminGate();
  const [count, setCountState] = useState(readCount);
  const [countText, setCountText] = useState(() => String(readCount()));
  const setCount = (raw: string) => {
    setCountText(raw);
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) return;
    const next = clampCount(n); setCountState(next);
    try { localStorage.setItem(COUNT_KEY, String(next)); } catch { /* private mode */ }
  };
  // The next brokers in the WhatsApp invitation stack, in the exact order the stack sends (same list and filter as the batch menu).
  const start = useMutation({
    mutationFn: async () => {
      const pending = await qc.fetchQuery({ queryKey: ['broker-contact-queue', gate.uid], staleTime: 60_000, queryFn: () => brokerWhatsAppRequest<{ brokers: ContactBroker[] }>('admin-broker-contact', { action: 'list' }) });
      const queue = await qc.fetchQuery({ queryKey: ['broker-invite-queue', gate.uid], staleTime: 15_000, queryFn: () => brokerWhatsAppRequest<{ items: QueueItem[] }>('admin-broker-contact', { action: 'queue_list' }) });
      const ids = batchCandidates(pending.brokers ?? [], 'whatsapp', queue.items ?? []).map(b => b.user_id);
      if (!ids.length) return { ok: true, count: 0 } as NextResult;
      const { data, error } = await rpc('start_broker_wa_audit_next', { _ids: ids.slice(0, 5000), _count: count }); if (error) throw error; return data as NextResult;
    },
    onSuccess: data => {
      setConfirming(false);
      if (!data.ok) { toast.error('קו הסריקה לא פעיל כרגע'); return; }
      if (!data.count) { toast.error(data.fresh ? 'כל המתווכים הבאים במחסנית כבר נבדקו לאחרונה' : 'לא נמצאו במחסנית מתווכים עם מודעה נוספת ביד2 לבדיקה'); return; }
      const notes = [data.fresh ? `${data.fresh} דולגו כי נבדקו לאחרונה` : '', data.unusable ? `${data.unusable} בלי מודעה נוספת לבדיקה` : ''].filter(Boolean).join(', ');
      toast.success(`נכנסו לתור ${data.count} הבאים במחסנית${notes ? `. ${notes}` : ''}`);
      void qc.invalidateQueries({ queryKey: ['broker-wa-audit-sample'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = audit.data ?? [];
  const counts = order.map(v => [v, rows.filter(r => r.verdict === v).length] as const).filter(([, n]) => n > 0);
  const listed = show ? rows.filter(r => r.verdict === show) : [];
  const s = sample.data ?? [];
  const label = count === 1 ? 'מתווך אחד' : `${count} מתווכים`;
  const sCount = { match: s.filter(r => r.result === 'match').length, mismatch: s.filter(r => r.result === 'mismatch').length, none: s.filter(r => r.result === 'no_phone' || (!r.result && !isWaiting(r.job_status))).length, waiting: s.filter(r => !r.result && isWaiting(r.job_status)).length };

  return <div className="space-y-2 border-t pt-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <ShieldCheck className="h-4 w-4 text-primary" />
      <b>בדיקת התאמת מספרים</b>
      <Button size="sm" variant="outline" disabled={audit.isFetching} onClick={() => { if (!auditOn) setAuditOnStored(true); else void audit.refetch(); }}>{audit.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : auditOn ? 'רענון הבדיקה' : 'הרצת בדיקה'}</Button>
      {auditOn && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setAuditOnStored(false); void qc.cancelQueries({ queryKey: ['broker-wa-audit'] }); }}>עצירת הבדיקה</Button>}
      {/* The scanner line at the end of the row: every recheck goes out from it. */}
      <span className="ms-auto text-xs text-muted-foreground">קו לסריקה <span dir="ltr" className="inline-block font-semibold tabular-nums text-foreground">{scannerPhone || 'לא זוהה'}</span></span>
    </div>
    {auditOn && <p className="text-xs text-muted-foreground">הבדיקה פועלת ברקע ומתעדכנת כל 2 דקות, גם אחרי סגירה או רענון. עוצרים רק בכפתור.</p>}
    {audit.error && <p className="text-xs text-destructive">הבדיקה נכשלה: {(audit.error as { message?: string }).message ?? "שגיאה לא ידועה"}</p>}
    {audit.data && <div className="flex flex-wrap gap-1.5">
      {counts.map(([v, n]) => <button key={v} type="button" title={verdictHelp[v]} onClick={() => setShow(show === v ? null : v)} className={`rounded-full border px-2 py-0.5 text-xs ${show === v ? 'border-primary bg-primary/10 text-primary' : ''} ${v === 'mismatch' || v === 'duplicate' ? 'text-destructive' : v === 'ok' ? 'text-lead-whatsapp' : ''}`}>{verdictLabels[v]} ({n})</button>)}
      <span className="text-xs text-muted-foreground self-center">סך הכול {rows.length} מספרים שמורים</span>
    </div>}
    {show && <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{verdictHelp[show]}</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {listed.map(r => <li key={r.broker_id} className="rounded-md bg-background/60 p-1.5">
          <div className="flex flex-wrap items-center gap-2"><b>{r.full_name || 'מתווך ללא שם'}</b><span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.whatsapp_phone)}</span>{r.reply_phone && r.reply_phone !== r.whatsapp_phone && <span className="text-xs text-destructive">בתשובה: <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.reply_phone)}</span></span>}{r.dup_count > 1 && <span className="text-xs text-destructive">רשום אצל {r.dup_count} מתווכים</span>}</div>
          {r.reply_text && <p className="line-clamp-2 text-xs text-muted-foreground">{r.reply_text}</p>}
        </li>)}
      </ul>
    </div>}

    <div className="flex flex-wrap items-center gap-2 pt-1">
      <b>בדיקה חוזרת ביד2</b>
      {!confirming ? <span className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" disabled={!scannerActive || start.isPending || sCount.waiting > 0} title={!scannerActive ? 'קו הסריקה צריך להיות פעיל' : 'הבאים בתור במחסנית הזמנות הוואטסאפ'} onClick={() => setConfirming(true)}>בדיקה חוזרת ל {label}</Button>
          <Input type="number" inputMode="numeric" min={1} max={200} aria-label="כמה מתווכים לבדוק (עד 200)" title="כמה מתווכים לבדוק (עד 200)" className="h-8 w-16 px-1.5 text-center tabular-nums" value={countText} onChange={e => setCount(e.target.value)} onBlur={() => setCountText(String(count))} />
        </span>
        : <span className="flex flex-wrap items-center gap-2"><span className="text-xs">הפניות יישלחו רק מקו הסריקה, ל{count === 1 ? 'מתווך הבא' : `${count} הבאים`} במחסנית ההזמנות שלא נבדקו לאחרונה, אחד אחרי השני עוד היום. המספרים בכרטיסים לא ישתנו.</span><Button size="sm" className="btn-green-3d" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `התחלת בדיקה של ${label}`}</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>ביטול</Button></span>}
    </div>
    {!scannerActive && blockedReason && <p className="text-xs text-destructive">{blockedReason}</p>}
    {scannerActive && sCount.waiting > 0 && <p className="text-xs text-muted-foreground">נבדקים עכשיו מקו הסריקה, אחד אחרי השני. בדיקה חדשה תיפתח כשהנוכחית תסתיים.</p>}
    {s.length > 0 && <div className="space-y-1">
      <p role="status" className="text-xs"><b className="tabular-nums">נבדקו {s.length - sCount.waiting}/{s.length}</b> · <span className="text-lead-whatsapp">תואם {sCount.match}</span> · <span className="text-destructive">לא תואם {sCount.mismatch}</span> · בלי מספר בתשובה {sCount.none} · ממתינים {sCount.waiting}</p>
      <BulkFixNumbers rows={s.filter(r => r.result === 'mismatch' && !!r.found_phone).map(r => ({ brokerId: r.broker_id, phone: r.found_phone! }))} />
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {s.filter(r => r.result === 'mismatch').concat(s.filter(r => r.result !== 'mismatch')).map(r => <li key={r.broker_id} className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-1.5">
          <b>{r.full_name || 'מתווך ללא שם'}</b>
          <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.saved_phone)}</span>
          <span className={`text-xs ${r.result === 'match' ? 'text-lead-whatsapp' : r.result === 'mismatch' ? 'text-destructive' : 'text-muted-foreground'}`}>{sampleLabel(r)}</span>
          <BrokerWaReplyName brokerId={r.broker_id} />
          {r.result === 'mismatch' && r.found_phone && <><span className="text-xs">ביד2 עכשיו: <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.found_phone)}</span></span><FixNumber brokerId={r.broker_id} phone={r.found_phone} /></>}
        </li>)}
      </ul>
    </div>}
  </div>;
}

/** A mismatch found in Yad2: replace the saved number with the one Yad2 gives now, after an inline confirmation. */
export function FixNumber({ brokerId, phone }: { brokerId: string; phone: string }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: () => brokerWhatsAppRequest<{ ok?: boolean; error?: string }>('broker-whatsapp-worker', { action: 'save_contact', broker_id: brokerId, phone }),
    onSuccess: data => { if (data.error) { toast.error(data.error); return; } setDone(true); setConfirming(false); toast.success('המספר עודכן בכרטיס'); void qc.invalidateQueries({ queryKey: ['broker-wa-audit'] }); void qc.invalidateQueries({ queryKey: ['admin-invite-delivery'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (done) return <span className="text-xs text-lead-whatsapp">עודכן</span>;
  return !confirming ? <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setConfirming(true)}>עדכון המספר בכרטיס</Button>
    : <span className="flex items-center gap-1"><Button size="sm" className="btn-green-3d h-7 px-2 text-xs" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'עדכון של מספר 1'}</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setConfirming(false)}>ביטול</Button></span>;
}

/** Every number Yad2 gave differently in the sample, saved to the cards at once after one green confirmation. */
function BulkFixNumbers({ rows }: { rows: { brokerId: string; phone: string }[] }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; failed: number } | null>(null);
  const [finished, setFinished] = useState<Set<string>>(new Set());
  const left = rows.filter(r => !finished.has(r.brokerId));
  const run = async () => {
    setConfirming(false);
    let done = 0; let failed = 0;
    setProgress({ done, failed });
    for (const row of left) {
      try {
        const data = await brokerWhatsAppRequest<{ ok?: boolean; error?: string }>('broker-whatsapp-worker', { action: 'save_contact', broker_id: row.brokerId, phone: row.phone });
        if (data.error) failed += 1; else { done += 1; setFinished(prev => new Set(prev).add(row.brokerId)); }
      } catch { failed += 1; }
      setProgress({ done, failed });
    }
    setProgress(null);
    if (done) toast.success(done === 1 ? 'מספר אחד עודכן בכרטיס' : `עודכנו ${done} מספרים בכרטיסים`);
    if (failed) toast.error(failed === 1 ? 'מספר אחד לא עודכן' : `${failed} מספרים לא עודכנו`);
    void qc.invalidateQueries({ queryKey: ['broker-wa-audit'] });
    void qc.invalidateQueries({ queryKey: ['admin-invite-delivery'] });
  };
  if (!left.length && !progress) return null;
  return <div className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-1.5">
    {progress ? <span className="flex items-center gap-2 text-xs"><Loader2 className="h-3.5 w-3.5 animate-spin" />מעדכנת {progress.done + progress.failed} מתוך {left.length + progress.done}</span>
      : !confirming ? <Button size="sm" variant="outline" className="h-8" onClick={() => setConfirming(true)}>עדכון כל המספרים לפי יד2 ({left.length})</Button>
      : <><span className="text-xs">המספר בכל כרטיס יוחלף במספר שיד2 נתנה עכשיו.</span><Button size="sm" className="btn-green-3d h-8" onClick={() => void run()}>עדכון {left.length === 1 ? 'מספר אחד' : `${left.length} מספרים`}</Button><Button size="sm" variant="ghost" className="h-8" onClick={() => setConfirming(false)}>ביטול</Button></>}
  </div>;
}

function isWaiting(status: string) { return ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(status); }
function sampleLabel(r: SampleRow) {
  if (r.result === 'match') return r.name_ok === false ? 'תואם, השם לא הופיע בתשובה' : 'תואם';
  if (r.result === 'mismatch') return 'לא תואם';
  if (r.result === 'no_phone') return 'אין מספר בתשובה';
  return isWaiting(r.job_status) ? 'ממתין לתשובה' : 'לא התקבלה תשובה';
}
