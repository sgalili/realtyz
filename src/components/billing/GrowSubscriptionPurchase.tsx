import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { CreditCard, Landmark, Loader2, LockKeyhole, Smartphone } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { GrowPaymentMethod, GrowCustomerField } from '../../../supabase/functions/_shared/growPayment';
import { toast } from 'sonner';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { disconnectPersonalWa } from '@/lib/personalWhatsAppSetup.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { OTP_LENGTH } from '@/lib/otpPolicy';
type Offer = { title: string; benefits: string; duration_days: number; amount_ils: number; environment: string; methods: { id: GrowPaymentMethod; fields: GrowCustomerField[] }[] };
const methodLabels: Record<GrowPaymentMethod, string> = { card: 'כל סוגי האשראי', bit: 'ביט', apple_pay: 'Apple Pay', google_pay: 'Google Pay', bank_transfer: 'העברה בנקאית' };
const fieldLabels = { full_name: 'שם מלא', phone: 'נייד לקבלת סיכום', email: 'אימייל', national_id: 'תעודת זהות' };
export function GrowSubscriptionPurchase() {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ full_name: '', phone: '', email: '', national_id: '' });
  const [method, setMethod] = useState<GrowPaymentMethod | ''>('');
  const [consent, setConsent] = useState(false);
  const [cardMandate, setCardMandate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const offer = useQuery({ queryKey: ['grow-subscription-offer'], queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'offer' } });
    if (error) throw error;
    return data.offer as Offer | null;
  }});
  const entitlements = useQuery({ queryKey: ['grow-my-entitlements'], refetchInterval: 15000, queryFn: async () => {
    const { data, error } = await supabase.from('grow_subscription_entitlements').select('title,expires_at,plan_code,cancelled_at').gt('expires_at', new Date().toISOString());
    if (error) throw error;
    return data;
  }});
  const selected = offer.data?.methods.find(m => m.id === method);
  const fields = Array.from(new Set<GrowCustomerField>([...(selected?.fields ?? []), 'phone']));
  const valid = !!selected && fields.every(field => field === 'phone' ? /^05\d{8}$/.test(values.phone) : field === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) : field === 'national_id' ? /^\d{9}$/.test(values.national_id) : values.full_name.trim().split(/\s+/).length >= 2);
  if (!offer.data && !entitlements.data?.length) return null;
  async function create() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'create', payment_method: method, card_mandate: method === 'card' && cardMandate, ...Object.fromEntries(fields.map(f => [f, values[f]])) } });
      if (error || !data?.payment_url) throw new Error();
      setLink(data.payment_url);
    } catch { toast.error('יצירת קישור התשלום נכשלה; לא הופעל מנוי'); } finally { setBusy(false); }
  }
  return <section className="space-y-3 border-t pt-4">
    {entitlements.data?.filter(e => e.plan_code !== 'personal_whatsapp_monthly').map((e, index) => <div key={index}>
      <p className="text-sm"><span className="font-semibold">{e.title}</span> · {e.cancelled_at ? 'בוטל, ' : ''}פעיל עד {new Date(e.expires_at).toLocaleDateString('he-IL')}
        {e.plan_code === 'personal_whatsapp_monthly' && !e.cancelled_at && <button type="button" className="ms-2 text-sm font-bold underline underline-offset-2" style={{ color: '#2563eb' }} onClick={() => setCancelOpen(v => !v)}>ביטול</button>}</p>
      {e.plan_code === 'personal_whatsapp_monthly' && !e.cancelled_at && cancelOpen && <PersonalWaCancel onDone={() => { setCancelOpen(false); void entitlements.refetch(); }} onClose={() => setCancelOpen(false)} />}
    </div>)}
    {offer.data && <Button variant="outline" onClick={() => setOpen(true)}>{offer.data.title} · ₪6,500</Button>}
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) { setLink(null); setConsent(false); setCardMandate(false); } }}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>{offer.data?.title}</DialogTitle></DialogHeader>
      <p className="text-2xl font-semibold">₪{offer.data?.amount_ils.toLocaleString('he-IL')}</p>
      {offer.data?.environment === 'sandbox' && <p role="status" className="text-sm text-destructive">תשלום בדיקה</p>}
      {!link && <>
        <div className="space-y-2"><Label>אמצעי תשלום</Label><Select value={method} onValueChange={v => setMethod(v as GrowPaymentMethod)}><SelectTrigger aria-label="אמצעי תשלום"><SelectValue placeholder="בחירת אמצעי תשלום" /></SelectTrigger><SelectContent>
          {Object.entries(methodLabels).map(([id, label]) => { const available = offer.data?.methods.some(m => m.id === id); const Icon = id === 'card' ? CreditCard : id === 'bank_transfer' ? Landmark : Smartphone; return <SelectItem key={id} value={id} disabled={!available}><span className="flex items-center gap-2"><Icon className="h-4 w-4" />{label}</span></SelectItem>; })}
        </SelectContent></Select></div>
        {selected && fields.map(field => <div key={field} className="space-y-2"><Label htmlFor={`grow-${field}`}>{fieldLabels[field]}</Label><Input id={`grow-${field}`} dir={field === 'full_name' ? 'rtl' : 'ltr'} type={field === 'email' ? 'email' : 'text'} inputMode={field === 'phone' ? 'tel' : field === 'national_id' ? 'numeric' : undefined} maxLength={field === 'phone' ? 10 : field === 'national_id' ? 9 : 150} value={values[field]} onChange={e => setValues(v => ({ ...v, [field]: e.target.value }))} /></div>)}
        <details className="text-sm"><summary className="cursor-pointer">תנאי המנוי</summary><p className="mt-2 whitespace-pre-wrap">{offer.data?.duration_days} ימים · חיוב יחיד, ללא חידוש אוטומטי{ '\n' }{offer.data?.benefits}</p></details>
        <Label className="flex items-center gap-2"><Checkbox checked={consent} onCheckedChange={v => setConsent(v === true)} />אישור תנאי המנוי והתשלום</Label>
        {method === 'card' && <Label className="flex items-start gap-2 text-sm"><Checkbox checked={cardMandate} onCheckedChange={v => setCardMandate(v === true)} />שמירת הכרטיס בGrow ואישור בדיקות מסגרת וחיוב אוטומטי בעלות הפניות כשאין יתרה מספקת, עד לתקרה היומית שהגדרתי; ללא אישור נוסף לכל חיוב.</Label>}
      </>}
      {link ? <Button asChild className="mt-3 min-h-12 w-full"><a href={link}><LockKeyhole className="h-4 w-4" />תשלום מאובטח</a></Button> : <Button className="mt-3 min-h-12 w-full" onClick={create} disabled={busy || !consent || !valid}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}תשלום מאובטח</Button>}
    </DialogContent></Dialog>
  </section>;
}

const CANCEL_ERRORS: Record<string, string> = { code_recently_sent: 'קוד נשלח לפני פחות מדקה, אפשר לבקש שוב בעוד רגע', no_phone: 'אין מספר נייד בפרופיל, יש להוסיף אותו קודם', sms_failed: 'שליחת הקוד נכשלה, אפשר לנסות שוב', wrong_code: 'הקוד שגוי', code_expired: 'הקוד פג תוקף, יש לבקש קוד חדש', too_many_attempts: 'יותר מדי ניסיונות, יש לבקש קוד חדש', recurring_cancellation_not_confirmed: 'ביטול החיוב החודשי לא אושר. לא בוטל כלום' };
async function cancelCall(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('grow-payments', { body });
  if (error) { const payload = await (error as { context?: Response }).context?.json?.().catch(() => null); throw new Error(CANCEL_ERRORS[payload?.error] ?? 'הפעולה נכשלה, אפשר לנסות שוב'); }
  return data as { phone_tail?: string; verified?: boolean };
}

/** Inline cancel of the personal WhatsApp: explains what stops, then allows it only after an SMS code to the account's phone. */
export function PersonalWaCancel({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const disconnect = useServerFn(disconnectPersonalWa);
  const queryClient = useQueryClient();
  const [tail, setTail] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const data = await cancelCall({ action: 'personal_wa_cancel_code' }); setTail(data.phone_tail ?? ''); setCode(''); }
    catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };
  const verify = async () => {
    if (code.length !== OTP_LENGTH || !workspace) return;
    setBusy(true);
    try {
      await cancelCall({ action: 'personal_wa_cancel_verify', code });
      await disconnect({ data: { workspace } });
      await queryClient.invalidateQueries({ queryKey: ['personal-wa-accounts'] });
      toast.success('הוואטסאפ האישי בוטל וכל הפעילות בו נעצרה');
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };
  return <div dir="rtl" className="mt-2 space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
    <p className="font-semibold">ביטול הוואטסאפ האישי</p>
    <p className="text-muted-foreground">הביטול עוצר מיד את כל הפעילות מהוואטסאפ האישי: קמפיינים, מענה של ריטה בשמך, סריקות ושליחות מתוזמנות, וגם כל פעילות עתידית. החיוב החודשי לא יתחדש.</p>
    {tail === null
      ? <div className="flex justify-between gap-2"><Button type="button" variant="ghost" size="sm" onClick={onClose}>חזרה</Button><Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void send()}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}שליחת קוד אימות בהודעת SMS</Button></div>
      : <>
        <p>שלחנו קוד בן {OTP_LENGTH} ספרות לנייד שמסתיים בספרות {tail}</p>
        <Input dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={OTP_LENGTH} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))} placeholder="קוד אימות" aria-label="קוד אימות לביטול" className="text-center text-lg tracking-[0.4em]" />
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="text-xs text-muted-foreground underline" disabled={busy} onClick={() => void send()}>שליחת קוד חדש</button>
          <Button type="button" variant="destructive" size="sm" disabled={busy || code.length !== OTP_LENGTH} onClick={() => void verify()}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}אישור הביטול</Button>
        </div>
      </>}
  </div>;
}
