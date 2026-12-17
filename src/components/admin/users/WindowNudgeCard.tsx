import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { workspaceModePatch, workspaceRitaMode } from '@/lib/ritaMode';
import { supabase } from '@/integrations/supabase/client';
import { useSessionHidden } from '@/hooks/useSessionHidden';
import { X as CloseIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Via = 'official' | 'personal';
type Who = 'rita' | 'me';
type Status = { enabled: boolean; hours_before: number; via?: Via; as_who?: Who; after_hours?: number; personal_ready?: boolean; rita_chats_7d?: number; sent_7d: number; skipped_7d: number; recent: { text: string | null; created_at: string }[] };
const HOURS = [2, 3, 4, 6];
const AFTER = [12, 24, 48, 72, 168];
const afterLabel = (h: number) => h === 168 ? 'שבוע' : h === 72 ? '3 ימים' : h === 48 ? 'יומיים' : `${h} שעות`;
/** Who sends: Rita from her official number, Rita from my personal WhatsApp, or me from my personal WhatsApp. */
const SENDERS: { via: Via; who: Who; word: string; label: string }[] = [
  { via: 'official', who: 'rita', word: 'ריטה', label: 'ריטה, מהוואטסאפ הרשמי' },
  { via: 'personal', who: 'rita', word: 'ריטה', label: 'ריטה, מהוואטסאפ האישי שלי' },
  { via: 'personal', who: 'me', word: 'שלי', label: 'שלי, מהוואטסאפ האישי שלי' },
];

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-window-nudge', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Rita's single WhatsApp nudge before a user's 24 hour window closes, only when something still waits for them. Off until turned on here. */
export function WindowNudgeCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useSessionHidden('admin-users:window-nudge-line');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [senderOpen, setSenderOpen] = useState(false);
  const [ritaOpen, setRitaOpen] = useState(false);
  const { settings, update } = usePlatformSettings();
  const status = useQuery({ queryKey: ['rita-window-nudge-status'], queryFn: () => call({ action: 'status' }) as Promise<Status>, staleTime: 60_000 });
  const s = status.data;
  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await call(body); toast.success(ok); await qc.invalidateQueries({ queryKey: ['rita-window-nudge-status'] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  };
  if (status.isError) return null;
  if (hidden) return null;
  const personal = s?.via === 'personal';
  const sender = SENDERS.find(o => o.via === (s?.via ?? 'official') && o.who === (s?.as_who ?? 'rita')) ?? SENDERS[0];
  const timing = personal ? `${afterLabel(s?.after_hours ?? 24)} אחרי` : `${s?.hours_before ?? 4} שעות לסגירה`;
  return <div>
    <div className="flex items-center">
    <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-xs">
      <Clock className="h-3.5 w-3.5 shrink-0 text-green-600" aria-hidden />
      <span className="shrink-0 text-muted-foreground">פנייה של</span>
      {/* The sender word opens the choice: official or personal WhatsApp, in Rita's name or mine. */}
      <button type="button" className="flex shrink-0 items-center gap-0.5 font-semibold text-primary hover:underline" aria-expanded={senderOpen} onClick={() => { setSenderOpen(o => !o); setRitaOpen(false); }}>{sender.word}<ChevronDown className="h-3 w-3" aria-hidden /></button>
      <span className="shrink-0 text-muted-foreground">:</span>
      <button type="button" className="min-w-0 truncate text-start" aria-expanded={open} onClick={() => { setOpen(o => !o); setConfirm(false); setSenderOpen(false); setRitaOpen(false); }}>
        {s ? <span className={cn('font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? timing : 'כבויה'}</span> : <span className="text-muted-foreground">…</span>}
      </button>
      {s && <button type="button" className="ms-auto shrink-0 truncate text-muted-foreground hover:text-foreground hover:underline" aria-expanded={ritaOpen} onClick={() => { setRitaOpen(o => !o); setSenderOpen(false); }}>
        {(s.rita_chats_7d ?? 0) > 0 ? `ריטה ענתה ב ${s.rita_chats_7d} שיחות` : 'להפעיל את ריטה'}
      </button>}
    </div>
    <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" aria-label="הסתרת השורה עד הכניסה הבאה" title="הסתרה עד הכניסה הבאה" onClick={() => { setHidden(true); setOpen(false); }}><CloseIcon className="h-3.5 w-3.5" /></button>
    </div>
    {senderOpen && s && <div role="menu" className="mb-2 grid gap-1 rounded-2xl border bg-card p-2 text-right" dir="rtl">
      {SENDERS.map(o => {
        const on = o.via === (s.via ?? 'official') && o.who === (s.as_who ?? 'rita');
        const blocked = o.via === 'personal' && s.personal_ready === false;
        return <button key={`${o.via}-${o.who}`} type="button" role="menuitemradio" aria-checked={on} disabled={busy || blocked} onClick={() => { setSenderOpen(false); if (!on) void run({ action: 'settings', via: o.via, as_who: o.who }, 'השולח עודכן'); }}
          className={cn('rounded-xl px-3 py-2 text-start text-sm disabled:opacity-50', on ? 'bg-primary/10 font-semibold text-primary' : 'hover:bg-muted')}>
          {o.label}{blocked ? ' (אין וואטסאפ אישי מחובר)' : ''}
        </button>;
      })}
    </div>}
    {ritaOpen && <div className="mb-2 rounded-2xl border bg-card p-3 text-right" dir="rtl">
      {/* The regular Rita mode menu for every conversation, to move from notify only to semi or full automation. */}
      <RitaModeSelector className="w-full [&_button]:flex-1" label="מצב ריטה בכל השיחות" value={workspaceRitaMode(settings)} onChange={mode => void update(workspaceModePatch(mode)).then(() => toast.success('מצב ריטה עודכן'), () => toast.error('השמירה נכשלה'))} />
      <p className="mt-2 text-xs text-muted-foreground">אפשר לשנות לכל משתמש לחוד מהאייקון בפינה השמאלית התחתונה של הכרטיס שלו.</p>
    </div>}
    {open && <div className="mb-2 rounded-2xl border bg-card p-3 text-right" dir="rtl">
        <button type="button" className="mb-2 flex w-full items-center gap-2 text-start text-sm font-bold" aria-expanded onClick={() => { setOpen(false); setConfirm(false); }}><span className="flex-1">פנייה של {sender.word}</span><ChevronUp className="h-4 w-4 text-muted-foreground" aria-label="סגירה" /></button>
        {s && <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={cn('flex-1 font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span>
            <Switch checked={s.enabled} disabled={busy} aria-label="הפעלת פנייה לפני סגירת החלון" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false }, 'הפנייה כובתה')} />
          </div>
          {confirm && <div className="rounded-xl border border-success/50 bg-background p-2.5">
            <p className="text-sm font-semibold">להפעיל את הפנייה לפני סגירת החלון?</p>
            <p className="mb-2 text-xs text-muted-foreground">{personal ? `הודעה אחת מהוואטסאפ האישי שלך, ${afterLabel(s.after_hours ?? 24)} אחרי ההודעה האחרונה של המשתמש, רק אם משהו פתוח.` : 'ריטה תשלח הודעה אחת בוואטסאפ למשתמשים שהחלון שלהם עומד להיסגר ויש להם משהו פתוח.'}</p>
            <div className="flex gap-2">
              <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }, 'הפנייה הופעלה'); }}>הפעלה (1)</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
            </div>
          </div>}
          {personal
            ? <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">נשלחת</span>
                <Select value={String(s.after_hours ?? 24)} onValueChange={v => void run({ action: 'settings', after_hours: Number(v) }, 'התזמון עודכן')}>
                  <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>{AFTER.map(h => <SelectItem key={h} value={String(h)}>{afterLabel(h)}</SelectItem>)}</SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">אחרי ההודעה האחרונה שלו</span>
              </div>
            : <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">נשלחת כשנשארו עד</span>
                <Select value={String(s.hours_before)} onValueChange={v => void run({ action: 'settings', hours_before: Number(v) }, 'התזמון עודכן')}>
                  <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>{HOURS.map(h => <SelectItem key={h} value={String(h)}>{`${h} שעות`}</SelectItem>)}</SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">לסגירה</span>
              </div>}
          <p className="text-xs text-muted-foreground">בשבוע האחרון: נשלחו {s.sent_7d}, דולגו {s.skipped_7d} כי לא היה משהו פתוח.</p>
          {s.recent.map((r, i) => <p key={i} className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{r.text}</p>)}
          <p className="text-xs text-muted-foreground">ריטה בודקת את השיחה האחרונה בוואטסאפ, טיוטות שמחכות לאישור ומטלות פתוחות. רק אם משהו באמת מחכה למשתמש היא שולחת הודעה אחת קצרה עם פקודה מוכנה או קישור לעמוד המתאים. לכל היותר פעם אחת לכל שיחה{personal ? ', מהוואטסאפ האישי שלך.' : ', בתוך החלון ולכן חינם.'}</p>
        </div>}
      </div>}
  </div>;
}
