import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, Clock, Loader2, Plus, Repeat, Trash2, X, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { queueStatusLabel, type QueueChannel, type QueueItem } from '@/lib/brokerInviteQueue';

const call = <T,>(body: Record<string, unknown>) => brokerWhatsAppRequest<T>('admin-broker-contact', body);
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMinutes = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + (m || 0); };
const hm = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
const WEEKDAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const dayLabel = (day: string) => { const today = ymd(new Date()); const tomorrow = ymd(new Date(Date.now() + 864e5)); return day === today ? 'היום' : day === tomorrow ? 'מחר' : new Date(`${day}T12:00`).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' }); };
type Day = { day: string; from: string; to: string };
type Schedule = { id: string; channel: QueueChannel; daily_count: number; start_minute: number; end_minute: number; weekdays: number[] };

/** Default hours: from the next full hour, three hours long (never past midnight). */
function defaultHours() { const now = new Date(); const from = Math.min(23 * 60, (now.getHours() + 1) * 60); return { from: hm(from), to: hm(Math.min(24 * 60 - 1, from + 180)) }; }

/**
 * How many, which days and which hours: every day gets its own window (or one shared setting), and the sends are spread with equal gaps.
 * A recurring schedule repeats the same count and hours on the chosen weekdays, from the cloud, even when no screen is open.
 */
export function InviteStackScheduler({ channel, orderedIds, onDone }: { channel: QueueChannel; orderedIds: string[]; onDone: () => void }) {
  const qc = useQueryClient();
  const base = defaultHours();
  const [count, setCount] = useState('10');
  const [days, setDays] = useState<Day[]>([{ day: ymd(new Date()), ...base }]);
  const [same, setSame] = useState(true);
  const [shared, setShared] = useState(base);
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [pickDate, setPickDate] = useState(false);
  const [now, setNow] = useState(false);
  const n = Number(count);
  const countOk = Number.isInteger(n) && n >= 1 && n <= 200;
  const hoursOf = (d: Day) => same ? shared : d;
  const toggleDay = (day: string) => setDays(list => list.some(d => d.day === day) ? (list.length > 1 ? list.filter(d => d.day !== day) : list) : [...list, { day, ...shared }].sort((a, b) => a.day.localeCompare(b.day)));
  const windows = days.map(d => { const h = hoursOf(d); return { start: new Date(`${d.day}T${h.from}`), end: new Date(`${d.day}T${h.to}`), count: n }; });
  const problem = !countOk ? 'כמות בין 1 ל 200'
    : now ? (!orderedIds.length ? 'אין כרגע מתווכים זמינים' : null)
    : (repeat ? [shared] : days.map(hoursOf)).some(h => toMinutes(h.to) <= toMinutes(h.from)) ? 'שעת הסיום אחרי שעת ההתחלה'
    : !repeat && windows.some(w => w.end.getTime() <= Date.now()) ? 'אחד הטווחים כבר עבר'
    : !repeat && !orderedIds.length ? 'אין כרגע מתווכים זמינים' : null;
  const total = now ? Math.min(orderedIds.length, n) : repeat ? n : Math.min(orderedIds.length, n * days.length);
  const gap = (() => { const h = repeat ? shared : hoursOf(days[0]); const span = toMinutes(h.to) - toMinutes(h.from); return countOk && span > 0 ? Math.max(1, Math.round(span / n)) : null; })();
  const save = useMutation({
    mutationFn: (): Promise<{ added?: number }> => now
      ? call<{ added: number }>({ action: 'queue_add', channel, broker_ids: orderedIds.slice(0, Math.min(1000, n + 50)), now: true, count: n })
      : repeat
      ? call<{ added?: number }>({ action: 'schedule_save', channel, daily_count: n, start_minute: toMinutes(shared.from), end_minute: toMinutes(shared.to), weekdays })
      : call<{ added: number }>({ action: 'queue_add', channel, broker_ids: orderedIds.slice(0, Math.min(1000, n * days.length + 50)), windows: windows.map(w => ({ start: w.start.toISOString(), end: w.end.toISOString(), count: w.count })) }),
    onSuccess: (d: { added?: number }) => {
      toast.success(now ? (d.added ? `${d.added} יישלחו עכשיו, לפני כל מי שממתין בתור` : 'לא נמצאו חשבונות מתאימים חדשים') : repeat ? 'התזמון החוזר נשמר' : d.added ? `${d.added} נוספו לתור ויישלחו ברווחים שווים בשעות שנבחרו` : 'לא נמצאו חשבונות מתאימים חדשים');
      void qc.invalidateQueries({ queryKey: ['broker-invite-queue'] }); void qc.invalidateQueries({ queryKey: ['broker-invite-schedules'] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const hoursRow = (value: { from: string; to: string }, change: (v: { from: string; to: string }) => void, label?: string) => <div className="flex items-center gap-1.5 text-sm">
    {label && <span className="w-16 shrink-0 font-semibold">{label}</span>}
    <span className="text-muted-foreground">משעה</span><Input type="time" step={300} aria-label="משעה" value={value.from} onChange={e => change({ ...value, from: e.target.value })} className="h-9 w-[6.5rem] px-2" />
    <span className="text-muted-foreground">עד</span><Input type="time" step={300} aria-label="עד שעה" value={value.to} onChange={e => change({ ...value, to: e.target.value })} className="h-9 w-[6.5rem] px-2" />
  </div>;
  const today = ymd(new Date()); const tomorrow = ymd(new Date(Date.now() + 864e5));
  const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-sm font-semibold', on ? 'border-success bg-success/10 text-foreground' : 'border-border text-muted-foreground');
  return <div className="space-y-3">
    <label className="flex items-center gap-2 text-base">כמה לשלוח{!repeat && days.length > 1 ? ' בכל יום' : repeat ? ' בכל יום' : ''}<Input type="number" inputMode="numeric" min={1} max={200} className="h-10 w-24" value={count} onChange={e => setCount(e.target.value)} /></label>
    <div role="group" aria-label="מתי לשלוח" className="flex gap-1.5">
      <button type="button" aria-pressed={now} onClick={() => setNow(true)} className={cn(chip(now), 'flex items-center gap-1')}><Zap className="h-4 w-4" />עכשיו</button>
      <button type="button" aria-pressed={!now} onClick={() => setNow(false)} className={cn(chip(!now), 'flex items-center gap-1')}><Clock className="h-4 w-4" />בשעות</button>
    </div>
    {!now && <>
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
      <span className="flex items-center gap-2 text-sm font-semibold"><Repeat className="h-4 w-4" />חוזר אוטומטית</span>
      <Switch checked={repeat} onCheckedChange={setRepeat} aria-label="תזמון חוזר" />
    </div>
    {repeat ? <div className="space-y-2">
      <div role="group" aria-label="ימים בשבוע" className="flex flex-wrap gap-1.5">{WEEKDAYS.map((w, i) => <button key={w} type="button" aria-pressed={weekdays.includes(i)} onClick={() => setWeekdays(list => list.includes(i) ? (list.length > 1 ? list.filter(x => x !== i) : list) : [...list, i].sort())} className={cn(chip(weekdays.includes(i)), 'h-8 w-8 p-0')}>{w}</button>)}</div>
      {hoursRow(shared, setShared)}
    </div> : <div className="space-y-2">
      <div role="group" aria-label="ימים" className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={days.some(d => d.day === today)} onClick={() => toggleDay(today)} className={chip(days.some(d => d.day === today))}>היום</button>
        <button type="button" aria-pressed={days.some(d => d.day === tomorrow)} onClick={() => toggleDay(tomorrow)} className={chip(days.some(d => d.day === tomorrow))}>מחר</button>
        {days.filter(d => d.day !== today && d.day !== tomorrow).map(d => <button key={d.day} type="button" onClick={() => toggleDay(d.day)} className={cn(chip(true), 'flex items-center gap-1')}>{dayLabel(d.day)}<X className="h-3.5 w-3.5" /></button>)}
        {pickDate ? <Input type="date" autoFocus min={today} aria-label="בחירת תאריך" className="h-8 w-40" onChange={e => { if (e.target.value) { toggleDay(e.target.value); setPickDate(false); } }} onBlur={() => setPickDate(false)} />
          : <button type="button" onClick={() => setPickDate(true)} className={cn(chip(false), 'flex items-center gap-1')}><CalendarDays className="h-4 w-4" />תאריך</button>}
      </div>
      {days.length > 1 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={same} onCheckedChange={v => setSame(v === true)} />אותן שעות לכל הימים</label>}
      {same ? hoursRow(shared, setShared) : days.map(d => <div key={d.day}>{hoursRow({ from: d.from, to: d.to }, v => setDays(list => list.map(x => x.day === d.day ? { ...x, ...v } : x)), dayLabel(d.day))}</div>)}
    </div>}
    </>}
    <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4 shrink-0" />{problem ?? (now ? `${total.toLocaleString('he-IL')} הזמנות יוצאות עכשיו, לפני התור` : `${total.toLocaleString('he-IL')} הזמנות${gap ? `, הודעה כל ${gap} דקות` : ''}${repeat ? ' בכל יום שנבחר' : ''}`)}</p>
    <div className="flex justify-between gap-2"><Button variant="outline" onClick={onDone}>ביטול</Button>
      <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={!!problem || save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : now ? `שליחת ${total.toLocaleString('he-IL')} עכשיו` : repeat ? 'שמירת תזמון חוזר' : `תזמון ${total.toLocaleString('he-IL')} הזמנות`}</Button></div>
    <ActiveSchedules />
  </div>;
}

function ActiveSchedules() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['broker-invite-schedules'], staleTime: 30000, queryFn: () => call<{ schedules: Schedule[] }>({ action: 'schedule_list' }) });
  const remove = useMutation({ mutationFn: (id: string) => call({ action: 'schedule_delete', id }), onSuccess: () => { toast.success('התזמון בוטל'); void qc.invalidateQueries({ queryKey: ['broker-invite-schedules'] }); }, onError: (e: Error) => toast.error(e.message) });
  const rows = list.data?.schedules ?? [];
  if (!rows.length) return null;
  return <div className="space-y-1 border-t border-border pt-2">
    {rows.map(r => <div key={r.id} className="flex items-center gap-2 text-sm"><Repeat className="h-4 w-4 shrink-0 text-success" /><span className="min-w-0 flex-1">{r.daily_count} ביום, {hm(r.start_minute)} עד {hm(r.end_minute)}, ימים {r.weekdays.map(w => WEEKDAYS[w]).join(' ')}</span>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="ביטול התזמון החוזר" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button></div>)}
  </div>;
}

/** Everyone waiting in the line, grouped in one card: mark one or many and take them out of the line. */
export function InviteWaitingList({ items, names }: { items: QueueItem[]; names: Map<string, string> }) {
  const qc = useQueryClient();
  const waiting = useMemo(() => items.filter(i => i.status === 'queued' || i.status === 'waiting_wa').sort((a, b) => (a.send_after ?? a.created_at).localeCompare(b.send_after ?? b.created_at)), [items]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [ask, setAsk] = useState(false);
  const remove = useMutation({ mutationFn: (ids: string[]) => call<{ removed: number }>({ action: 'queue_remove', ids }), onSuccess: d => { toast.success(`${d.removed} הוסרו מהתור`); setPicked([]); setAsk(false); void qc.invalidateQueries({ queryKey: ['broker-invite-queue'] }); }, onError: (e: Error) => toast.error(e.message) });
  if (!waiting.length) return null;
  const when = (i: QueueItem) => i.send_after && new Date(i.send_after).getFullYear() < 2001 ? 'עכשיו, ראשון בתור' : i.send_after ? `${dayLabel(ymd(new Date(i.send_after)))} ${new Date(i.send_after).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : queueStatusLabel[i.status];
  const all = picked.length === waiting.length;
  return <div className="rounded-xl border border-border">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm font-semibold"><span>ממתינים לשליחה ({waiting.length.toLocaleString('he-IL')})</span><ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} /></button>
    {open && <div className="border-t border-border">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Checkbox aria-label="בחירת כל הממתינים" checked={all} onCheckedChange={v => setPicked(v === true ? waiting.map(i => i.id) : [])} />
        <span className="min-w-[1.5rem] font-bold tabular-nums text-success">{picked.length || ''}</span>
        <span className="flex-1" />
        {picked.length > 0 && (ask
          ? <span className="flex items-center gap-1.5 text-sm">להסיר {picked.length}?<Button size="sm" className="h-8 text-white" style={{ background: 'hsl(var(--destructive))' }} disabled={remove.isPending} onClick={() => remove.mutate(picked)}>{remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'הסרה'}</Button><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="ביטול" onClick={() => setAsk(false)}><X className="h-4 w-4" /></Button></span>
          : <Button size="sm" variant="ghost" className="h-8 gap-1 text-destructive" onClick={() => setAsk(true)}><Trash2 className="h-4 w-4" />הסרה מהתור</Button>)}
      </div>
      <ul className="max-h-64 divide-y overflow-y-auto overscroll-contain text-sm">
        {waiting.map(i => <li key={i.id}><label className="flex cursor-pointer items-center gap-2 px-3 py-1.5"><Checkbox checked={picked.includes(i.id)} onCheckedChange={v => setPicked(list => v === true ? [...list, i.id] : list.filter(x => x !== i.id))} /><span className="min-w-0 flex-1 truncate">{names.get(i.broker_id) || 'ללא שם'}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{when(i)}</span></label></li>)}
      </ul>
    </div>}
  </div>;
}
