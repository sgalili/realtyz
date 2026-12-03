import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Loader2, LockKeyhole, QrCode, KeyRound } from 'lucide-react';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { getPersonalWaSetup, beginPersonalWaLink, pollPersonalWaLink } from '@/lib/personalWhatsAppSetup.functions';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import type { GrowCustomerField } from '../../../supabase/functions/_shared/growPayment';

const fieldLabels: Record<GrowCustomerField, string> = { full_name: 'שם מלא', phone: 'נייד לקבלת אישור התשלום', email: 'אימייל', national_id: 'תעודת זהות' };
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 10);

export const personalWaSetupKey = (workspace: string | null | undefined) => ['personal-whatsapp-setup', workspace] as const;

/** Reads where the user stands: unpaid → payment pending → link number → connected. */
export function usePersonalWhatsAppSetup() {
  const workspace = useActiveWorkspaceOwnerId();
  const read = useServerFn(getPersonalWaSetup);
  return useQuery({ queryKey: personalWaSetupKey(workspace), enabled: !!workspace, staleTime: 30_000, queryFn: () => read({ data: { workspace: workspace! } }) });
}

/**
 * Personal WhatsApp number, in strict order: 59 ILS monthly payment first (its
 * own screen), then number + pairing code or QR, then a quiet automatic
 * connection. Official Meta messages keep working throughout.
 */
export function PersonalWhatsAppSubscriptionCard() {
  const setup = usePersonalWhatsAppSetup();
  const [link, setLink] = useState<string | null>(null);
  if (setup.isPending) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (setup.isError) return <p role="alert" className="text-sm text-destructive">{setup.error instanceof Error ? setup.error.message : 'לא ניתן לבדוק את מצב החיבור כרגע.'}</p>;
  const stage = setup.data.stage;
  if (stage === 'connected') return (
    <div role="status" className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
      <CheckCircle2 className="h-5 w-5 shrink-0 text-[hsl(142_70%_40%)]" />
      <span>הוואטסאפ האישי מחובר{setup.data.phone ? <> · <span dir="ltr">{`0${setup.data.phone.slice(3, 5)}-${setup.data.phone.slice(5)}`}</span></> : null}. הודעות רשמיות ממשיכות לצאת מהמספר הרשמי.</span>
    </div>
  );
  if (stage === 'link') return <PersonalWhatsAppLinkStep />;
  return <PersonalWhatsAppPaymentStep pending={stage === 'payment_pending' || !!link} link={link} onLink={setLink} onRefresh={() => void setup.refetch()} />;
}

function PersonalWhatsAppPaymentStep({ pending, link, onLink, onRefresh }: { pending: boolean; link: string | null; onLink: (url: string) => void; onRefresh: () => void }) {
  const [values, setValues] = useState<Record<GrowCustomerField, string>>({ full_name: '', phone: '', email: '', national_id: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  // While a payment is open, look for its confirmation every few seconds.
  useEffect(() => { if (!pending) return; const t = window.setInterval(onRefresh, 6000); return () => window.clearInterval(t); }, [pending, onRefresh]);
  const offer = useQuery({
    queryKey: ['personal-whatsapp-offer'],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'personal_wa_offer' } });
      if (error) throw error;
      return data as { available: boolean; amount_ils: number; methods: { id: string; fields: GrowCustomerField[] }[] };
    },
  });
  const fields = Array.from(new Set<GrowCustomerField>([...(offer.data?.methods[0]?.fields ?? []), 'phone']));
  const valid = fields.every(f => f === 'phone' ? /^05\d{8}$/.test(values.phone) : f === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) : f === 'national_id' ? /^\d{9}$/.test(values.national_id) : values.full_name.trim().split(/\s+/).length >= 2);
  const available = offer.data?.available === true && !!offer.data.methods.length;

  async function pay() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'personal_wa_create', terms_accepted: true, ...Object.fromEntries(fields.map(f => [f, values[f]])) } });
      if (error || !data?.payment_url) throw new Error();
      onLink(data.payment_url);
      window.open(data.payment_url, '_blank', 'noopener');
    } catch { toast.error('לא הצלחנו לפתוח את דף התשלום. אפשר לנסות שוב.'); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-medium text-muted-foreground">שלב 1 מתוך 2 · תשלום</p>
      <div className="flex items-baseline justify-between gap-2 rounded-lg border p-3">
        <span className="text-sm">שליחת הודעות מהמספר האישי שלך</span>
        <span className="whitespace-nowrap text-lg font-semibold">59 ₪ לחודש</span>
      </div>
      {pending ? (
        <div role="status" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />ממתינים לאישור התשלום. חיבור המספר ייפתח מיד לאחר האישור.</p>
          {link && <Button asChild variant="outline" className="min-h-11 w-full"><a href={link} target="_blank" rel="noopener"><LockKeyhole className="h-4 w-4" />מעבר לתשלום מאובטח</a></Button>}
        </div>
      ) : offer.isPending ? <div className="flex justify-center py-2"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : !available ? (
        <p className="text-sm text-muted-foreground">התשלום יהיה זמין כאן בקרוב.</p>
      ) : (
        <>
          {fields.map(f => <div key={f} className="space-y-1.5"><Label htmlFor={`pwa-${f}`}>{fieldLabels[f]}</Label><Input id={`pwa-${f}`} dir={f === 'full_name' ? 'rtl' : 'ltr'} type={f === 'email' ? 'email' : 'text'} inputMode={f === 'phone' ? 'tel' : f === 'national_id' ? 'numeric' : undefined} value={values[f]} onChange={e => setValues(v => ({ ...v, [f]: f === 'phone' ? digits(e.target.value) : e.target.value }))} /></div>)}
          <Label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={v => setConsent(v === true)} />אני מאשר/ת חיוב חודשי מתחדש של 59 ₪ בכרטיס האשראי, עד לביטול.</Label>
          <Button className="min-h-11 w-full" disabled={busy || !consent || !valid} onClick={pay}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}תשלום מאובטח</Button>
        </>
      )}
    </div>
  );
}

function PersonalWhatsAppLinkStep() {
  const workspace = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const begin = useServerFn(beginPersonalWaLink);
  const poll = useServerFn(pollPersonalWaLink);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: 'code' | 'qr' | 'unavailable' | 'linked'; value: string } | null>(null);
  const waiting = result?.kind === 'code' || result?.kind === 'qr' || result?.kind === 'linked';

  // Quietly watch for the phone to finish linking, then refresh everywhere.
  useEffect(() => {
    if (!waiting || !workspace) return;
    let stopped = false;
    const t = window.setInterval(async () => {
      try {
        const r = await poll({ data: { workspace, phone } });
        if (r.connected && !stopped) { window.clearInterval(t); toast.success('הוואטסאפ האישי חובר'); window.dispatchEvent(new CustomEvent('realtyz:wa-mode-changed', { detail: 'qr_session' })); await queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace) }); }
      } catch (e) { window.clearInterval(t); setResult(null); toast.error(e instanceof Error ? e.message : 'החיבור נכשל'); }
    }, 4000);
    return () => { stopped = true; window.clearInterval(t); };
  }, [waiting, workspace, phone, poll, queryClient]);

  async function start(method: 'code' | 'qr') {
    if (!workspace) return;
    setBusy(true);
    try { setResult(await begin({ data: { workspace, phone, method } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'לא ניתן להתחיל חיבור כרגע'); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-[hsl(142_70%_40%)]" />התשלום אושר · שלב 2 מתוך 2 · חיבור המספר</p>
      {result?.kind === 'unavailable' ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">התשלום התקבל ואנחנו מכינים עבורך את החיבור. נעדכן אותך ברגע שאפשר לחבר את המספר.</p>
      ) : !result ? (
        <>
          <div className="space-y-1.5"><Label htmlFor="pwa-number">מספר הוואטסאפ האישי</Label><Input id="pwa-number" dir="ltr" inputMode="tel" placeholder="05X-XXXXXXX" value={phone} onChange={e => setPhone(digits(e.target.value))} /></div>
          <div className="grid grid-cols-2 gap-2">
            <Button className="min-h-11" disabled={busy || !/^05\d{8}$/.test(phone)} onClick={() => void start('code')}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}קבלת קוד</Button>
            <Button variant="outline" className="min-h-11" disabled={busy || !/^05\d{8}$/.test(phone)} onClick={() => void start('qr')}><QrCode className="h-4 w-4" />סריקת QR</Button>
          </div>
        </>
      ) : (
        <div className="space-y-3 text-center">
          {result.kind === 'code' && <><p className="text-sm">בוואטסאפ בטלפון: הגדרות ← מכשירים מקושרים ← קישור מכשיר ← קישור באמצעות מספר טלפון, והזינו את הקוד:</p><p dir="ltr" className="text-2xl font-bold tracking-[0.3em]">{result.value}</p></>}
          {result.kind === 'qr' && <><p className="text-sm">בוואטסאפ בטלפון: הגדרות ← מכשירים מקושרים ← קישור מכשיר, וסרקו:</p><img src={result.value} alt="קוד QR לחיבור הוואטסאפ" className="mx-auto h-56 w-56" /></>}
          <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />מתחברים ברקע…</p>
          <Button variant="ghost" size="sm" onClick={() => setResult(null)}>שינוי מספר או שיטה</Button>
        </div>
      )}
    </div>
  );
}
