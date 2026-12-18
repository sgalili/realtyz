import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarClock, Check, Hourglass, Loader2, Send, X } from 'lucide-react';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { OfficialWaAvatar } from '@/components/campaigns/WhatsAppAccountIdentity';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { RitaAvatar } from '@/components/RitaAvatar';

type Row = { user_id: string; name: string; status: string; text: string; phone: boolean; open: boolean; error?: string };
type Tpl = { name: string; label: string; body: string; vars: number };
const STATUS_HE: Record<string, string> = { waiting: 'ממתין', new: 'חדש', active: 'פעיל', dormant: 'רדום', stuck: 'תקוע' };
const BATCH = 25;
type Scheduled = { id: string; name: string; send_at: string; text: string };
const pad = (n: number) => String(n).padStart(2, '0');
/** WhatsApp style text: *word* shows bold. */
function waRich(text: string) {
  return text.split(/(\*[^*\n]+\*)/g).map((part, i) => /^\*[^*\n]+\*$/.test(part) ? <b key={i}>{part.slice(1, -1)}</b> : part);
}

/** Tomorrow at 10:00 local time, as values for the date and time fields. */
function tomorrowAtTen() { const d = new Date(Date.now() + 86400000); return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: '10:00' }; }
const whenHe = (iso: string) => new Date(iso).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-engage', { body });
  if (error && /Failed to send a request/i.test(error.message)) throw new Error('פונקציית ההזמנה עוד לא הופעלה. צריך להריץ את rita-engage בדף ההרצות.');
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Super Admin, inline under the tabs: Rita writes each chosen user the exact message that will be sent, for review and edit. Nothing goes out before the final green approval. */
export function RitaInvitePanel({ ids, factsOf, nameOf, onClose, onDone, reminderOf = () => false }: {
  ids: string[];
  /** One button for everyone: who was already invited gets the ready next step reminder; the rest get a newly written first invitation. */
  reminderOf?: (id: string) => boolean;
  factsOf: (id: string) => { status: string; facts: string; line?: string; fixed?: string };
  nameOf: (id: string) => string;
  onClose: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [body, setBody] = useState('');
  // TORAFF's official line is the default (an approved template chosen here); the personal WhatsApp only when picked.
  const [via, setVia] = useState<'personal' | 'official'>('official');
  const [templates, setTemplates] = useState<Tpl[]>([]);
  const [tplName, setTplName] = useState('');
  const [personalReady, setPersonalReady] = useState(true);
  const tpl = templates.find(t => t.name === tplName) ?? templates[0] ?? null;
  const [mode, setMode] = useState<'now' | 'later'>('now');
  const [slot, setSlot] = useState(tomorrowAtTen);
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  const at = new Date(`${slot.date}T${slot.time}`);
  const atValid = !Number.isNaN(at.getTime()) && at.getTime() > Date.now();
  const loadScheduled = () => { void call({ action: 'scheduled' }).then(d => setScheduled(d.items ?? [])).catch(() => undefined); };
  useEffect(loadScheduled, []);
  const cancelScheduled = async (id: string) => { try { await call({ action: 'cancel', ids: [id] }); setScheduled(x => x.filter(y => y.id !== id)); toast.success('ההזמנה המתוזמנת בוטלה'); } catch (e) { toast.error(e instanceof Error ? e.message : 'הביטול נכשל'); } };
  const boxRef = useRef<HTMLElement>(null);
  // Fill the screen from just under the pinned tabs down to the bottom edge; the list scrolls inside.
  const [fill, setFill] = useState<{ top: number; max: number }>({ top: 96, max: 9999 });
  useEffect(() => {
    const tabs = document.querySelector('[aria-label="סינון משתמשים לפי מצב"]');
    setFill(f => ({ ...f, top: tabs ? Math.round(tabs.getBoundingClientRect().height) + 4 : f.top }));
    const measure = () => { const box = boxRef.current; if (box) setFill(f => ({ ...f, max: Math.max(320, window.innerHeight - Math.max(0, box.getBoundingClientRect().top) - 8) })); };
    requestAnimationFrame(() => boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    const settle = window.setTimeout(measure, 600);
    window.addEventListener('resize', measure);
    return () => { window.clearTimeout(settle); window.removeEventListener('resize', measure); };
  }, []);
  useEffect(() => {
    let stop = false;
    (async () => {
      for (let i = 0; i < ids.length && !stop; i += BATCH) {
        const items = ids.slice(i, i + BATCH).map(id => { const f = factsOf(id); return { user_id: id, status: f.status, facts: f.facts, ...(f.fixed ? { text: f.fixed } : reminderOf(id) && f.line ? { text: f.line } : {}) }; });
        try {
          const data = await call({ action: 'preview', items });
          setBody(data.body ?? ''); setPersonalReady(data.personal_ready !== false); setTemplates(data.templates ?? []);
          const statusOf = new Map(items.map(x => [x.user_id, x.status]));
          if (!stop) setRows(r => [...r, ...(data.items as Row[]).filter(x => !x.error).map(x => ({ ...x, name: x.name || nameOf(x.user_id), status: statusOf.get(x.user_id) ?? '' }))]);
        } catch (e) { setFailed(e instanceof Error ? e.message : 'ההכנה נכשלה'); break; }
      }
      if (!stop) setLoading(false);
    })();
    return () => { stop = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // What happens on WhatsApp for each person, in plain words.
  // ok: will be sent; pending: waits for something (a template's approval); otherwise not sent.
  const waOf = (r: Row): { ok: boolean; pending?: boolean; note: string } => {
    if (!r.phone) return { ok: false, note: 'לא יישלח: אין מספר נייד' };
    if (via === 'personal') return personalReady ? { ok: true, note: 'יישלח מהוואטסאפ האישי שלך' } : { ok: false, note: 'לא יישלח: הוואטסאפ האישי לא מחובר' };
    // Within a day of their last message to the official number, Meta allows any free text, no template needed.
    if (r.open) return { ok: true, note: 'יישלח כהודעה רגילה, כי יש שיחה פתוחה מהיממה האחרונה' };
    return tpl ? { ok: true, note: `יישלח בתבנית "${tpl.label}"` } : { ok: false, pending: true, note: 'ממתין לתבנית מאושרת של Meta' };
  };
  const waCount = rows.filter(r => waOf(r).ok).length;
  const channelArgs = { via, ...(via === 'official' && tpl ? { template: tpl.name } : {}) };
  const schedule = async () => {
    setSending(true);
    try {
      let total = 0;
      for (let i = 0; i < rows.length; i += BATCH) {
        const data = await call({ action: 'schedule', ...channelArgs, send_at: at.toISOString(), items: rows.slice(i, i + BATCH).map(r => ({ user_id: r.user_id, text: r.text })) });
        total += Number(data.scheduled ?? 0);
      }
      toast.success(`${total} הזמנות תוזמנו ל${whenHe(at.toISOString())}`);
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'התזמון נכשל'); }
    finally { setSending(false); setConfirm(false); }
  };
  const send = async () => {
    setSending(true);
    let app = 0, wa = 0, bad = 0, queued = 0, lastAt = '';
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const data = await call({ action: 'send', ...channelArgs, items: rows.slice(i, i + BATCH).map(r => ({ user_id: r.user_id, text: r.text })) });
        for (const r of data.results as { app: boolean; whatsapp: string; send_at?: string }[]) { if (r.app) app++; if (r.whatsapp.startsWith('sent')) wa++; if (r.whatsapp === 'failed') bad++; if (r.whatsapp === 'queued') { queued++; if (r.send_at && r.send_at > lastAt) lastAt = r.send_at; } }
      }
      if (app) toast.success(`נשלח עכשיו: ${app} בצ'אט של ריטה${wa ? `, ${wa} גם בוואטסאפ` : ''}`);
      // The personal number sends slowly so it is not blocked: the rest wait in the queue (cancel in the scheduled list).
      if (queued) toast.success(`${queued} הודעות בתור ויישלחו בהדרגה מהוואטסאפ האישי, עד ${whenHe(lastAt)}`, { duration: 10000 });
      if (bad) toast.error(`${bad} הודעות וואטסאפ לא נשלחו`);
      void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] });
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); }
    finally { setSending(false); setConfirm(false); }
  };
  const full = (r: Row) => (via === 'official' && tpl && !r.open ? tpl.body : body || 'היי {{1}}, כאן ריטה מצוות TORAFF.\n\n{{2}}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.').replace('{{1}}', r.name).split('{{2}}');

  return <section ref={boxRef} dir="rtl" className="my-2 flex flex-col rounded-2xl border border-success/40 bg-success/5 p-3 text-right" style={{ scrollMarginTop: fill.top, maxHeight: fill.max }}>
    <div className="mb-2 flex shrink-0 items-center gap-2">
      <h3 className="flex-1 text-sm font-bold">ההודעה הבאה לכל אחד ({ids.length})</h3>
      <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="סגירה" disabled={sending} onClick={onClose}><X className="h-4 w-4" /></button>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
    <p className="mb-2 text-xs text-muted-foreground">אלה ההודעות המדויקות שיישלחו. אפשר לערוך את החלק האישי או להסיר משתמש. שום דבר לא נשלח לפני האישור הסופי למטה.</p>
    {/* How it goes out on WhatsApp: the personal line by default, or Rita's official number with an approved template. */}
    <div className="mb-2 space-y-1.5">
      <div className="flex gap-1 rounded-full bg-muted p-1 text-sm" role="radiogroup" aria-label="מאיזה וואטסאפ לשלוח">
        {([['personal', 'הוואטסאפ האישי שלי'], ['official', 'הוואטסאפ הרשמי של TORAFF']] as const).map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={via === key} disabled={sending} onClick={() => { setVia(key); setConfirm(false); }} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 ${via === key ? 'bg-background font-semibold shadow-sm' : 'text-muted-foreground'}`}>{key === 'personal' ? <IdentityAvatar who="self" className="h-6 w-6 shrink-0 rounded-full object-cover" /> : <OfficialWaAvatar className="h-6 w-6" />}{label}</button>)}
      </div>
      {via === 'official' && (templates.length
        ? <label className="flex items-center gap-2 text-sm"><span className="shrink-0 text-muted-foreground">תבנית</span>
            <select value={tpl?.name ?? ''} disabled={sending} onChange={e => { setTplName(e.target.value); setConfirm(false); }} className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-2">{templates.map(t => <option key={t.name} value={t.name}>{t.label}</option>)}</select>
          </label>
        : !loading && <p className="text-xs text-muted-foreground">אין כרגע תבנית מאושרת מתאימה. מי שכתב לריטה ב 24 השעות האחרונות יקבל הודעה רגילה, וכולם יקבלו אותה בצ'אט של ריטה במערכת.</p>)}
    </div>
    {scheduled.length > 0 && <details className="mb-2 rounded-lg border bg-background p-2 text-xs">
      <summary className="flex cursor-pointer items-center gap-1.5 font-semibold"><CalendarClock className="h-3.5 w-3.5 text-primary" />הזמנות מתוזמנות שעוד לא נשלחו ({scheduled.length})</summary>
      <ul className="mt-1.5 divide-y">{scheduled.map(x => <li key={x.id} className="flex items-center gap-2 py-1.5">
        <span className="min-w-0 flex-1"><span className="font-semibold">{x.name || 'משתמש'}</span> · {whenHe(x.send_at)}<span className="block truncate text-muted-foreground">{x.text}</span></span>
        <button type="button" className="text-muted-foreground hover:text-destructive" aria-label={`ביטול ההזמנה ל${x.name}`} onClick={() => void cancelScheduled(x.id)}><X className="h-3.5 w-3.5" /></button>
      </li>)}</ul>
    </details>}
    {failed && <p role="alert" className="mb-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">{failed}</p>}
    <ul className="space-y-2">
      {rows.map(r => { const [head, tail] = full(r); return <li key={r.user_id} className="rounded-xl border bg-background p-2.5 text-sm">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="font-semibold">{r.name}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{STATUS_HE[r.status] ?? r.status}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${reminderOf(r.user_id) ? 'bg-amber-500/15 text-amber-800' : 'bg-success/15 text-success'}`}>{reminderOf(r.user_id) ? 'תזכורת לצעד הבא' : 'הזמנה ראשונה'}</span>
          <button type="button" className="ms-auto text-muted-foreground hover:text-destructive" aria-label={`הסרת ${r.name}`} disabled={sending} onClick={() => setRows(x => x.filter(y => y.user_id !== r.user_id))}><X className="h-4 w-4" /></button>
        </div>
        {/* Looks exactly like the message on the user's WhatsApp: Rita's chat header, wallpaper and a white bubble; the personal part is edited in place. */}
        <div dir="rtl" className="overflow-hidden rounded-xl border border-black/5">
          <div className="flex items-center gap-2 bg-[#008069] px-2.5 py-1.5 text-white">
            <RitaAvatar className="h-7 w-7" />
            <span className="min-w-0 leading-tight"><span className="block text-[13px] font-semibold">{via === 'personal' ? 'מהוואטסאפ האישי שלך' : 'ריטה · TORAFF'}</span><span className="block text-[10px] opacity-80">{via === 'personal' ? 'כך זה ייראה אצל המשתמש' : 'חשבון עסקי רשמי'}</span></span>
          </div>
          <div className="bg-[#efeae2] p-2.5" style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,.035) 1px, transparent 1px)', backgroundSize: '14px 14px' }}>
            <div className="relative me-6 rounded-lg rounded-tr-none bg-white px-2.5 pb-4 pt-1.5 text-[14px] leading-relaxed text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,.13)]">
              <span aria-hidden className="absolute -right-2 top-0 h-0 w-0 border-l-[8px] border-t-[8px] border-l-transparent border-t-white" />
              <p className="whitespace-pre-line">{head.trim()}</p>
              {/* As WhatsApp shows it (*bold* in bold, paragraphs apart); a tap opens it for editing. */}
              {tail !== undefined && (editing === r.user_id ? <textarea dir="rtl" aria-label={`ההודעה ל${r.name}`} className="my-1 w-full resize-none rounded-md border border-dashed border-[#008069]/40 bg-[#f7fdf9] p-1.5 text-[14px] leading-relaxed text-[#111b21] outline-none [field-sizing:content] focus:border-solid focus:border-[#008069]" rows={4} autoFocus value={r.text} onBlur={() => setEditing(null)} disabled={sending} onChange={e => setRows(x => x.map(y => y.user_id === r.user_id ? { ...y, text: e.target.value } : y))} /> : <button type="button" disabled={sending} title="לחיצה לעריכה" onClick={() => setEditing(r.user_id)} className="my-1 block w-full whitespace-pre-line rounded-md border border-dashed border-[#008069]/40 bg-[#f7fdf9] p-1.5 text-right text-[14px] leading-relaxed text-[#111b21]">{waRich(r.text)}</button>)}
              <p className="whitespace-pre-line">{(tail ?? '').trim()}</p>
              <span className="absolute bottom-1 left-2 text-[10px] text-[#667781]">{new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
          {(() => { const w = waOf(r); return <span className={`flex items-center gap-1 ${w.ok ? 'text-green-700' : w.pending ? 'text-amber-700' : 'text-destructive'}`}>{w.ok ? <Check className="h-3.5 w-3.5" aria-label="נכלל" /> : w.pending ? <Hourglass className="h-3.5 w-3.5" aria-label="ממתין" /> : <X className="h-3.5 w-3.5" aria-label="לא נכלל" />}{w.note}</span>; })()}
        </div>
      </li>; })}
      {loading && !failed && <li role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />ריטה כותבת הודעה אישית לכל אחד ({rows.length} מתוך {ids.length})…</li>}
    </ul>
    </div>
    {!loading && rows.length > 0 && <div className="mt-2 shrink-0 space-y-2">
      {/* When: right now, or an exact day and hour. */}
      <div className="flex gap-1 rounded-full bg-muted p-1 text-sm" role="radiogroup" aria-label="מועד השליחה">
        {([['now', 'עכשיו', Send], ['later', 'בתזמון', CalendarClock]] as const).map(([key, label, Icon]) => <button key={key} type="button" role="radio" aria-checked={mode === key} disabled={sending} onClick={() => { setMode(key); setConfirm(false); }} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 ${mode === key ? 'bg-background font-semibold shadow-sm' : 'text-muted-foreground'}`}><Icon className="h-4 w-4" />{label}</button>)}
      </div>
      {mode === 'later' && <div className="flex flex-wrap items-center gap-2 text-sm">
        <input type="date" aria-label="תאריך השליחה" value={slot.date} onChange={e => { setSlot(x => ({ ...x, date: e.target.value })); setConfirm(false); }} className="h-9 flex-1 rounded-lg border bg-background px-2" />
        <input type="time" aria-label="שעת השליחה" value={slot.time} step={300} onChange={e => { setSlot(x => ({ ...x, time: e.target.value })); setConfirm(false); }} className="h-9 w-28 rounded-lg border bg-background px-2" />
        {!atValid && <span className="w-full text-xs text-destructive">יש לבחור מועד עתידי</span>}
      </div>}
      {confirm
        ? <div className="rounded-xl border border-success/50 bg-background p-2.5">
            <p className="mb-2 text-sm font-semibold">{mode === 'later' ? `לתזמן ${rows.length} הודעות ל${whenHe(at.toISOString())}? ` : `לשלוח ${rows.length} הודעות? `}{`כולן בצ'אט של ריטה${waCount ? `, ${waCount} מהן גם בוואטסאפ` : ', בלי וואטסאפ'}.`}</p>
            <div className="flex gap-2">
              <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={sending || (mode === 'later' && !atValid)} onClick={() => void (mode === 'later' ? schedule() : send())}>{sending ? (mode === 'later' ? 'מתזמנת…' : 'שולחת…') : `${mode === 'later' ? 'אישור ותזמון' : 'אישור ושליחה'} (${rows.length})`}</Button>
              <Button variant="ghost" disabled={sending} onClick={() => setConfirm(false)}>ביטול</Button>
            </div>
          </div>
        : <Button className="w-full bg-success text-success-foreground hover:bg-success/90" disabled={mode === 'later' && !atValid} onClick={() => setConfirm(true)}>{mode === 'later' ? `תזמון (${rows.length})` : `שליחה (${rows.length})`}</Button>}
    </div>}
  </section>;
}
