import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Loader2, MessageCircle, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

type Row = { user_id: string; name: string; status: string; text: string; whatsapp: string; error?: string };
const STATUS_HE: Record<string, string> = { new: 'חדש', active: 'פעיל', dormant: 'רדום', stuck: 'תקוע' };
const WA_NOTE: Record<string, string> = { free: 'כתב לריטה ב 24 השעות האחרונות', template: 'בתבנית המאושרת', waiting_template: 'לא יישלח: התבנית עוד לא אושרה ב Meta', none: 'לא יישלח: אין נייד או שהוואטסאפ הרשמי לא זמין' };
const BATCH = 25;
const willWa = (w: string) => w === 'free' || w === 'template';

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-engage', { body });
  if (error && /Failed to send a request/i.test(error.message)) throw new Error('פונקציית ההזמנה עוד לא הופעלה. צריך להריץ את rita-engage בדף ההרצות.');
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Super Admin, inline under the tabs: Rita writes each chosen user the exact message that will be sent, for review and edit. Nothing goes out before the final green approval. */
export function RitaInvitePanel({ ids, factsOf, nameOf, onClose, onDone }: {
  ids: string[];
  factsOf: (id: string) => { status: string; facts: string };
  nameOf: (id: string) => string;
  onClose: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');
  const [sending, setSending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [template, setTemplate] = useState('');
  const [body, setBody] = useState('');
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => { boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  useEffect(() => {
    let stop = false;
    (async () => {
      for (let i = 0; i < ids.length && !stop; i += BATCH) {
        const items = ids.slice(i, i + BATCH).map(id => ({ user_id: id, ...factsOf(id) }));
        try {
          const data = await call({ action: 'preview', items });
          setTemplate(data.template); setBody(data.body ?? '');
          const statusOf = new Map(items.map(x => [x.user_id, x.status]));
          if (!stop) setRows(r => [...r, ...(data.items as Row[]).filter(x => !x.error).map(x => ({ ...x, name: x.name || nameOf(x.user_id), status: statusOf.get(x.user_id) ?? '' }))]);
        } catch (e) { setFailed(e instanceof Error ? e.message : 'ההכנה נכשלה'); break; }
      }
      if (!stop) setLoading(false);
    })();
    return () => { stop = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const waCount = rows.filter(r => willWa(r.whatsapp)).length;
  const send = async () => {
    setSending(true);
    let app = 0, wa = 0, bad = 0;
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const data = await call({ action: 'send', items: rows.slice(i, i + BATCH).map(r => ({ user_id: r.user_id, text: r.text })) });
        for (const r of data.results as { app: boolean; whatsapp: string }[]) { if (r.app) app++; if (r.whatsapp.startsWith('sent')) wa++; if (r.whatsapp === 'failed') bad++; }
      }
      toast.success(`נשלח: ${app} בצ'אט של ריטה${wa ? `, ${wa} גם בוואטסאפ` : ''}`);
      if (bad) toast.error(`${bad} הודעות וואטסאפ לא נשלחו`);
      void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] });
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); }
    finally { setSending(false); setConfirm(false); }
  };
  const register = async () => { try { const d = await call({ action: 'register' }); setTemplate(d.status); toast.success('התבנית נשלחה לאישור Meta'); } catch (e) { toast.error(e instanceof Error ? e.message : 'הרישום נכשל'); } };
  const full = (r: Row) => (body || 'היי {{1}}, כאן ריטה מצוות TORAFF.\n\n{{2}}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.').replace('{{1}}', r.name).split('{{2}}');

  return <section ref={boxRef} dir="rtl" className="scroll-mt-24 my-2 rounded-2xl border border-success/40 bg-success/5 p-3 text-right">
    <div className="mb-2 flex items-center gap-2">
      <h3 className="flex-1 text-sm font-bold">הזמנה אישית של ריטה ({ids.length})</h3>
      <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="סגירה" disabled={sending} onClick={onClose}><X className="h-4 w-4" /></button>
    </div>
    <p className="mb-2 text-xs text-muted-foreground">אלה ההודעות המדויקות שיישלחו. אפשר לערוך את החלק האישי או להסיר משתמש. שום דבר לא נשלח לפני האישור הסופי למטה.</p>
    {template && template !== 'APPROVED' && <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
      <span className="flex-1">{template === 'NOT_REGISTERED' ? 'תבנית הוואטסאפ עוד לא נשלחה לאישור Meta.' : 'תבנית הוואטסאפ ממתינה לאישור Meta.'} בינתיים וואטסאפ יגיע רק למי שכתב לריטה במהלך 24 השעות האחרונות. כל השאר יקבלו את ההודעה בצ'אט של ריטה במערכת.</span>
      {template === 'NOT_REGISTERED' && <Button size="sm" variant="outline" className="h-7" onClick={() => void register()}>שליחה לאישור Meta</Button>}
    </div>}
    {failed && <p role="alert" className="mb-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">{failed}</p>}
    <ul className="space-y-2">
      {rows.map(r => { const [head, tail] = full(r); return <li key={r.user_id} className="rounded-xl border bg-background p-2.5 text-sm">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="font-semibold">{r.name}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{STATUS_HE[r.status] ?? r.status}</span>
          <button type="button" className="ms-auto text-muted-foreground hover:text-destructive" aria-label={`הסרת ${r.name}`} disabled={sending} onClick={() => setRows(x => x.filter(y => y.user_id !== r.user_id))}><X className="h-4 w-4" /></button>
        </div>
        <div className="rounded-lg bg-muted/40 p-2 text-sm leading-relaxed">
          <p className="whitespace-pre-line text-muted-foreground">{head.trim()}</p>
          <textarea dir="rtl" aria-label={`ההודעה ל${r.name}`} className="my-1 w-full resize-none rounded-md border bg-background p-1.5 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-primary" rows={3} value={r.text} disabled={sending} onChange={e => setRows(x => x.map(y => y.user_id === r.user_id ? { ...y, text: e.target.value } : y))} />
          <p className="whitespace-pre-line text-muted-foreground">{(tail ?? '').trim()}</p>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
          <span className="flex items-center gap-1 text-green-700"><MessageCircle className="h-3 w-3" aria-hidden />צ'אט ריטה במערכת<Check className="h-3 w-3" aria-label="יישלח" /></span>
          <span className={`flex items-center gap-1 ${willWa(r.whatsapp) ? 'text-green-700' : 'text-muted-foreground'}`}><WhatsAppIcon className="h-3 w-3" />{willWa(r.whatsapp) ? <>וואטסאפ, {WA_NOTE[r.whatsapp]}<Check className="h-3 w-3" aria-label="יישלח" /></> : WA_NOTE[r.whatsapp] ?? 'לא יישלח'}</span>
        </div>
      </li>; })}
      {loading && !failed && <li role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />ריטה כותבת הודעה אישית לכל אחד ({rows.length} מתוך {ids.length})…</li>}
    </ul>
    {!loading && rows.length > 0 && (confirm
      ? <div className="mt-3 rounded-xl border border-success/50 bg-background p-2.5">
          <p className="mb-2 text-sm font-semibold">{`לשלוח ${rows.length} הודעות? כולן בצ'אט של ריטה${waCount ? `, ${waCount} מהן גם בוואטסאפ` : ', בלי וואטסאפ'}.`}</p>
          <div className="flex gap-2">
            <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={sending} onClick={() => void send()}>{sending ? 'שולחת…' : `אישור ושליחה (${rows.length})`}</Button>
            <Button variant="ghost" disabled={sending} onClick={() => setConfirm(false)}>ביטול</Button>
          </div>
        </div>
      : <Button className="mt-3 w-full bg-success text-success-foreground hover:bg-success/90" onClick={() => setConfirm(true)}>שליחה ({rows.length})</Button>)}
  </section>;
}
