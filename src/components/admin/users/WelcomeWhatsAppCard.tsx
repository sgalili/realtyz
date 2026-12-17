import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useSessionHidden } from '@/hooks/useSessionHidden';
import { X as CloseIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

type Status = { enabled: boolean; delay_minutes: number; template: string; body: string; waiting: number; sent: number };
const TEMPLATE_LABEL: Record<string, string> = { APPROVED: 'תבנית מאושרת', PENDING: 'תבנית ממתינה לאישור Meta', REJECTED: 'תבנית נדחתה', NOT_REGISTERED: 'תבנית לא נשלחה לאישור', UNKNOWN: 'סטטוס תבנית לא ידוע' };
const DELAYS = [5, 20, 60, 180];

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('welcome-whatsapp', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Rita's automatic WhatsApp welcome to every new self registered user, from TORAFF's official number. Off until turned on here. */
export function WelcomeWhatsAppCard() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useSessionHidden('admin-users:welcome-line');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = useQuery({ queryKey: ['welcome-whatsapp-status'], queryFn: () => call({ action: 'status' }) as Promise<Status>, staleTime: 60_000 });
  const s = status.data;
  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { await call(body); toast.success(ok); await qc.invalidateQueries({ queryKey: ['welcome-whatsapp-status'] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  };
  if (status.isError) return null;
  // A single quiet line under the tabs: green when on, red when off. Tapping it opens the settings.
  if (hidden) return null;
  return <div>
    <div className="flex items-center">
    <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-start text-xs" onClick={() => { setOpen(o => !o); setConfirm(false); }} aria-expanded={open}>
      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-green-600" />
      <span className="text-muted-foreground">הודעת ברוכים הבאים:</span>
      {s ? <span className={cn('font-semibold', s.enabled ? 'text-green-600' : 'text-destructive')}>{s.enabled ? 'פועלת' : 'כבויה'}</span> : <span className="text-muted-foreground">…</span>}
      {s?.enabled && <span className="truncate text-muted-foreground">{s.template === 'APPROVED' ? `נשלחו ${s.sent}` : TEMPLATE_LABEL[s.template] ?? ''}</span>}
    </button>
    <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" aria-label="הסתרת השורה עד הכניסה הבאה" title="הסתרה עד הכניסה הבאה" onClick={() => { setHidden(true); setOpen(false); }}><CloseIcon className="h-3.5 w-3.5" /></button>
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
            <p className="mb-2 text-xs text-muted-foreground">{`ריטה תשלח את ההודעה בוואטסאפ לכל נרשם חדש, ${s?.waiting ?? 0} ממתינים כרגע מהשבוע האחרון.${s?.template !== 'APPROVED' ? ' עד לאישור התבנית תישלח רק למי שכתב לריטה בתוך 24 השעות האחרונות.' : ''}`}</p>
            <div className="flex gap-2">
              <Button className="flex-1 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => { setConfirm(false); void run({ action: 'settings', enabled: true }, 'ההודעה האוטומטית הופעלה'); }}>הפעלה ({s?.waiting ?? 0})</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>ביטול</Button>
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-full px-2 py-0.5 text-xs', s.template === 'APPROVED' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800')}>{TEMPLATE_LABEL[s.template] ?? s.template}</span>
            {s.template === 'NOT_REGISTERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: 'register' }, 'התבנית נשלחה לאישור Meta')}>שליחה לאישור Meta</Button>}
            <span className="text-xs text-muted-foreground">נשלחו {s.sent} · ממתינים {s.waiting}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">נשלחת אחרי ההרשמה בעוד</span>
            <Select value={String(s.delay_minutes)} onValueChange={v => void run({ action: 'settings', delay_minutes: Number(v) }, 'התזמון עודכן')}>
              <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{DELAYS.map(d => <SelectItem key={d} value={String(d)}>{d < 60 ? `${d} דקות` : d === 60 ? 'שעה' : `${d / 60} שעות`}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <p className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">{s.body.replace('{{1}}', 'ישראל')}</p>
          <p className="text-xs text-muted-foreground">נשלחת פעם אחת מהמספר הרשמי של TORAFF לכל נרשם חדש עם נייד, חוץ ממי שקיבל הזמנה מסודרת או נוצר בסופר אדמין.</p>
        </div>}
      </div>}
  </div>;
}
