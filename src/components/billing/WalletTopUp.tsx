import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, LockKeyhole } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { GrowCustomerField, GrowPaymentMethod } from '../../../supabase/functions/_shared/growPayment';
import { toast } from 'sonner';
import { PaymentMethodLogo } from './PaymentMethodLogo';
import { WalletPackageSelector } from './WalletPackageSelector';
import { validWalletPackage, walletPackage } from '../../../supabase/functions/_shared/walletPackage';
import { getCreditsPerIls } from '@/lib/credits';

const methods: { id: GrowPaymentMethod; label: string }[] = [
  { id: 'bit', label: 'ביט' },
  { id: 'card', label: 'כרטיס אשראי' },
  { id: 'apple_pay', label: 'Apple Pay' },
  { id: 'google_pay', label: 'Google Pay' },
  { id: 'bank_transfer', label: 'העברה בנקאית' },
];
const labels: Record<GrowCustomerField, string> = { full_name: 'שם מלא', phone: 'מה הטלפון הנייד שלך?', email: 'אימייל', national_id: 'תעודת זהות' };
type Offer = { available: boolean; methods: { id: GrowPaymentMethod; fields: GrowCustomerField[] }[] };
export function WalletTopUp({ onCancel }: { onCancel?: () => void } = {}) {
  const [method, setMethod] = useState<GrowPaymentMethod | null>(null);
  const [amount, setAmount] = useState('');
  const [values, setValues] = useState({ full_name: '', phone: '', email: '', national_id: '' });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<Record<GrowCustomerField, boolean>>>({});
  const profile = useQuery({ queryKey: ['wallet-topup-profile'], queryFn: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data } = await supabase.from('profiles').select('full_name,phone,email').eq('id', auth.user.id).maybeSingle();
    return { full_name: data?.full_name ?? '', phone: localPhone(data?.phone ?? ''), email: data?.email || auth.user.email || '' };
  }});
  useEffect(() => { if (profile.data) setValues(v => ({ ...v, full_name: v.full_name || profile.data!.full_name, phone: v.phone || profile.data!.phone, email: v.email || profile.data!.email })); }, [profile.data]);
  const offer = useQuery({ queryKey: ['wallet-topup-offer'], queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'topup_offer' } });
    if (error || data?.error) throw new Error('payment_options_unavailable');
    return data as Offer;
  }});
  const selected = offer.data?.methods.find(m => m.id === method);
  const previewFields: GrowCustomerField[] = method === 'card' ? ['national_id', 'phone'] : ['phone'];
  const fields = Array.from(new Set<GrowCustomerField>([...(selected?.fields ?? previewFields), 'phone']));
  const fieldValid = (field: GrowCustomerField, value: string) => field === 'phone' ? /^05\d{8}$/.test(value) : field === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) : field === 'national_id' ? /^\d{9}$/.test(value) : value.trim().split(/\s+/).length >= 2;
  const valid = !!selected && validWalletPackage(Number(amount)) && fields.every(field => fieldValid(field, values[field]));
  // Profile details that are already valid stay hidden; only missing ones (or ones the user chose to change) are asked for.
  const known = (field: GrowCustomerField) => field !== 'national_id' && !editing[field] && !!profile.data && fieldValid(field, profile.data[field]) && values[field] === profile.data[field];
  const visibleFields = fields.filter(field => !known(field));
  const knownFields = fields.filter(known);
  const emailOptional = !fields.includes('email') && !fieldValid('email', profile.data?.email ?? '');
  async function pay() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'topup_create', amount_ils: Number(amount), payment_method: method, full_name: values.full_name, email: fieldValid('email', values.email) ? values.email : undefined, ...Object.fromEntries(fields.map(field => [field, values[field]])) } });
      if (error || !data?.payment_url) throw new Error();
      window.location.assign(data.payment_url);
    } catch { toast.error('לא ניתן לפתוח תשלום מאובטח; הארנק לא זוכה'); setBusy(false); }
  }
  return <div className="space-y-4">
    <WalletPackageSelector value={amount} onChange={setAmount} />
    {validWalletPackage(Number(amount)) && (() => {
      const pkg = walletPackage(Number(amount), getCreditsPerIls());
      return <dl aria-label="סיכום הרכישה" className="space-y-1.5 rounded-xl bg-muted/50 p-4 text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">חבילה</dt><dd className="tabular-nums">{Number(amount).toLocaleString('he-IL')} ₪</dd></div>
        {pkg.percent > 0 && <div className="flex justify-between text-success"><dt>בונוס {pkg.percent}%</dt><dd className="tabular-nums">+{pkg.bonusIls.toLocaleString('he-IL')} ₪</dd></div>}
        <div className="flex justify-between"><dt className="text-muted-foreground">קרדיטים לארנק</dt><dd className="tabular-nums">{pkg.credits.toLocaleString('he-IL', { maximumFractionDigits: 2 })}</dd></div>
        <div className="flex justify-between border-t border-border pt-1.5 text-base font-bold"><dt>לתשלום</dt><dd className="tabular-nums">{Number(amount).toLocaleString('he-IL')} ₪</dd></div>
      </dl>;
    })()}
    {!method && validWalletPackage(Number(amount)) && <p className="text-sm font-semibold">אמצעי תשלום</p>}
    {(offer.data as { environment?: string } | undefined)?.environment === 'sandbox' && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">מצב בדיקות: תשלום זה אינו אמיתי והארנק לא יזוכה.</p>}
    {offer.isLoading && <Loader2 role="status" aria-label="טעינת אמצעי תשלום" className="mx-auto h-5 w-5 animate-spin" />}
    {offer.isError && <div role="alert" className="flex items-center justify-between gap-2 text-sm text-muted-foreground">לא ניתן לטעון אמצעי תשלום<Button variant="ghost" onClick={() => void offer.refetch()}>ניסיון נוסף</Button></div>}
    {!validWalletPackage(Number(amount)) ? null : !method ? <div className="grid gap-2">{methods.map(({ id, label }) => <Button key={id} variant="outline" className="min-h-16 w-full justify-start gap-3" disabled={offer.isLoading} onClick={() => setMethod(id)}><PaymentMethodLogo key="logo" method={id} /><span key="label" className="payment-option-label">{label}</span></Button>)}</div> : <form className="space-y-4" onSubmit={event => { event.preventDefault(); void pay(); }}>
      <div className="flex items-center gap-2"><Button type="button" variant="ghost" size="icon" aria-label="בחירת אמצעי תשלום אחר" onClick={() => setMethod(null)}><ArrowRight className="h-5 w-5" /></Button><PaymentMethodLogo method={method} /><span className="payment-option-label font-semibold">{methods.find(m => m.id === method)?.label}</span></div>
      {knownFields.length > 0 && <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span className="min-w-0 truncate" dir="auto">{knownFields.map(f => values[f]).join(' · ')}</span><Button type="button" variant="link" className="h-auto shrink-0 p-0" onClick={() => setEditing(e => ({ ...e, ...Object.fromEntries(knownFields.map(f => [f, true])) }))}>עדכון פרטים</Button></div>}
      {visibleFields.map(field => <div key={field} className="space-y-2"><Label htmlFor={`topup-${field}`}>{labels[field]}</Label><Input id={`topup-${field}`} dir={field === 'full_name' ? 'rtl' : 'ltr'} type={field === 'email' ? 'email' : 'text'} inputMode={field === 'phone' ? 'tel' : field === 'national_id' ? 'numeric' : undefined} maxLength={field === 'phone' ? 10 : field === 'national_id' ? 9 : 150} value={values[field]} onChange={event => setValues(previous => ({ ...previous, [field]: event.target.value }))} /></div>)}
      {emailOptional && <div className="space-y-2"><Label htmlFor="topup-email-optional">אימייל לקבלה (לא חובה)</Label><Input id="topup-email-optional" dir="ltr" type="email" maxLength={254} value={values.email} onChange={event => setValues(previous => ({ ...previous, email: event.target.value }))} /></div>}
      {method === 'card' && <div className="border-s-2 border-border ps-3 text-sm text-muted-foreground"><p>מספר כרטיס · תוקף · CVV</p><p>פרטי הכרטיס מוזנים בעמוד התשלום המאובטח בלבד.</p></div>}
      {method === 'bit' && <p className="text-sm text-muted-foreground">אימות המספר ואישור התשלום יושלמו בביט.</p>}
      {method === 'bank_transfer' && <div className="border-s-2 border-border ps-3 text-sm text-muted-foreground"><p>פרטי הבנק, הסניף, החשבון והאסמכתה יוצגו בעמוד התשלום.</p><p>הארנק יזוכה רק לאחר אישור קבלת ההעברה.</p></div>}
      {!selected && <p role="status" className="text-sm text-muted-foreground">התשלום ייפתח לאחר השלמת חיבור אמצעי התשלום.</p>}
      <div className="flex gap-2">{onCancel && <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={onCancel}>ביטול</Button>}
      <Button type="submit" className="min-h-12 flex-[2]" disabled={!valid || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : method === 'apple_pay' || method === 'google_pay' ? <PaymentMethodLogo method={method} /> : <LockKeyhole className="h-4 w-4" />}{method === 'apple_pay' ? 'תשלום עם Apple Pay' : method === 'google_pay' ? 'תשלום עם Google Pay' : 'תשלום מאובטח'}</Button></div>
    </form>}
    {!method && onCancel && <Button type="button" variant="outline" className="min-h-12 w-full" onClick={onCancel}>ביטול</Button>}
  </div>;
}
function localPhone(raw: string) {
  const d = raw.replace(/\D/g, '');
  return d.startsWith('972') ? `0${d.slice(3)}` : d;
}
