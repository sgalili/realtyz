import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';

type Status = { enabled: boolean; delay_minutes: number; via?: 'personal' | 'official'; personal_ready?: boolean; official?: { kind: string; body: string } | null; template: string; body: string; waiting: number; sent: number };
const OWN_TEMPLATE: Record<string, string> = { PENDING: 'הודעת ברוכים הבאים המלאה נשלחה לאישור Meta וממתינה', REJECTED: 'הודעת ברוכים הבאים המלאה נדחתה על ידי Meta', NOT_REGISTERED: 'הודעת ברוכים הבאים המלאה עוד לא נשלחה לאישור Meta' };
const DELAYS = [5, 20, 60, 180];

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('welcome-whatsapp', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Rita's automatic WhatsApp welcome to every new self registered user: from my personal WhatsApp by default, or from TORAFF's official number with an approved template. */
export function WelcomeWhatsAppCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viaDraft, setViaDraft] = useState<'personal' | 'official' | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const status = useQuery({ queryKey: ['welcome-whatsapp-status'], queryFn: () => call({ action: 'status' }) as Promise<Status>, staleTime: 60_000 });
  const s = status.data;
  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await call(body); toast.success(ok); await qc.invalidateQueries({ queryKey: ['welcome-whatsapp-status'] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  };
  if (status.isError) return null;
  const via = s?.via ?? 'personal';
  const shownVia = viaDraft ?? via;
  const viaText = via === 'personal' ? (s?.personal_ready === false ? 'הוואטסאפ האישי לא מחובר' : 'מהוואטסאפ שלי') : s?.official ? 'מהרשמי של TORAFF' : 'אין תבנית מאושרת';
  const tile = (on: boolean) => cn('flex min-h-12 items-center gap-2 rounded-xl border px-2.5 py-2 text-right text-xs font-semibold', on ? 'border-2 border-success bg-success/10' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');
  // A single quiet line under the tabs: green when on, red when off. Tapping it opens the settings.
  return <div>
    <div className="flex items-center">
    <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-start text-xs" onClick={() => { setOpen(o => !o); setConfirm(false); setViaDraft(null); }} aria-expanded={open}>
      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-green-600" />
      <span className="text-muted-foreground">הודעת ברוכים הבאים:</span>
      {s ? <span className={cn('font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span> : <span className="text-muted-foreground">…</span>}
      {s && <span className="truncate text-muted-foreground">{viaText}{s.enabled && s.sent ? ` · נשלחו ${s.sent}` : ''}</span>}
    </button>
    </div>
    {open && <div className="mb-2 rounded-2xl border bg-card p-3 text-right" dir="rtl">
        <h3 className="mb-2 text-sm font-bold">הודעת ברוכים הבאים של ריטה</h3>
        {s && <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={cn('flex-1 font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span>
            <Switch checked={s.enabled} disabled={busy} aria-label="הפעלת הודעת ברוכים הבאים" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false }, 'ההודעה האוטומטית כובתה')} />
          </div>
          {confirm && <div className="rounded-xl border border-success/50 bg-background p-2.5">
            <p className="text-sm font-semibold">להפעיל את הודעת ברוכים הבאים?</p>
            <p className="mb-2 text-xs text-muted-foreground">{`ריטה תשלח את ההודעה ${via === 'personal' ? 'מהוואטסאפ האישי שלך' : 'מהוואטסאפ הרשמי'} לכל נרשם חדש, ${s.waiting} ממתינים כרגע מהשבוע האחרון.`}</p>
            <div className="flex gap-2">
              <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }, 'ההודעה האוטומטית הופעלה'); }}>הפעלה ({s.waiting})</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
            </div>
          </div>}
          {/* From which WhatsApp: my personal one by default; the official number only with a template Meta already approved. */}
          <div role="radiogroup" aria-label="מאיזה וואטסאפ נשלחת ההודעה" className="grid grid-cols-2 gap-2">
            <button type="button" role="radio" aria-checked={shownVia === 'personal'} className={tile(shownVia === 'personal')} onClick={() => setViaDraft(via === 'personal' ? null : 'personal')}><IdentityAvatar who="self" className="h-7 w-7 shrink-0 rounded-full object-cover" />הוואטסאפ שלי</button>
            <button type="button" role="radio" aria-checked={shownVia === 'official'} className={tile(shownVia === 'official')} onClick={() => setViaDraft(via === 'official' ? null : 'official')}><IdentityAvatar who="rita" className="h-7 w-7 shrink-0 rounded-full object-cover" />הרשמי של TORAFF</button>
          </div>
          {shownVia === 'personal' && s.personal_ready === false && <div className="flex justify-center"><PersonalWhatsAppGate source="הודעת ברוכים הבאים מהוואטסאפ האישי" /></div>}
          {viaDraft && <div className="flex justify-center gap-2">
            <Button size="sm" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { const v = viaDraft; setViaDraft(null); void run({ action: 'settings', via: v }, 'השינוי נשמר'); }}>אישור השינוי (1)</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setViaDraft(null)}>ביטול</Button>
          </div>}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">נשלחת אחרי ההרשמה בעוד</span>
            <Select value={String(s.delay_minutes)} onValueChange={v => void run({ action: 'settings', delay_minutes: Number(v) }, 'התזמון עודכן')}>
              <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{DELAYS.map(d => <SelectItem key={d} value={String(d)}>{d < 60 ? `${d} דקות` : d === 60 ? 'שעה' : `${d / 60} שעות`}</SelectItem>)}</SelectContent>
            </Select>
            <span className="ms-auto text-xs text-muted-foreground">נשלחו {s.sent} · ממתינים {s.waiting}</span>
          </div>
          {shownVia === 'personal' || s.official
            ? <p className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{(shownVia === 'personal' ? s.body : s.official!.body).replace('{{1}}', 'ישראל')}</p>
            : <p role="alert" className="text-xs text-destructive">אין עדיין תבנית מאושרת של Meta לוואטסאפ הרשמי. אפשר לשלוח מהוואטסאפ שלי.</p>}
          {shownVia === 'official' && s.template !== 'APPROVED' && OWN_TEMPLATE[s.template] && <div>
            <button type="button" className="text-xs text-muted-foreground hover:text-foreground hover:underline" aria-expanded={pendingOpen} onClick={() => setPendingOpen(o => !o)}>{OWN_TEMPLATE[s.template]}</button>
            {pendingOpen && <div className="mt-2 space-y-2">
              <p className="whitespace-pre-line rounded-xl border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">{s.body.replace('{{1}}', 'ישראל')}</p>
              {s.template === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: 'register' }, 'התבנית נשלחה לאישור Meta')}>שליחה לאישור Meta</Button>}
            </div>}
          </div>}
        </div>}
      </div>}
  </div>;
}
