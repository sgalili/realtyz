import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, ChevronDown } from 'lucide-react';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { ritaIdentityFor } from '@/lib/ritaIdentity';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';

type Via = 'official' | 'personal';
type Who = 'rita' | 'me';
export type WindowNudgeStatus = { enabled: boolean; hours_before: number; via?: Via; as_who?: Who; after_hours?: number; personal_ready?: boolean; rita_chats_7d?: number; sent_7d: number; skipped_7d: number; recent: { text: string | null; created_at: string }[] };
const HOURS = [2, 3, 4, 6];
const AFTER = [12, 24, 48, 72, 168];
const afterLabel = (h: number) => h === 168 ? 'שבוע' : h === 72 ? '3 ימים' : h === 48 ? 'יומיים' : `${h} שעות`;
const KEY = ['rita-window-nudge-status'];
/** A plain title by line: after N with no reply from my personal WhatsApp, or before the free 24 hours run out on the official one. */
const nudgeTitle = (s?: WindowNudgeStatus) => s?.via === 'personal' ? `פנייה חוזרת אחרי ${afterLabel(s.after_hours ?? 24)} בלי תגובה` : 'פנייה חוזרת לפני שנגמרות 24 השעות';
async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-window-nudge', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/**
 * Rita's single WhatsApp nudge before a user's 24 hour window closes. The status is shared, and the line it goes out from
 * follows Rita's chosen identity: in my name from my personal WhatsApp, or in Rita's name from the official number.
 * The line is chosen in the card itself; `sync` (identity following) is no longer used by the users menu.
 */
export function useWindowNudge({ sync = false }: { sync?: boolean } = {}) {
  const qc = useQueryClient();
  const { settings } = usePlatformSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useQuery({ queryKey: KEY, queryFn: () => call({ action: 'status' }) as Promise<WindowNudgeStatus>, staleTime: 60_000 });
  const s = status.data;
  const wantMe = ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, []) === 'self' && s?.personal_ready !== false;
  useEffect(() => {
    if (!sync || !s || busy || (s.as_who === 'me') === wantMe) return;
    void call({ action: 'settings', via: wantMe ? 'personal' : 'official', as_who: wantMe ? 'me' : 'rita' }).then(() => qc.invalidateQueries({ queryKey: KEY }), () => undefined);
  }, [sync, s, wantMe, busy, qc]);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null);
    try { await call(body); await qc.invalidateQueries({ queryKey: KEY }); }
    catch (e) { setError(e instanceof Error ? e.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  };
  return { status, s, busy, error, run };
}

/** The nudge settings inside the users automation menu: on or off, when it goes out, and what was sent lately. */
export function WindowNudgeSettings() {
  const { status, s, busy, error, run } = useWindowNudge();
  const [confirm, setConfirm] = useState(false);
  // Collapsed by default: only the title, the status and the switch.
  const [expanded, setExpanded] = useState(false);
  const [viaDraft, setViaDraft] = useState<Via | null>(null);
  if (status.isError) return null;
  const personal = s?.via === 'personal';
  const via: Via = personal ? 'personal' : 'official';
  const shownVia = viaDraft ?? via;
  const title = nudgeTitle(s);
  const tile = (on: boolean) => cn('flex min-h-12 items-center gap-2 rounded-xl border px-2.5 py-2 text-right text-xs font-semibold', on ? 'border-2 border-success bg-success/10' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');
  return <section className="space-y-3 rounded-lg border border-border p-3 text-right" aria-label={title}>
    <div className="flex items-center gap-2">
      <Clock className="h-4 w-4 shrink-0 text-green-600" aria-hidden />
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)} className="flex flex-1 items-center gap-1 text-right text-sm font-bold">{title}<ChevronDown aria-hidden className={cn('h-4 w-4 text-muted-foreground transition-transform', expanded && 'rotate-180')} /></button>
      {s && <span className={cn('text-xs font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span>}
      <Switch checked={!!s?.enabled} disabled={busy || !s} aria-label="הפעלת פנייה חוזרת" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false })} />
    </div>
    {s && (expanded || confirm) && <div className="space-y-3 text-sm">
      {confirm && <div className="rounded-xl border border-success/50 bg-background p-2.5">
        <p className="text-sm font-semibold">להפעיל את הפנייה החוזרת?</p>
        <p className="mb-2 text-xs text-muted-foreground">{personal ? `הודעה אחת מהוואטסאפ האישי שלך, ${afterLabel(s.after_hours ?? 24)} בלי תגובה מהמשתמש, ואחריה שאלה נפרדת אם זה בסדר לפנות.` : 'ריטה תשלח הודעה אחת מהוואטסאפ הרשמי, לפני שנגמרות 24 השעות שבהן מותר לכתוב למשתמש בחינם, בשעות הפעילות בלבד.'}</p>
        <div className="flex gap-2">
          <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }); }}>הפעלה (1)</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
        </div>
      </div>}
      {/* From which WhatsApp and in whose name, chosen here for this message alone. */}
      <div role="radiogroup" aria-label="מאיזה וואטסאפ ובשם מי נשלחת הפנייה" className="grid grid-cols-2 gap-2">
        <button type="button" role="radio" aria-checked={shownVia === 'personal'} className={tile(shownVia === 'personal')} onClick={() => setViaDraft(via === 'personal' ? null : 'personal')}><IdentityAvatar who="self" className="h-7 w-7 shrink-0 rounded-md object-cover" /><span>בשמי<span className="block font-normal">מהוואטסאפ האישי</span></span></button>
        <button type="button" role="radio" aria-checked={shownVia === 'official'} className={tile(shownVia === 'official')} onClick={() => setViaDraft(via === 'official' ? null : 'official')}><IdentityAvatar who="rita" className="h-7 w-7 shrink-0 rounded-md object-cover" /><span>בשם ריטה<span className="block font-normal">מהרשמי של TORAFF</span></span></button>
      </div>
      {shownVia === 'personal' && s.personal_ready === false && <div className="flex justify-center"><PersonalWhatsAppGate source="פנייה חוזרת מהוואטסאפ האישי" /></div>}
      {viaDraft && <div className="flex justify-center gap-2">
        <Button size="sm" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { const v = viaDraft; setViaDraft(null); void run({ action: 'settings', via: v, as_who: v === 'personal' ? 'me' : 'rita' }); }}>אישור השינוי (1)</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setViaDraft(null)}>ביטול</Button>
      </div>}
      {(s.rita_chats_7d ?? 0) > 0 && <p className="text-xs text-muted-foreground">{s.rita_chats_7d} שיחות בשבוע</p>}
      {personal
        ? <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">נשלחת</span>
            <Select value={String(s.after_hours ?? 24)} onValueChange={v => void run({ action: 'settings', after_hours: Number(v) })}>
              <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{AFTER.map(h => <SelectItem key={h} value={String(h)}>{afterLabel(h)}</SelectItem>)}</SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">בלי תגובה ממנו</span>
          </div>
        : <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">נשלחת כשנשארו</span>
            <Select value={String(s.hours_before)} onValueChange={v => void run({ action: 'settings', hours_before: Number(v) })}>
              <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{HOURS.map(h => <SelectItem key={h} value={String(h)}>{`${h} שעות`}</SelectItem>)}</SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">מתוך 24 השעות</span>
          </div>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">בשבוע האחרון: נשלחו {s.sent_7d}, דולגו {s.skipped_7d}.</p>
      {s.recent.map((r, i) => <p key={i} className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{r.text}</p>)}
      {/* How the timing works, in plain words, by the line the follow-up goes out from. */}
      <div className="space-y-1.5 rounded-xl bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
        <p><span className="font-semibold text-foreground">מתי נשלחת:</span> {personal
          ? `מהוואטסאפ האישי שלך, ${afterLabel(s.after_hours ?? 24)} אחרי שהמשתמש לא ענה להודעה האחרונה.`
          : `מהמספר הרשמי של ריטה. אחרי הודעה של המשתמש מותר לכתוב לו בחינם במשך 24 שעות, והפנייה יוצאת כשנשארו ${s.hours_before} שעות. אם זה יוצא בלילה, היא נשלחת בשעה האחרונה של שעות הפעילות שלפני כן.`}</p>
        <p><span className="font-semibold text-foreground">שעות הפעילות:</span> ראשון עד חמישי 9:00 עד 20:00, שישי עד 14:00, בשבת לא נשלח כלום.</p>
        <p><span className="font-semibold text-foreground">מה נשלח:</span> הודעה אחת קצרה לכל שיחה. אם משהו מחכה למשתמש (טיוטה, מטלה, שאלה פתוחה) ריטה מזכירה אותו, ואם לא, היא מחדשת את הקשר עם כלי אחד במערכת שיחסוך לו זמן.</p>
        {personal && <p><span className="font-semibold text-foreground">הסכמה:</span> אחרי הפנייה הראשונה נשלחת הודעה נפרדת ששואלת אם זה בסדר לקבל פניות כאלה. מי שעונה "הפסק" מקבל רשימה ובוחר מה לקבל ומתי, ורק "0" עוצר הכל. "הגדרות" פותח את הרשימה בכל רגע.</p>}
        {!personal && <p><span className="font-semibold text-foreground">שליטה:</span> משתמש שכותב "הגדרות" או "הפסק" בוחר מה לקבל ומתי, ורק "0" עוצר הכל.</p>}
      </div>
    </div>}
  </section>;
}
