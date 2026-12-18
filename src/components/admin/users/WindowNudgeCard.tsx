import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronUp, Clock } from 'lucide-react';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { RITA_MODE_LABEL, workspaceModePatch, workspaceRitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor } from '@/lib/ritaIdentity';
import { supabase } from '@/integrations/supabase/client';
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
async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-window-nudge', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Rita's single WhatsApp nudge before a user's 24 hour window closes, only when something still waits for them. Off until turned on here. */
export function WindowNudgeCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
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
  // The nudge goes out like Rita's chosen identity: in my name from my personal WhatsApp, or in Rita's name from the official number.
  const wantMe = ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, []) === 'self' && s?.personal_ready !== false;
  useEffect(() => {
    if (!s || busy || (s.as_who === 'me') === wantMe) return;
    void call({ action: 'settings', via: wantMe ? 'personal' : 'official', as_who: wantMe ? 'me' : 'rita' }).then(() => qc.invalidateQueries({ queryKey: ['rita-window-nudge-status'] }), () => undefined);
  }, [s, wantMe, busy, qc]);
  if (status.isError) return null;
  const personal = s?.via === 'personal';
  const sender = { word: s?.as_who === 'me' ? 'שלי' : 'ריטה' };
  const ritaMode = workspaceRitaMode(settings);
  const identity = ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, []);
  const modeText = ritaMode === 'off' ? RITA_MODE_LABEL.off : `${RITA_MODE_LABEL[ritaMode]} ${identity === 'self' ? 'בשמי' : 'בשם ריטה'}`;
  const modeColor = ritaMode === 'autopilot' ? 'text-green-600' : ritaMode === 'semi' ? 'text-orange-500' : 'text-muted-foreground';
  const timing = personal ? `${afterLabel(s?.after_hours ?? 24)} מההודעה האחרונה` : `${s?.hours_before ?? 4} שעות לסגירה`;
  return <div>
    {/* One line: Rita's mode (its color says which) opens the mode cubes; the nudge timing sits at the other end and opens its settings. */}
    <div className="flex items-center gap-1.5 px-1 py-1 text-xs">
      <Clock className="h-3.5 w-3.5 shrink-0 text-green-600" aria-hidden />
      <button type="button" className={cn('min-w-0 truncate text-start font-semibold hover:underline', modeColor)} aria-expanded={ritaOpen} onClick={() => { setRitaOpen(o => !o); setOpen(false); }}>
        {modeText}{(s?.rita_chats_7d ?? 0) > 0 ? <span className="font-normal text-muted-foreground"> · {s!.rita_chats_7d} שיחות</span> : null}
      </button>
      <button type="button" className="ms-auto shrink-0 text-muted-foreground hover:text-foreground hover:underline" aria-expanded={open} onClick={() => { setOpen(o => !o); setConfirm(false); setRitaOpen(false); }}>
        {s ? (s.enabled ? timing : 'הפנייה כבויה') : '…'}
      </button>
    </div>
    {ritaOpen && <div className="mb-2 rounded-2xl border bg-card p-3 text-right" dir="rtl">
      {/* The regular Rita mode menu for every conversation, to move from notify only to semi or full automation. */}
      <RitaModeSelector className="w-full" label="מצב מענה אוטומטי בכל השיחות" value={workspaceRitaMode(settings)} onChange={mode => update(workspaceModePatch(mode)).then(() => toast.success('מצב ריטה עודכן'))} />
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
            <p className="mb-2 text-xs text-muted-foreground">{personal ? `הודעה אחת מהוואטסאפ האישי שלך, ${afterLabel(s.after_hours ?? 24)} בלי תגובה מהמשתמש, ואחריה שאלה נפרדת אם זה בסדר לפנות.` : 'ריטה תשלח הודעה אחת בוואטסאפ למשתמשים שהחלון שלהם עומד להיסגר, בשעות הפעילות בלבד.'}</p>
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
                <span className="text-xs text-muted-foreground">בלי תגובה ממנו</span>
              </div>
            : <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">נשלחת כשנשארו עד</span>
                <Select value={String(s.hours_before)} onValueChange={v => void run({ action: 'settings', hours_before: Number(v) }, 'התזמון עודכן')}>
                  <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>{HOURS.map(h => <SelectItem key={h} value={String(h)}>{`${h} שעות`}</SelectItem>)}</SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">לסגירה</span>
              </div>}
          <p className="text-xs text-muted-foreground">בשבוע האחרון: נשלחו {s.sent_7d}, דולגו {s.skipped_7d}.</p>
          {s.recent.map((r, i) => <p key={i} className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{r.text}</p>)}
          {/* How the timing works, in plain words, by the line the follow-up goes out from. */}
          <div className="space-y-1.5 rounded-xl bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <p><span className="font-semibold text-foreground">מתי נשלחת:</span> {personal
              ? `מהוואטסאפ האישי שלך, ${afterLabel(s.after_hours ?? 24)} אחרי שהמשתמש לא ענה להודעה האחרונה.`
              : `מהמספר הרשמי של ריטה, ${s.hours_before} שעות לפני שחלון 24 השעות נסגר. אם זה יוצא בלילה, היא נשלחת בשעה האחרונה של שעות הפעילות שלפני הסגירה.`}</p>
            <p><span className="font-semibold text-foreground">שעות הפעילות:</span> ראשון עד חמישי 9:00 עד 20:00, שישי עד 14:00, בשבת לא נשלח כלום.</p>
            <p><span className="font-semibold text-foreground">מה נשלח:</span> הודעה אחת קצרה לכל שיחה. אם משהו מחכה למשתמש (טיוטה, מטלה, שאלה פתוחה) ריטה מזכירה אותו, ואם לא, היא מחדשת את הקשר עם כלי אחד במערכת שיחסוך לו זמן.</p>
            {personal && <p><span className="font-semibold text-foreground">הסכמה:</span> אחרי הפנייה הראשונה נשלחת הודעה נפרדת ששואלת אם זה בסדר לקבל פניות כאלה. מי שעונה "הפסק" מקבל רשימה ובוחר מה לקבל ומתי, ורק "0" עוצר הכל. "הגדרות" פותח את הרשימה בכל רגע.</p>}
            {!personal && <p><span className="font-semibold text-foreground">שליטה:</span> משתמש שכותב "הגדרות" או "הפסק" בוחר מה לקבל ומתי, ורק "0" עוצר הכל.</p>}
          </div>
        </div>}
      </div>}
  </div>;
}
