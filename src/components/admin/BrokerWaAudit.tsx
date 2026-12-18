import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { formatPhoneDisplay } from '@/lib/formatPhone';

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

/** Step 1 audits saved numbers against their Yad2 reply; step 2 re-asks Yad2 for a random sample through the dedicated scanner line only. */
export function BrokerWaAudit({ scannerActive }: { scannerActive: boolean }) {
  const qc = useQueryClient();
  const [auditOn, setAuditOn] = useState(false);
  const [show, setShow] = useState<Verdict | null>(null);
  const [confirming, setConfirming] = useState(false);
  const audit = useQuery({
    queryKey: ['broker-wa-audit'], enabled: auditOn, staleTime: 60_000,
    queryFn: async () => { const { data, error } = await rpc('audit_broker_whatsapp_contacts'); if (error) throw error; return (data ?? []) as AuditRow[]; },
  });
  const sample = useQuery({
    queryKey: ['broker-wa-audit-sample'],
    queryFn: async () => { const { data, error } = await rpc('get_broker_wa_audit_sample'); if (error) throw error; return (data ?? []) as SampleRow[]; },
    refetchInterval: q => ((q.state.data as SampleRow[] | undefined)?.some(r => !r.result && isWaiting(r.job_status)) ? 30_000 : false),
  });
  const start = useMutation({
    mutationFn: async () => { const { data, error } = await rpc('start_broker_wa_audit_sample', { _count: 30 }); if (error) throw error; return data as { ok: boolean; count?: number; error?: string }; },
    onSuccess: data => {
      setConfirming(false);
      if (!data.ok) { toast.error(data.error === 'sample_running' ? 'יש כבר דגימה שרצה. אפשר להתחיל חדשה אחרי שתסתיים' : 'קו הסריקה לא פעיל כרגע'); return; }
      if (!data.count) { toast.error('לא נמצאו מתווכים עם מודעה נוספת ביד2 לבדיקה'); return; }
      toast.success(`נכנסו לתור ${data.count} בדיקות חוזרות מקו הסריקה`);
      void qc.invalidateQueries({ queryKey: ['broker-wa-audit-sample'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = audit.data ?? [];
  const counts = order.map(v => [v, rows.filter(r => r.verdict === v).length] as const).filter(([, n]) => n > 0);
  const listed = show ? rows.filter(r => r.verdict === show) : [];
  const s = sample.data ?? [];
  const sCount = { match: s.filter(r => r.result === 'match').length, mismatch: s.filter(r => r.result === 'mismatch').length, none: s.filter(r => r.result === 'no_phone' || (!r.result && !isWaiting(r.job_status))).length, waiting: s.filter(r => !r.result && isWaiting(r.job_status)).length };

  return <div className="space-y-2 border-t pt-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <ShieldCheck className="h-4 w-4 text-primary" />
      <b>בדיקת התאמת מספרים</b>
      <Button size="sm" variant="outline" disabled={audit.isFetching} onClick={() => { setAuditOn(true); void audit.refetch(); }}>{audit.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : auditOn ? 'רענון הבדיקה' : 'הרצת בדיקה'}</Button>
    </div>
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
      <b>דגימה חוזרת ביד2</b>
      {!confirming ? <Button size="sm" variant="outline" disabled={!scannerActive || start.isPending || sCount.waiting > 0} title={!scannerActive ? 'קו הסריקה צריך להיות פעיל' : undefined} onClick={() => setConfirming(true)}>בדיקה חוזרת של 30 מתווכים</Button>
        : <span className="flex flex-wrap items-center gap-2"><span className="text-xs">הפניות יישלחו רק מקו הסריקה, למודעה אחרת של כל מתווך. המספרים בכרטיסים לא ישתנו.</span><Button size="sm" className="btn-green-3d" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'התחלת בדיקה של 30 מתווכים'}</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>ביטול</Button></span>}
    </div>
    {s.length > 0 && <div className="space-y-1">
      <p className="text-xs"><span className="text-lead-whatsapp">תואם {sCount.match}</span> · <span className="text-destructive">לא תואם {sCount.mismatch}</span> · בלי מספר בתשובה {sCount.none} · ממתינים {sCount.waiting}</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {s.filter(r => r.result === 'mismatch').concat(s.filter(r => r.result !== 'mismatch')).map(r => <li key={r.broker_id} className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-1.5">
          <b>{r.full_name || 'מתווך ללא שם'}</b>
          <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.saved_phone)}</span>
          <span className={`text-xs ${r.result === 'match' ? 'text-lead-whatsapp' : r.result === 'mismatch' ? 'text-destructive' : 'text-muted-foreground'}`}>{sampleLabel(r)}</span>
          {r.result === 'mismatch' && r.found_phone && <span className="text-xs">ביד2 עכשיו: <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(r.found_phone)}</span></span>}
        </li>)}
      </ul>
    </div>}
  </div>;
}

function isWaiting(status: string) { return ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(status); }
function sampleLabel(r: SampleRow) {
  if (r.result === 'match') return r.name_ok === false ? 'תואם, השם לא הופיע בתשובה' : 'תואם';
  if (r.result === 'mismatch') return 'לא תואם';
  if (r.result === 'no_phone') return 'אין מספר בתשובה';
  return isWaiting(r.job_status) ? 'ממתין לתשובה' : 'לא התקבלה תשובה';
}
