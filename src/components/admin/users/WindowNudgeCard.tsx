import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronUp, Clock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useSessionHidden } from '@/hooks/useSessionHidden';
import { X as CloseIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Status = { enabled: boolean; hours_before: number; sent_7d: number; skipped_7d: number; recent: { text: string | null; created_at: string }[] };
const HOURS = [2, 3, 4, 6];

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
  return <div>
    <div className="flex items-center">
    <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-start text-xs" onClick={() => { setOpen(o => !o); setConfirm(false); }} aria-expanded={open}>
      <Clock className="h-3.5 w-3.5 shrink-0 text-green-600" aria-hidden />
      <span className="text-muted-foreground">פנייה לפני סגירת חלון 24 שעות:</span>
      {s ? <span className={cn('font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span> : <span className="text-muted-foreground">…</span>}
      {s?.enabled && <span className="truncate text-muted-foreground">נשלחו {s.sent_7d} השבוע</span>}
    </button>
    <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" aria-label="הסתרת השורה עד הכניסה הבאה" title="הסתרה עד הכניסה הבאה" onClick={() => { setHidden(true); setOpen(false); }}><CloseIcon className="h-3.5 w-3.5" /></button>
    </div>
    {open && <div className="mb-2 rounded-2xl border bg-card p-3 text-right" dir="rtl">
        <button type="button" className="mb-2 flex w-full items-center gap-2 text-start text-sm font-bold" aria-expanded onClick={() => { setOpen(false); setConfirm(false); }}><span className="flex-1">פנייה של ריטה לפני סגירת החלון</span><ChevronUp className="h-4 w-4 text-muted-foreground" aria-label="סגירה" /></button>
        {s && <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={cn('flex-1 font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span>
            <Switch checked={s.enabled} disabled={busy} aria-label="הפעלת פנייה לפני סגירת החלון" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false }, 'הפנייה כובתה')} />
          </div>
          {confirm && <div className="rounded-xl border border-success/50 bg-background p-2.5">
            <p className="text-sm font-semibold">להפעיל את הפנייה לפני סגירת החלון?</p>
            <p className="mb-2 text-xs text-muted-foreground">ריטה תשלח הודעה אחת בוואטסאפ למשתמשים שהחלון שלהם עומד להיסגר ויש להם משהו פתוח.</p>
            <div className="flex gap-2">
              <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }, 'הפנייה הופעלה'); }}>הפעלה (1)</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
            </div>
          </div>}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">נשלחת כשנשארו עד</span>
            <Select value={String(s.hours_before)} onValueChange={v => void run({ action: 'settings', hours_before: Number(v) }, 'התזמון עודכן')}>
              <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{HOURS.map(h => <SelectItem key={h} value={String(h)}>{`${h} שעות`}</SelectItem>)}</SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">לסגירה</span>
          </div>
          <p className="text-xs text-muted-foreground">בשבוע האחרון: נשלחו {s.sent_7d}, דולגו {s.skipped_7d} כי לא היה משהו פתוח.</p>
          {s.recent.map((r, i) => <p key={i} className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{r.text}</p>)}
          <p className="text-xs text-muted-foreground">ריטה בודקת את השיחה האחרונה בוואטסאפ, טיוטות שמחכות לאישור ומטלות פתוחות. רק אם משהו באמת מחכה למשתמש היא שולחת הודעה אחת קצרה עם פקודה מוכנה או קישור לעמוד המתאים. לכל היותר פעם אחת לכל חלון, וחינם כי זה בתוך החלון.</p>
        </div>}
      </div>}
  </div>;
}
