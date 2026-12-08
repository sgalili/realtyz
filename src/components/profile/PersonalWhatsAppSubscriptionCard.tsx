import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Hourglass, Loader2, LockKeyhole, KeyRound, RefreshCw, Unplug } from 'lucide-react';
import { getPersonalWaSetup, beginPersonalWaLink, pollPersonalWaLink, disconnectPersonalWa } from '@/lib/personalWhatsAppSetup.functions';
import { personalWaPollDelay, type PersonalWaLinkResult } from '@/lib/personalWhatsAppLinkPolicy';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/hooks/useAuth';
import { personalWaTrialSecondsLeft, PERSONAL_WA_TRIAL_MESSAGES, showPersonalWaSubscriptionOffer } from '@/lib/personalWhatsAppTrialPolicy';
import { openOfficialWhatsApp } from '@/lib/officialWa';
import { personalWaSetupRequest } from '../../../supabase/functions/_shared/personalWaOnboarding';
import { PersonalWhatsAppIdentityCard } from './PersonalWhatsAppIdentityCard';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { GrowCustomerField } from '../../../supabase/functions/_shared/growPayment';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

const fieldLabels: Record<GrowCustomerField, string> = { full_name: 'שם מלא', phone: 'נייד לקבלת אישור התשלום', email: 'אימייל', national_id: 'תעודת זהות' };
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 10);

export const personalWaSetupKey = (workspace: string | null | undefined) => ['personal-whatsapp-setup', workspace] as const;

export function usePersonalWhatsAppSetup() {
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const read = useServerFn(getPersonalWaSetup);
  return useQuery({ queryKey: [...personalWaSetupKey(workspace), user?.id], enabled: !!workspace && !!user, staleTime: 15_000, refetchInterval: 30_000, queryFn: () => {
    if (!workspace) throw new Error('יש לבחור את החשבון שלך');
    return read({ data: { workspace } });
  } });
}

/** Every personal sending entry uses the same account-bound trial and subscription. */
export function PersonalWhatsAppSubscriptionCard({ onConnected, showIdentity = true, openRequest = 0 }: { onConnected?: () => void; showIdentity?: boolean; openRequest?: number }) {
  const setup = usePersonalWhatsAppSetup();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const [link, setLink] = useState<string | null>(null);
  const [startTrial, setStartTrial] = useState(false);
  const [subscribe, setSubscribe] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnectBusy, setDisconnectBusy] = useState(false);
  const disconnect = useServerFn(disconnectPersonalWa);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  if (!setup.isEnabled) return <p role="status" className="text-sm text-muted-foreground">החשבון עדיין נטען. אפשר לרענן את הדף בעוד רגע.</p>;
  if (setup.isPending) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (setup.isError) return <p role="alert" className="text-sm text-destructive">{setup.error instanceof Error ? setup.error.message : 'לא ניתן לבדוק את מצב החיבור כרגע.'}</p>;
  const { stage, trial, paid } = setup.data;
  const seconds = personalWaTrialSecondsLeft(trial?.activatedAt, now);
  const countdown = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  const refresh = () => { void setup.refetch(); };
  const payment = <PersonalWhatsAppPaymentStep pending={stage === 'payment_pending' || !!link} link={link} onLink={setLink} onRefresh={refresh} />;
  async function confirmDisconnect() {
    if (!workspace || disconnectBusy) return;
    setDisconnectBusy(true);
    try {
      await disconnect({ data: { workspace } });
      await queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace) });
      setDisconnectOpen(false);
      toast.success('הוואטסאפ האישי נותק והמופע נמחק');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'הניתוק נכשל'); }
    finally { setDisconnectBusy(false); }
  }
  return <div className="space-y-3">
    {showIdentity && stage !== 'link' && !startTrial && <PersonalWhatsAppIdentityCard phone={setup.data.phone ?? trial?.phone} />}
    {trial?.activatedAt && trial.active && stage === 'connected' && <div role="status" className="space-y-1 rounded-md border border-social-whatsapp/25 bg-social-whatsapp/5 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">הזמן שנותר לניסיון</p><p dir="ltr" className="text-lg font-bold tabular-nums">{countdown}</p></div>
      <p className="text-xs text-muted-foreground">{trial.used}/{PERSONAL_WA_TRIAL_MESSAGES} הודעות ניסיון</p>
      {showPersonalWaSubscriptionOffer(paid, trial.active, stage === 'connected') && <Button variant="outline" className="personal-wa-source-button min-h-9 w-full text-sm text-foreground" onClick={() => setSubscribe(true)}><LockKeyhole className="h-4 w-4" />המשך למנוי · 59 ש"ח לחודש</Button>}
    </div>}
    {stage === 'connected' ? <div className="flex flex-wrap items-center justify-between gap-2"><div role="status" className="flex items-center gap-2 text-sm">
      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
      <span>הוואטסאפ האישי מחובר{setup.data.phone ? <> · <span dir="ltr">{`0${setup.data.phone.slice(3, 5)}-${setup.data.phone.slice(5)}`}</span></> : null}</span>
    </div><Button type="button" variant="ghost" size="sm" className="gap-1 text-destructive hover:text-destructive" onClick={() => setDisconnectOpen(true)}><Unplug className="h-4 w-4" />ניתוק ומחיקת המופע</Button></div> : stage === 'link' || (stage === 'trial_offer' && (startTrial || openRequest > 0)) ? <PersonalWhatsAppLinkStep provisioningReady={setup.data.provisioningReady} paid={paid} initialPhone={setup.data.phone ?? trial?.phone ?? null} onConnected={onConnected} showIdentity={showIdentity} onRequirePayment={refresh} openRequest={openRequest} initiallyPending={setup.data.connectionPending} /> : stage === 'trial_offer' ? <>
      <Button className="min-h-11 h-auto w-full whitespace-normal py-3" onClick={() => setStartTrial(true)}><WhatsAppIcon className="h-4 w-4 shrink-0" />התחל 3 ימי ניסיון חינם בוואטסאפ האישי</Button>
      <p className="text-sm text-muted-foreground">ניסיון חד-פעמי לחשבון ולמספר · עד 25 הודעות</p>
    </> : trial?.activatedAt ? payment : <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => { void openOfficialWhatsApp(personalWaSetupRequest(trial?.phone ?? '')); }}><WhatsAppIcon className="h-4 w-4" />המשך החיבור עם ריטה</Button>}
    <Dialog open={subscribe && !paid} onOpenChange={setSubscribe}><DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right"><DialogHeader><DialogTitle>מנוי וואטסאפ אישי</DialogTitle></DialogHeader>{payment}</DialogContent></Dialog>
    <AlertDialog open={disconnectOpen} onOpenChange={open => { if (!disconnectBusy) setDisconnectOpen(open); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>ניתוק הוואטסאפ האישי</AlertDialogTitle><AlertDialogDescription>המופע האישי יימחק לצמיתות ב-Green API, משימות שטרם נשלחו יבוטלו והחיבור יוסר. לא תישלח שום הודעה. ניסיון שכבר נוצל לא יתחדש.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={disconnectBusy}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={disconnectBusy} onClick={event => { event.preventDefault(); void confirmDisconnect(); }}>{disconnectBusy ? 'מנתק…' : 'ניתוק ומחיקה'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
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
          <p className="flex items-center gap-2"><Hourglass className="h-4 w-4 animate-[pulse_3s_ease-in-out_infinite]" aria-hidden="true" />ממתינים לאישור התשלום. חיבור המספר ייפתח מיד לאחר האישור.</p>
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

function PersonalWhatsAppLinkStep({ provisioningReady, paid, initialPhone, onConnected, showIdentity, onRequirePayment, openRequest, initiallyPending }: { provisioningReady: boolean; paid: boolean; initialPhone: string | null; onConnected: (() => void) | undefined; showIdentity: boolean; onRequirePayment: () => void; openRequest: number; initiallyPending: boolean }) {
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const queryClient = useQueryClient();
  const begin = useServerFn(beginPersonalWaLink);
  const poll = useServerFn(pollPersonalWaLink);
  const [phone, setPhone] = useState(digits(initialPhone?.startsWith('972') ? `0${initialPhone.slice(3)}` : initialPhone ?? ''));
  const [busy, setBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState(initiallyPending);
  const [formOpen, setFormOpen] = useState(false);
  const [result, setResult] = useState<PersonalWaLinkResult | null>(null);
  const validPhone = /^05\d{8}$/.test(phone);
  const [sendError, setSendError] = useState('');
  const [otpChannel, setOtpChannel] = useState('');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [waitStart, setWaitStart] = useState<number | null>(null);
  const [phaseStart, setPhaseStart] = useState<number>(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const secs = (from: number | null) => from ? Math.max(0, Math.floor((now - from) / 1000)) : 0;
  useEffect(() => { if (openRequest > 0 && !verified && !initiallyPending) setFormOpen(true); }, [openRequest, verified, initiallyPending]);

  async function sendOtp() {
    setBusy(true);
    try {
      setSendError(''); setWaitStart(Date.now());
      const { data, error } = await supabase.functions.invoke('whatsapp-auth', { body: { action: 'send', phone } });
      let reason = typeof data?.error === 'string' ? data.error : '';
      if (error && !reason) { const ctx = (error as { context?: Response }).context; const body = ctx ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null; reason = body?.error ?? ''; }
      if (error || data?.success !== true) throw new Error(reason || 'שליחת הקוד נכשלה. אין כרגע חיבור תקין לשליחה, נסו שוב בעוד רגע');
      if (data?.test) throw new Error('זהו מספר בדיקה, ולכן לא נשלח אליו קוד אמיתי');
      setOtpChannel(data?.channel === 'sms' ? 'SMS' : 'וואטסאפ');
      setOtpSent(true); setOtp(''); setSentAt(Date.now()); toast.success('שלחנו קוד אימות');
    } catch (e) { const m = e instanceof Error ? e.message : 'שליחת הקוד נכשלה'; setSendError(m); toast.error(m); } finally { setBusy(false); setWaitStart(null); }
  }
  async function verifyOtp() {
    setBusy(true); setWaitStart(Date.now());
    try {
      const { data, error } = await supabase.functions.invoke('whatsapp-auth', { body: { action: 'personal_wa_verify', phone, code: otp } });
      if (error || !data?.verified) throw new Error(data?.error ?? 'הקוד שגוי');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'האימות נכשל'); setBusy(false); setWaitStart(null); return; }
    setBusy(false); setWaitStart(null);
    setVerified(true);
  }
  const starting = useRef(false);
  const connectedCallback = useRef(onConnected);
  useEffect(() => { connectedCallback.current = onConnected; }, [onConnected]);
  const resultKind = result?.kind;
  useEffect(() => { setPhaseStart(Date.now()); }, [resultKind, result?.value]);
  const waiting = resultKind === 'code' || resultKind === 'linked' || resultKind === 'provisioning';

  // Poll the real instance and resume the intended campaign only after verified connection.
  useEffect(() => {
    if (!waiting || !workspace) return;
    let stopped = false;
    let polling = false;
    const clearTimers = () => {
      window.clearInterval(pollTimer);
      if (codeTimer) window.clearTimeout(codeTimer);
    };
    const pollTimer = window.setInterval(async () => {
      if (stopped || polling) return;
      polling = true;
      try {
        const r = await poll({ data: { workspace, phone } });
        if (r.connected && !stopped) {
          clearTimers();
          toast.success('הוואטסאפ האישי חובר');
          window.dispatchEvent(new CustomEvent('realtyz:wa-mode-changed', { detail: 'qr_session' }));
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace) }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-groups', workspace] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-contacts', workspace] }),
          ]);
          if (!stopped) { setResult({ kind: 'linked', value: 'done' }); connectedCallback.current?.(); }
        } else if (!stopped && 'kind' in r && r.kind === 'provisioning') {
          setResult({ kind: 'provisioning', value: '' });
        } else if (!stopped && 'kind' in r && r.kind === 'code' && r.value) {
          setResult({ kind: 'code', value: r.value });
        }
      } catch (e) {
        if (!stopped) {
          clearTimers();
          setResult({ kind: 'unavailable', value: '' });
          toast.error(e instanceof Error ? e.message : 'החיבור נכשל');
        }
      } finally { polling = false; }
    }, personalWaPollDelay(resultKind ?? 'provisioning'));
    const codeTimer = resultKind === 'code' ? window.setTimeout(() => {
      setResult(current => current?.kind === 'code' ? { kind: 'expired', value: '' } : current);
    }, 150000) : null;
    return () => { stopped = true; clearTimers(); };
  }, [waiting, resultKind, workspace, phone, poll, queryClient]);

  async function start(silent = false) {
    if (!workspace || starting.current) return;
    starting.current = true;
    if (!silent) { setBusy(true); setWaitStart(Date.now()); }
    try {
      const next = await begin({ data: { workspace, phone } });
      if (next.kind === 'payment_required') { setResult({ kind: 'unavailable', value: '' }); onRequirePayment(); return; }
      setResult(next);
      await queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace) });
    } catch (e) {
      if (!silent) toast.error(e instanceof Error ? e.message : 'לא ניתן להתחיל חיבור כרגע');
    } finally {
      starting.current = false;
      if (!silent) { setBusy(false); setWaitStart(null); }
    }
  }

  const done = result?.kind === 'linked' && result.value === 'done';
  const step = done ? 4 : result && result.kind !== 'verify' && result.kind !== 'unavailable' && result.kind !== 'duplicate' ? 3 : otpSent || verified ? 2 : 1;
  const steps = ['מספר טלפון', 'אימות קוד', 'קישור בטלפון', 'אישור חיבור'];

  return (
    <div className="space-y-3">
      {showIdentity && <PersonalWhatsAppIdentityCard phone={/^05\d{8}$/.test(phone) ? phone : null} />}
      {!verified && !formOpen && !result ? (
        <Button className="min-h-11 w-full bg-social-whatsapp text-base text-social-foreground hover:bg-social-whatsapp/90" onClick={() => setFormOpen(true)}><WhatsAppIcon className="h-5 w-5" />התחבר לוואטסאפ</Button>
      ) : <>
        <ol className="grid grid-cols-4 gap-1 text-center text-xs" aria-label="שלבי החיבור">
          {steps.map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined} className="flex flex-col items-center gap-1">
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${step > i + 1 || (done && i === 3) ? 'bg-social-whatsapp text-social-foreground' : step === i + 1 ? 'border-2 border-social-whatsapp bg-background text-foreground' : 'border border-border bg-background text-muted-foreground'}`}>{step > i + 1 || (done && i === 3) ? '✓' : i + 1}</span>
            <span className={step === i + 1 ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
          </li>)}
        </ol>
        {waitStart && <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />המערכת עובדת… {secs(waitStart)} שניות</p>}
        {result?.kind === 'duplicate' ? (
          <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <p className="font-semibold text-foreground">המספר הזה כבר משויך לחיבור קיים</p>
            <p className="text-muted-foreground">סטטוס החיבור הקיים: {result.value === 'connected' ? 'מחובר' : 'ממתין לקישור'}. לא נפתח חיבור נוסף לאותו מספר. כדי לחבר אותו כאן יש לנתק קודם את החיבור הקיים, מהחשבון שבו הוא מחובר.</p>
            <Button type="button" variant="outline" size="sm" onClick={() => { setResult(null); setOtpSent(false); setVerified(false); }}>חיבור מספר אחר</Button>
          </div>
        ) : verified && (!result || result.kind === 'unavailable') ? (
          <div className="space-y-3 rounded-xl border border-social-whatsapp/25 bg-social-whatsapp/5 p-4">
            {provisioningReady ? <>
              <p role="status" className="font-semibold text-foreground">המספר אומת. עכשיו נפיק קוד קישור למכשיר</p>
              <p className="text-sm text-muted-foreground">הקוד יופיע כאן על המסך, ותקלידו אותו בוואטסאפ שבטלפון.</p>
              <Button type="button" className="min-h-11 w-full gap-2 bg-social-whatsapp text-social-foreground hover:bg-social-whatsapp/90" disabled={busy || !validPhone} onClick={() => void start()}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <KeyRound className="h-5 w-5" />}קבלת קוד קישור</Button>
            </> : <>
              <p role="status" className="font-semibold text-foreground">הבקשה התקבלה</p>
              <p className="text-sm leading-relaxed text-muted-foreground">החיבור ייפתח לאחר הזנת מפתח השותפים ובדיקת החיבור. לא נוצר מופע ולא נשלחה הודעה.</p>
              <Button type="button" className="min-h-11 bg-social-whatsapp text-base text-social-foreground hover:bg-social-whatsapp/90" onClick={() => { void openOfficialWhatsApp(personalWaSetupRequest(phone)); }}><WhatsAppIcon className="h-5 w-5" />פתיחת שיחה עם ריטה</Button>
            </>}
          </div>
        ) : done ? (
          <p role="status" className="flex items-center justify-center gap-2 rounded-xl bg-social-whatsapp/10 p-4 text-base font-semibold text-foreground"><CheckCircle2 className="h-6 w-6 text-social-whatsapp" />החיבור הושלם בהצלחה. הוואטסאפ האישי שלך מחובר</p>
        ) : result?.kind === 'expired' ? (
          <div className="space-y-3 text-center"><p role="status" className="rounded-lg bg-muted p-3 text-sm">פג תוקף קוד הקישור. אפשר לקבל קוד חדש.</p><Button disabled={busy} onClick={() => void start()}><RefreshCw className="h-4 w-4" />רענן קוד</Button></div>
        ) : !result || result.kind === 'verify' ? (
          <div className="space-y-3">
            <div className="space-y-1.5"><Label htmlFor="pwa-phone">מספר הוואטסאפ האישי שלך</Label>
            <Input id="pwa-phone" dir="ltr" inputMode="tel" value={phone} disabled={otpSent} onChange={e => setPhone(digits(e.target.value))} /></div>
            {sendError && !otpSent && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">{sendError}. הקוד לא נשלח.</p>}
            {!otpSent ? <Button className="min-h-11 w-full bg-social-whatsapp text-social-foreground hover:bg-social-whatsapp/90" disabled={busy || !validPhone} onClick={() => void sendOtp()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppIcon className="h-4 w-4" />}שליחת קוד אימות</Button> : <>
              <p className="rounded-lg bg-social-whatsapp/10 p-2 text-sm">שלחנו קוד אימות של 4 ספרות ב{otpChannel} למספר {phone}. הקלידו אותו כאן בשדה הקוד.</p>
              <p className="text-xs text-muted-foreground">{secs(sentAt) < 60 ? `לא הגיע? אפשר לשלוח שוב בעוד ${60 - secs(sentAt)} שניות` : 'לא הגיע? אפשר לשלוח קוד חדש'}</p>
              <div className="space-y-1.5"><Label htmlFor="pwa-otp">קוד האימות שקיבלת</Label>
              <Input id="pwa-otp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
              <Button className="min-h-11 w-full" disabled={busy || otp.length !== 4} onClick={() => void verifyOtp()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}אימות והמשך</Button>
              <div className="flex justify-between text-sm"><button type="button" className="underline" onClick={() => { setOtpSent(false); setResult(null); }}>שינוי מספר</button><button type="button" className="underline disabled:opacity-50" disabled={busy || secs(sentAt) < 60} onClick={() => void sendOtp()}>שליחת קוד חדש</button></div>
            </>}
          </div>
        ) : (
          <div className="space-y-3 text-center">
            {result.kind === 'code' && <>
              <p className="text-sm font-semibold">קוד הקישור שלך מופיע כאן:</p>
              <p dir="ltr" className="rounded-lg border border-social-whatsapp/30 bg-social-whatsapp/5 p-3 text-3xl font-bold tracking-widest">{result.value || '...'}</p>
              <p className="text-sm">קוד הקישור מופיע כאן על המסך. בטלפון הנייד פתחו וואטסאפ, היכנסו ל"מכשירים מקושרים", ואז "קישור מכשיר", ואז "קישור באמצעות מספר טלפון", והקלידו שם את הקוד.</p>
              <p className="text-xs text-muted-foreground">{secs(phaseStart) < 150 ? `הקוד בתוקף עוד כ־${150 - secs(phaseStart)} שניות` : 'אם הקוד לא עבד, לחצו על רענן קוד'}</p>
            </>}
            {result.kind === 'provisioning' && <p role="status" className="rounded-lg bg-muted p-3 text-sm">מכינים את החיבור האישי שלך. זה יכול להימשך עד 5 דקות, והקוד יופיע כאן אוטומטית.</p>}
            {result.kind === 'linked' && <p role="status" className="text-sm text-success">המכשיר קושר. מאשרים את החיבור…</p>}
            <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Hourglass className="h-4 w-4 animate-[pulse_3s_ease-in-out_infinite]" aria-hidden="true" />{result.kind === 'provisioning' ? `מכינים את החיבור… ${secs(phaseStart)} שניות (עד 5 דקות)` : `ממתינים לקישור בטלפון… ${secs(phaseStart)} שניות`}</p>
            {result.kind === 'code' && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void start()}><RefreshCw className="h-4 w-4" />רענן קוד</Button>}
          </div>
        )}
      </>}
    </div>
  );
}
