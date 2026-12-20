import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';

type Status = { enabled: boolean; delay_minutes: number; via?: 'personal' | 'official'; personal_ready?: boolean; official?: { kind: string; body: string } | null; template: string; next_template?: string; reminder_template?: string; body: string; waiting: number; sent: number };
const OWN_TEMPLATE: Record<string, string> = { PENDING: 'הנוסח החדש של הודעת ברוכים הבאים נשלח לאישור Meta וממתין', REJECTED: 'הנוסח החדש של הודעת ברוכים הבאים נדחה על ידי Meta', NOT_REGISTERED: 'הנוסח החדש של הודעת ברוכים הבאים עוד לא נשלח לאישור Meta' };
const REMINDER: Record<string, string> = { APPROVED: 'תזכורת עם כפתור כניסה למתווכים שלא נכנסו: מאושרת ונשלחת', PENDING: 'תזכורת עם כפתור כניסה למתווכים שלא נכנסו: ממתינה לאישור Meta', REJECTED: 'תזכורת עם כפתור כניסה למתווכים שלא נכנסו: נדחתה על ידי Meta', NOT_REGISTERED: 'תזכורת עם כפתור כניסה למתווכים שלא נכנסו: עוד לא נשלחה לאישור Meta' };
const DELAYS = [0, 1, 5, 20, 60];

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('welcome-whatsapp', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** The welcome's status, shared with the automation button in the hero so its robot shows the real state. */
export const useWelcomeWhatsAppStatus = () => useQuery({ queryKey: ['welcome-whatsapp-status'], queryFn: () => call({ action: 'status' }) as Promise<Status>, staleTime: 60_000 });

/**
 * Rita's automatic WhatsApp welcome to every new self registered user, inside the users automation menu:
 * in Rita's name from TORAFF's official number by default, or in my name from my personal WhatsApp.
 */
export function WelcomeWhatsAppSettings() {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  // Collapsed by default: only the title, the status and the switch.
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viaDraft, setViaDraft] = useState<'personal' | 'official' | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const status = useWelcomeWhatsAppStatus();
  const s = status.data;
  const run = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null);
    try { await call(body); await qc.invalidateQueries({ queryKey: ['welcome-whatsapp-status'] }); }
    catch (e) { setError(e instanceof Error ? e.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  };
  if (status.isError) return null;
  const via = s?.via ?? 'official';
  const shownVia = viaDraft ?? via;
  const tile = (on: boolean) => cn('flex min-h-12 items-center gap-2 rounded-xl border px-2.5 py-2 text-right text-xs font-semibold', on ? 'border-2 border-success bg-success/10' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');
  return <section className="space-y-3 rounded-lg border border-border p-3 text-right" aria-label="הודעת ברוכים הבאים">
    <div className="flex items-center gap-2">
      <WhatsAppIcon className="h-4 w-4 shrink-0 text-green-600" />
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)} className="flex flex-1 items-center gap-1 text-right text-sm font-bold">הודעת ברוכים הבאים<ChevronDown aria-hidden className={cn('h-4 w-4 text-muted-foreground transition-transform', expanded && 'rotate-180')} /></button>
      {s && <span className={cn('text-xs font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span>}
      <Switch checked={!!s?.enabled} disabled={busy || !s} aria-label="הפעלת הודעת ברוכים הבאים" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false })} />
    </div>
    {s && (expanded || confirm) && <div className="space-y-3 text-sm">
      {confirm && <div className="rounded-xl border border-success/50 bg-background p-2.5">
        <p className="text-sm font-semibold">להפעיל את הודעת ברוכים הבאים?</p>
        <p className="mb-2 text-xs text-muted-foreground">{`ריטה תשלח את ההודעה ${via === 'personal' ? 'מהוואטסאפ האישי שלך' : 'מהוואטסאפ הרשמי'} לכל נרשם חדש, ${s.waiting} ממתינים כרגע מהשבוע האחרון.`}</p>
        <div className="flex gap-2">
          <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }); }}>הפעלה ({s.waiting})</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
        </div>
      </div>}
      {/* From which WhatsApp and in whose name: Rita from TORAFF's official number by default (an approved template), or me from my personal one. */}
      <div role="radiogroup" aria-label="מאיזה וואטסאפ ובשם מי נשלחת ההודעה" className="grid grid-cols-2 gap-2">
        <button type="button" role="radio" aria-checked={shownVia === 'personal'} className={tile(shownVia === 'personal')} onClick={() => setViaDraft(via === 'personal' ? null : 'personal')}><IdentityAvatar who="self" className="h-7 w-7 shrink-0 rounded-md object-cover" /><span>בשמי<span className="block font-normal">מהוואטסאפ האישי</span></span></button>
        <button type="button" role="radio" aria-checked={shownVia === 'official'} className={tile(shownVia === 'official')} onClick={() => setViaDraft(via === 'official' ? null : 'official')}><IdentityAvatar who="rita" className="h-7 w-7 shrink-0 rounded-md object-cover" /><span>בשם ריטה<span className="block font-normal">מהרשמי של TORAFF</span></span></button>
      </div>
      {shownVia === 'personal' && s.personal_ready === false && <div className="flex justify-center"><PersonalWhatsAppGate source="הודעת ברוכים הבאים מהוואטסאפ האישי" /></div>}
      {viaDraft && <div className="flex justify-center gap-2">
        <Button size="sm" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { const v = viaDraft; setViaDraft(null); void run({ action: 'settings', via: v }); }}>אישור השינוי (1)</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setViaDraft(null)}>ביטול</Button>
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">נשלחת אחרי ההרשמה</span>
        <Select value={String(s.delay_minutes)} onValueChange={v => void run({ action: 'settings', delay_minutes: Number(v) })}>
          <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{DELAYS.map(d => <SelectItem key={d} value={String(d)}>{d === 0 ? 'מיד' : d === 1 ? 'אחרי דקה' : d < 60 ? `אחרי ${d} דקות` : d === 60 ? 'אחרי שעה' : `אחרי ${d / 60} שעות`}</SelectItem>)}</SelectContent>
        </Select>
        <span className="ms-auto text-xs text-muted-foreground">נשלחו {s.sent} · ממתינים {s.waiting}</span>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {shownVia === 'personal' || s.official
        ? <p className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{(shownVia === 'personal' ? s.body : s.official!.body).replace('{{1}}', 'ישראל')}</p>
        : <p role="alert" className="text-xs text-destructive">אין עדיין תבנית מאושרת של Meta לוואטסאפ הרשמי. אפשר לשלוח מהוואטסאפ שלי.</p>}
      {shownVia === 'official' && OWN_TEMPLATE[s.next_template ?? s.template] && <div>
        <button type="button" className="text-xs text-muted-foreground hover:text-foreground hover:underline" aria-expanded={pendingOpen} onClick={() => setPendingOpen(o => !o)}>{OWN_TEMPLATE[s.next_template ?? s.template]}</button>
        {pendingOpen && <div className="mt-2 space-y-2">
          <p className="whitespace-pre-line rounded-xl border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">{s.body.replace('{{1}}', 'ישראל')}</p>
          {(s.next_template ?? s.template) === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: 'register' })}>שליחה לאישור Meta</Button>}
        </div>}
      </div>}
      {s.reminder_template && REMINDER[s.reminder_template] && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{REMINDER[s.reminder_template]}</span>
        {s.reminder_template === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: 'register_reminder' })}>שליחה לאישור Meta</Button>}
      </div>}
    </div>}
  </section>;
}
