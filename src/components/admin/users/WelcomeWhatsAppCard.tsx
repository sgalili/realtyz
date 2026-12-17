import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronDown } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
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
  return <div className="rounded-2xl border bg-card">
    <div className="flex items-center gap-2 px-3 py-2">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-start" onClick={() => setOpen(v => !v)} aria-expanded={open}>
        <WhatsAppIcon className="h-5 w-5 shrink-0 text-green-600" />
        <span className="truncate text-sm font-semibold">הודעת ברוכים הבאים של ריטה</span>
        {s && <span className="truncate text-xs text-muted-foreground">{s.enabled ? `פעילה · נשלחו ${s.sent}` : 'כבויה'}</span>}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <Switch checked={!!s?.enabled} disabled={!s || busy} aria-label="הפעלת הודעת ברוכים הבאים" onCheckedChange={v => v ? setConfirm(true) : void run({ action: 'settings', enabled: false }, 'ההודעה האוטומטית כובתה')} />
    </div>
    {open && s && <div className="space-y-3 border-t px-3 py-3 text-sm">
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
    <AlertDialog open={confirm} onOpenChange={setConfirm}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>להפעיל את הודעת ברוכים הבאים?</AlertDialogTitle>
          <AlertDialogDescription>{`ריטה תשלח את ההודעה בוואטסאפ לכל נרשם חדש, ${s?.waiting ?? 0} ממתינים כרגע מהשבוע האחרון.${s?.template !== 'APPROVED' ? ' עד לאישור התבנית תישלח רק למי שכתב לריטה בתוך 24 השעות האחרונות.' : ''}`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>ביטול</AlertDialogCancel>
          <AlertDialogAction className="bg-green-600 text-white hover:bg-green-700" onClick={() => void run({ action: 'settings', enabled: true }, 'ההודעה האוטומטית הופעלה')}>הפעלה ({s?.waiting ?? 0})</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
