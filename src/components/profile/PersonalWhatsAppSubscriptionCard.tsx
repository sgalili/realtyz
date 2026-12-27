import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { demoPersonas } from '@/lib/demoIdentities';
import { OTP_LENGTH, OTP_SLOTS } from '@/lib/otpPolicy';
import { formatPhoneAsTyped, formatPhoneDisplay } from '@/lib/formatPhone';
import { usePersonalLanguage } from '@/i18n/personalLanguage';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePersonalWaTrialDays } from '@/hooks/usePersonalWaTrialDays';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, TriangleAlert, Hourglass, Loader2, LockKeyhole, KeyRound, RefreshCw, ShieldCheck, Unplug } from 'lucide-react';
import { getPersonalWaSetup, beginPersonalWaLink, pollPersonalWaLink, disconnectPersonalWa, recordPersonalWaOtpSent, resetPersonalWaLinkFn, restartPersonalWaPairingFn, diagnosePersonalWaFn } from '@/lib/personalWhatsAppSetup.functions';
import { classifyPersonalWaFailure, PERSONAL_WA_CONFIRM_TIMEOUT_MS, PERSONAL_WA_POLL_MAX_FAILURES, PERSONAL_WA_START_RETRY_DELAYS, PERSONAL_WA_STILL_PREPARING_TEXT, isPersonalWaRetryableLinkError, personalWaNextCode, personalWaPollDelay, personalWaResumeResult, type PersonalWaLinkResult } from '@/lib/personalWhatsAppLinkPolicy';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/hooks/useAuth';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { personalWaTrialCountdown, personalWaTrialSecondsLeft, PERSONAL_WA_TRIAL_MESSAGES, showPersonalWaSubscriptionOffer } from '@/lib/personalWhatsAppTrialPolicy';
import { openOfficialWhatsApp } from '@/lib/officialWa';
import { personalWaSetupRequest } from '../../../supabase/functions/_shared/personalWaOnboarding';
import { PersonalWhatsAppIdentityCard } from './PersonalWhatsAppIdentityCard';
import { WhatsAppLinkSlider } from './WhatsAppLinkSlider';
import { PersonalWaTrialNotice } from './PersonalWaTrialNotice';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BottomActionSheet } from '@/components/ui/bottom-action-sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { PersonalWhatsAppTermsNote } from '@/components/legal/PersonalWhatsAppLegal';
import type { GrowCustomerField } from '../../../supabase/functions/_shared/growPayment';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

const fieldLabels: Record<GrowCustomerField, string> = { full_name: 'שם מלא', phone: 'נייד לקבלת אישור התשלום', email: 'אימייל', national_id: 'תעודת זהות' };
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 10);

export const personalWaSetupKey = (workspace: string | null | undefined, accountId?: string) => ['personal-whatsapp-setup', workspace, accountId ?? 'primary'] as const;

export function usePersonalWhatsAppSetup(accountId?: string) {
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const read = useServerFn(getPersonalWaSetup);
  // The demo skips the connection step: the demo broker's WhatsApp is shown as already connected.
  const demo = usePublicWorkspace();
  return useQuery({ queryKey: [...personalWaSetupKey(workspace, accountId), user?.id, demo ? 'demo' : 'live'], enabled: !!demo || (!!workspace && !!user), staleTime: 15_000, refetchInterval: demo ? false : 30_000, queryFn: () => {
    if (demo) return Promise.resolve({ progress: null, provisioningReady: true, stage: 'connected', connectionPending: false, phone: demoPersonas.broker.phone, instanceId: 'demo', paid: true, trial: null } as unknown as Awaited<ReturnType<typeof read>>);
    if (!workspace) throw new Error('יש לבחור את החשבון שלך');
    return read({ data: { workspace, accountId } });
  } });
}

/** Opens the safe-use rules window from the send dock. */
export const PERSONAL_WA_RULES_EVENT = 'toraff:personal-wa-rules';

/** Every personal sending entry uses the same account-bound trial and subscription. */
export function PersonalWhatsAppSubscriptionCard({ onConnected, showIdentity = true, openRequest = 0, connectedSlot, hideCapabilities = false, hideDisconnect = false, disconnectHostId, accountId, directToConnected = false }: { directToConnected?: boolean; disconnectHostId?: string; hideCapabilities?: boolean; hideDisconnect?: boolean; onConnected?: () => void; showIdentity?: boolean; openRequest?: number; connectedSlot?: ReactNode; accountId?: string }) {
  const { text } = usePersonalLanguage();
  const setup = usePersonalWhatsAppSetup(accountId);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const [link, setLink] = useState<string | null>(null);
  const [startTrial, setStartTrial] = useState(false);
  const [subscribe, setSubscribe] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnectBusy, setDisconnectBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [trialExpanded, setTrialExpanded] = useState(false);
  const [trialHost, setTrialHost] = useState<HTMLElement | null>(null);
  const [disconnectHost, setDisconnectHost] = useState<HTMLElement | null>(null);
  // The host can mount later (for example inside the settings sheet), so it is looked up again until the card unmounts.
  useEffect(() => { if (!disconnectHostId) { setDisconnectHost(null); return; } const find = () => setDisconnectHost(current => { const next = document.getElementById(disconnectHostId); return next === current ? current : next; }); find(); const t = window.setInterval(find, 500); return () => window.clearInterval(t); }, [disconnectHostId]);
  useEffect(() => { setTrialHost(document.getElementById('personal-wa-trial-bar')); }, []);
  useEffect(() => { const open = () => setRulesOpen(true); window.addEventListener(PERSONAL_WA_RULES_EVENT, open); return () => window.removeEventListener(PERSONAL_WA_RULES_EVENT, open); }, []);
  // Linked in this session: keep the link step mounted so step 4 (finish) shows instead of jumping to the summary.
  const [linkedHere, setLinkedHere] = useState(false);
  const disconnect = useServerFn(disconnectPersonalWa);
  // A verified, linked number never falls back to step 1 on a background read: only three non-connected reads in a row or an explicit disconnect leave the connected view.
  const stickyRef = useRef<{ connected: boolean; misses: number; seen: number }>({ connected: false, misses: 0, seen: 0 });
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  if (!setup.isEnabled) return <p role="status" className="text-sm text-muted-foreground">החשבון עדיין נטען. אפשר לרענן את הדף בעוד רגע.</p>;
  if (setup.isPending && !setup.data) return <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (setup.isError && !setup.data) return <p role="alert" className="text-sm text-destructive">{setup.error instanceof Error ? setup.error.message : 'לא ניתן לבדוק את מצב החיבור כרגע.'}</p>;
  const { trial, paid } = setup.data;
  const sticky = stickyRef.current;
  if (sticky.seen !== setup.dataUpdatedAt) {
    sticky.seen = setup.dataUpdatedAt;
    if (setup.data.stage === 'connected') { sticky.connected = true; sticky.misses = 0; }
    else if (sticky.connected && (setup.data.stage === 'link' || setup.data.stage === 'trial_offer')) { sticky.misses += 1; if (sticky.misses >= 3) sticky.connected = false; }
    else sticky.connected = false;
  }
  const stage = sticky.connected ? 'connected' as const : setup.data.stage;
  const seconds = personalWaTrialSecondsLeft(trial, now);
  const countdown = personalWaTrialCountdown(seconds);
  const refresh = () => { void setup.refetch(); };
  const showLink = stage === 'link' || stage === 'trial_offer' || (stage === 'connected' && linkedHere);
  const payment = <PersonalWhatsAppPaymentStep accountId={accountId} pending={stage === 'payment_pending' || !!link} link={link} onLink={setLink} onRefresh={refresh} />;
  async function confirmDisconnect() {
    if (!workspace || disconnectBusy) return;
    setDisconnectBusy(true);
    try {
      if (accountId && paid) {
        const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'personal_wa_cancel', connection_id: accountId } });
        if (error || !data?.cancelled) throw new Error('ביטול החיוב המתחדש לא אושר. החשבון לא נותק');
      }
      await disconnect({ data: { workspace, accountId } });
      stickyRef.current = { connected: false, misses: 0, seen: 0 };
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace, accountId) }),
        queryClient.invalidateQueries({ queryKey: ['personal-wa-accounts'] }),
      ]);
      setDisconnectOpen(false);
      toast.success(accountId ? 'החשבון הנוסף נותק והחיוב המתחדש בוטל' : 'הוואטסאפ האישי נותק והמופע נמחק');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'הניתוק נכשל'); }
    finally { setDisconnectBusy(false); }
  }
  const disconnectButton = <Button type="button" variant="ghost" size="icon" aria-label="ניתוק הוואטסאפ האישי" title="ניתוק הוואטסאפ האישי" className="wa-bare-icon h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDisconnectOpen(true)}><Unplug className="h-5 w-5" /></Button>;
  // Connected with the identity shown: disconnect sits on the name line.
  const inlineDisconnect = stage === 'connected' && showIdentity && !showLink && !startTrial && !hideDisconnect && !disconnectHostId;
  return <div className="space-y-3">
    {showIdentity && !showLink && !startTrial && <PersonalWhatsAppIdentityCard phone={setup.data.phone ?? trial?.phone} action={inlineDisconnect ? disconnectButton : undefined} />}
    {trial?.activatedAt && trial.active && stage === 'connected' && (() => {
      const bar = <div dir="rtl" className="mb-2 w-full border-b border-border bg-muted/40" aria-label="הוואטסאפ האישי תקופת ניסיון">
        <Button type="button" variant="ghost" aria-expanded={trialExpanded} aria-label="הוואטסאפ האישי תקופת ניסיון" onClick={() => setTrialExpanded(value => !value)} className="flex h-8 w-full justify-center gap-3 rounded-none px-3 text-sm"><span className="shrink-0 font-semibold">הוואטסאפ האישי תקופת ניסיון</span><span className="font-bold tabular-nums">{countdown.days} ימים</span><span dir="ltr" className="font-bold tabular-nums">{countdown.clock}</span></Button>
        {trialExpanded && <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-2 px-4 pb-3 pt-2">
          {showPersonalWaSubscriptionOffer(paid, trial.active, true) && <Button variant="success" onClick={() => setSubscribe(true)}><LockKeyhole className="h-4 w-4" />{text({ male: 'שדרג למנוי', female: 'שדרגי למנוי', neutral: 'שדרג למנוי' })} · 59 ש״ח לחודש</Button>}
        </div>}
      </div>;
      return trialHost ? createPortal(bar, trialHost) : bar;
    })()}
    {showLink ? <PersonalWhatsAppLinkStep directToConnected={directToConnected} accountId={accountId} provisioningReady={setup.data.provisioningReady} paid={paid} initialPhone={setup.data.phone ?? trial?.phone ?? null} onConnected={() => { setLinkedHere(false); onConnected?.(); }} onLinked={() => setLinkedHere(true)} showIdentity={showIdentity} onRequirePayment={refresh} openRequest={openRequest} initiallyPending={setup.data.connectionPending} progress={setup.data.progress} /> : stage === 'connected' ? <div className="space-y-3">{!hideDisconnect && !inlineDisconnect && (disconnectHost ? createPortal(disconnectButton, disconnectHost) : disconnectHostId ? null : <div className="flex justify-start gap-1">{disconnectButton}</div>)}{connectedSlot}</div> : accountId || trial?.activatedAt ? payment : <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => { void openOfficialWhatsApp(personalWaSetupRequest(trial?.phone ?? '')); }}><WhatsAppIcon className="h-4 w-4" />המשך החיבור עם ריטה</Button>}
    <Dialog open={subscribe && !paid} onOpenChange={setSubscribe}><DialogContent dir="rtl" className="max-h-[85dvh] max-w-md overflow-y-auto text-right"><DialogHeader><DialogTitle>מנוי הוואטסאפ האישי</DialogTitle></DialogHeader>{payment}</DialogContent></Dialog>
    {trial && <Dialog open={quotaOpen} onOpenChange={setQuotaOpen}><DialogContent dir="rtl" className="max-w-md text-right"><DialogHeader><DialogTitle>מכסת הודעות הניסיון</DialogTitle></DialogHeader><div className="space-y-3 text-[17px] leading-relaxed"><p>בתקופת הניסיון החינמית אפשר לשלוח עד {PERSONAL_WA_TRIAL_MESSAGES} הודעות מהמספר האישי שלך. כל הודעה שנשלחת לאיש קשר, לקבוצה או לסטורי נספרת במכסה.</p><p>נוצלו <b className="tabular-nums">{Math.min(PERSONAL_WA_TRIAL_MESSAGES, trial.used)}</b> הודעות ונותרו <b className="tabular-nums">{Math.max(0, PERSONAL_WA_TRIAL_MESSAGES - trial.used)}</b>.</p><p className="text-muted-foreground">כשהמכסה או זמן הניסיון מסתיימים, אפשר להמשיך במנוי של 59 ש"ח לחודש.</p></div></DialogContent></Dialog>}
    <BottomActionSheet handleOnly open={rulesOpen} onOpenChange={setRulesOpen} hideTitle title="כללי שימוש בטוח">{setup.data.phone ? <SafeUsageRules workspace={workspace} phone={`0${setup.data.phone.slice(3)}`} /> : null}</BottomActionSheet>
    <AlertDialog open={disconnectOpen} onOpenChange={open => { if (!disconnectBusy) setDisconnectOpen(open); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>ניתוק הוואטסאפ האישי</AlertDialogTitle><AlertDialogDescription>{accountId ? 'החשבון הנוסף ינותק, משימות שטרם נשלחו ממנו יבוטלו והחיוב החודשי המתחדש יופסק. לא יהיה חיוב נוסף על החשבון הזה. החשבון הראשי ושאר החשבונות ימשיכו לפעול.' : 'הניתוק ימחק לצמיתות את כל ההיסטוריה, אנשי הקשר וההתקשרות עם הוואטסאפ האישי שלך, ומשימות שטרם נשלחו יבוטלו. לא תישלח שום הודעה. אם תחזרו בעתיד, יהיה צורך לחדש את ההתקשרות ולחבר את המספר מחדש. ניסיון שכבר נוצל לא יתחדש.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={disconnectBusy}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={disconnectBusy} onClick={event => { event.preventDefault(); void confirmDisconnect(); }}>{disconnectBusy ? 'מנתק…' : 'ניתוק ומחיקה'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function PersonalWhatsAppPaymentStep({ pending, link, onLink, onRefresh, accountId }: { pending: boolean; link: string | null; onLink: (url: string) => void; onRefresh: () => void; accountId?: string }) {
  const [values, setValues] = useState<Record<GrowCustomerField, string>>({ full_name: '', phone: '', email: '', national_id: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  // While a payment is open, look for its confirmation every few seconds.
  useEffect(() => { if (!pending) return; const t = window.setInterval(onRefresh, 6000); return () => window.clearInterval(t); }, [pending, onRefresh]);
  // Returning from the payment page moves on to the new account's connection steps right away.
  useEffect(() => { if (!pending) return; const back = () => { if (document.visibilityState === 'visible') onRefresh(); }; window.addEventListener('focus', back); document.addEventListener('visibilitychange', back); return () => { window.removeEventListener('focus', back); document.removeEventListener('visibilitychange', back); }; }, [pending, onRefresh]);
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
      const { data, error } = await supabase.functions.invoke('grow-payments', { body: { action: 'personal_wa_create', terms_accepted: true, connection_id: accountId, ...Object.fromEntries(fields.map(f => [f, values[f]])) } });
      if (error || !data?.payment_url) throw new Error();
      onLink(data.payment_url);
      window.open(data.payment_url, '_blank', 'noopener');
    } catch { toast.error('לא הצלחנו לפתוח את דף התשלום. אפשר לנסות שוב.'); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-medium text-muted-foreground">שלב 1 מתוך 2 · תשלום</p>
      <div className="flex items-baseline justify-between gap-2 rounded-lg border p-3">
        <span className="text-sm">{accountId ? 'חשבון הוואטסאפ האישי נוסף ללא תקופת ניסיון' : 'שליחת הודעות מהמספר האישי שלך'}</span>
        {!accountId && <span className="whitespace-nowrap text-lg font-semibold">59 ₪ לחודש</span>}
      </div>
      {pending ? (
        <div role="status" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p className="flex items-center gap-2"><Hourglass className="h-4 w-4 animate-[pulse_3s_ease-in-out_infinite]" aria-hidden="true" />ממתינים לאישור התשלום. חיבור המספר ייפתח מיד לאחר האישור.</p>
          {link && <Button asChild variant="outline" className="min-h-11 w-full"><a href={link} target="_blank" rel="noopener"><LockKeyhole className="h-4 w-4" />{accountId ? 'לתשלום של 59 ש"ח לחודש' : 'מעבר לתשלום מאובטח'}</a></Button>}
        </div>
      ) : offer.isPending ? <div className="flex justify-center py-2"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : !available ? (
        <p className="text-sm text-muted-foreground">התשלום יהיה זמין כאן בקרוב.</p>
      ) : (
        <>
          {fields.map(f => <div key={f} className="space-y-1.5"><Label htmlFor={`pwa-${f}`}>{fieldLabels[f]}</Label><Input id={`pwa-${f}`} dir={f === 'full_name' ? 'rtl' : 'ltr'} type={f === 'email' ? 'email' : 'text'} inputMode={f === 'phone' ? 'tel' : f === 'national_id' ? 'numeric' : undefined} value={values[f]} onChange={e => setValues(v => ({ ...v, [f]: f === 'phone' ? digits(e.target.value) : e.target.value }))} /></div>)}
          <Label className="flex items-start gap-2 text-sm"><Checkbox checked={consent} onCheckedChange={v => setConsent(v === true)} /><span>{accountId ? 'אני מאשר חיוב חודשי מתחדש בכרטיס האשראי, עד לביטול.' : 'אני מאשר/ת חיוב חודשי מתחדש של 59 ₪ בכרטיס האשראי, עד לביטול.'} בהתאם ל<a href="/terms#personal-whatsapp" target="_blank" rel="noopener" className="text-primary underline underline-offset-2" onClick={e => e.stopPropagation()}>תנאי המנוי</a>.</span></Label>
          <Button variant="destructive" className="min-h-11 w-full" disabled={busy || !consent || !valid} onClick={pay}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}{accountId ? 'לתשלום של 59 ש"ח לחודש' : 'תשלום מאובטח'}</Button>
        </>
      )}
    </div>
  );
}

type PersonalWaProgress = { phone: string; otpSentAt: string | null; otpChannel: string | null; verified: boolean; pairingCode: string | null; codeIssuedAt: string | null; phaseStartedAt: string | null } | null;

const CODE_TTL_S = 150;
/** Plain Hebrew for any failure: timeouts and English provider errors never reach the screen. */
function friendlyError(e: unknown, fallback: string) {
  const m = e instanceof Error ? e.message : '';
  // A Hebrew server reason (including the real Green API cause) is shown as is; raw English stays hidden.
  if (m && /[\u0590-\u05FF]/.test(m)) return m;
  if (!m || /timeout|timed out|abort|fetch|network|failed to|[a-z]{4,}/i.test(m)) return fallback;
  return m;
}
/** The instance is still preparing after the quiet retries: shown as a calm note with a green retry, never as a failure. */
class PreparingError extends Error { constructor() { super(PERSONAL_WA_STILL_PREPARING_TEXT); } }
function withTimeout<T>(p: Promise<T>, ms = 30000): Promise<T> {
  return new Promise((resolve, reject) => { const t = window.setTimeout(() => reject(new Error('timeout')), ms); p.then(v => { window.clearTimeout(t); resolve(v); }, e => { window.clearTimeout(t); reject(e); }); });
}

function OtpBoxes({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled: boolean }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const set = (i: number, d: string) => { const arr = value.padEnd(OTP_LENGTH, ' ').split(''); arr[i] = d || ' '; onChange(arr.join('').replace(/\s+$/, '').replace(/ /g, '')); };
  return <div dir="ltr" className="flex justify-center gap-2" role="group" aria-label="קוד אימות בן 6 ספרות">
    {OTP_SLOTS.map(i => <input key={i} ref={el => { refs.current[i] = el; }} aria-label={`ספרה ${i + 1}`} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1} disabled={disabled} value={value[i] ?? ''}
      className="h-14 w-10 rounded-lg border-2 border-input bg-background text-center text-2xl font-bold sm:w-12 focus:border-social-whatsapp focus:outline-hidden"
      onFocus={e => e.target.select()}
      onPaste={e => { const d = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH); if (d) { e.preventDefault(); onChange(d); refs.current[Math.min(d.length, OTP_LENGTH - 1)]?.focus(); } }}
      onChange={e => { const d = e.target.value.replace(/\D/g, '').slice(-1); if (!d) return; if (value.length < i) { onChange((value + d).slice(0, OTP_LENGTH)); refs.current[Math.min(value.length + 1, OTP_LENGTH - 1)]?.focus(); return; } set(i, d); if (i < OTP_LENGTH - 1) refs.current[i + 1]?.focus(); }}
      onKeyDown={e => { if (e.key === 'Backspace') { e.preventDefault(); if (value[i]) set(i, ''); else if (i > 0) { set(i - 1, ''); refs.current[i - 1]?.focus(); } } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus(); else if (e.key === 'ArrowRight' && i < OTP_LENGTH - 1) refs.current[i + 1]?.focus(); }} />)}
  </div>;
}

/** Super Admin only: live provider answer for this account's instance, refreshed on demand. */
function PersonalWaDiagnostics({ workspace }: { workspace: string }) {
  const diagnose = useServerFn(diagnosePersonalWaFn);
  const [data, setData] = useState<Awaited<ReturnType<typeof diagnose>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const runCheck = async () => {
    setBusy(true); setErr(null);
    try { const r = await diagnose({ data: { workspace } }); setData(r); console.info('[personal-wa] diagnostic', r); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setErr(m); console.error('[personal-wa] diagnostic failed', m); }
    finally { setBusy(false); }
  };
  return <details className="rounded-xl border-2 border-destructive p-3 text-start text-sm">
    <summary className="cursor-pointer font-semibold">אבחון מופע (סופר אדמין)</summary>
    <div className="mt-2 space-y-1">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void runCheck()}>{busy ? 'בודקים…' : 'בדיקת סטטוס חיה'}</Button>
      {err && <p className="text-destructive">{err}</p>}
      {data && <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt>מסקנה</dt><dd className="font-semibold">{data.verdict}</dd>
        <dt>מזהה מופע</dt><dd dir="ltr">{data.instanceId ?? 'אין'}</dd>
        <dt>סטטוס שמור</dt><dd dir="ltr">{data.savedStatus ?? 'אין'}</dd>
        <dt>גיל הקוד</dt><dd>{data.codeAgeSec === null ? 'אין קוד' : `${data.codeAgeSec} שניות`}</dd>
        <dt>תשובת הספק</dt><dd dir="ltr" className="break-all font-mono text-xs">{data.provider}</dd>
      </dl>}
    </div>
  </details>;
}

function PersonalWhatsAppLinkStep({ directToConnected, provisioningReady, paid, initialPhone, onConnected, onLinked, showIdentity, onRequirePayment, openRequest, initiallyPending, progress, accountId }: { directToConnected: boolean; provisioningReady: boolean; paid: boolean; initialPhone: string | null; onConnected: (() => void) | undefined; onLinked: () => void; showIdentity: boolean; onRequirePayment: () => void; openRequest: number; initiallyPending: boolean; progress: PersonalWaProgress; accountId?: string }) {
  const { user } = useAuth();
  const workspace = user?.id ?? null;
  const queryClient = useQueryClient();
  const begin = useServerFn(beginPersonalWaLink);
  const poll = useServerFn(pollPersonalWaLink);
  const recordOtp = useServerFn(recordPersonalWaOtpSent);
  const resetLink = useServerFn(resetPersonalWaLinkFn);
  const restartPairing = useServerFn(restartPersonalWaPairingFn);
  const superAdmin = useSuperAdminGate().enabled;
  const [linkState, setLinkState] = useState<string | null>(null);
  const [confirmStartedAt, setConfirmStartedAt] = useState<number | null>(null);
  const startRef = useRef<() => void>(() => {});
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const resetRef = useRef<() => void>(() => {});
  const ts = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);
  const [phone, setPhone] = useState(() => { const d = digits(progress?.phone ?? initialPhone ?? ''); return d.startsWith('972') ? `0${d.slice(3)}` : d; });
  const [busy, setBusy] = useState(false);
  const [otpSent, setOtpSent] = useState(!!progress?.otpSentAt);
  const [otp, setOtp] = useState('');
  const [verified, setVerified] = useState(!!progress?.verified);
  const [formOpen, setFormOpen] = useState(true);
  const [result, setResult] = useState<PersonalWaLinkResult | null>(personalWaResumeResult(progress));
  const validPhone = /^05\d{8}$/.test(phone) || /^9725\d{8}$/.test(phone);
  // A number we already know (saved progress, the account, the profile or the login) is shown as text; tapping it opens the field.
  const [phoneKnown, setPhoneKnown] = useState(validPhone);
  const [editingPhone, setEditingPhone] = useState(false);
  const knownProfilePhone = useQuery({ queryKey: ['personal-wa-known-phone', user?.id], enabled: !!user && !accountId && !phoneKnown && !phone, staleTime: 300000, queryFn: async () => {
    const { data } = await supabase.from('profiles').select('phone').eq('id', user?.id ?? '').maybeSingle();
    return data?.phone ?? user?.phone ?? null;
  } });
  useEffect(() => {
    if (phone || phoneKnown || editingPhone) return;
    const d = digits(knownProfilePhone.data ?? '');
    const local = d.startsWith('972') ? `0${d.slice(3)}` : d;
    if (/^05\d{8}$/.test(local)) { setPhone(local); setPhoneKnown(true); }
  }, [knownProfilePhone.data, phone, phoneKnown, editingPhone]);
  const [failCount, setFailCount] = useState(0);
  const [autoStarted, setAutoStarted] = useState(false);
  const [error, setError] = useState<{ text: string; retry: () => void; temporary?: boolean } | null>(null);
  const [otpChannel, setOtpChannel] = useState(progress?.otpChannel === 'sms' ? 'SMS' : 'וואטסאפ');
  const [sentAt, setSentAt] = useState<number | null>(Number.isFinite(ts(progress?.otpSentAt)) ? ts(progress?.otpSentAt) : null);
  const [waitStart, setWaitStart] = useState<number | null>(null);
  const initialPhase = progress?.pairingCode ? ts(progress.codeIssuedAt) : ts(progress?.phaseStartedAt);
  const [phaseStart, setPhaseStart] = useState<number>(Number.isFinite(initialPhase) ? initialPhase : Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const secs = (from: number | null) => from ? Math.max(0, Math.floor((now - from) / 1000)) : 0;
  // Opens the form only when a new open request arrives, so a full reset lands on the green connect button.
  const lastOpen = useRef(0);
  useEffect(() => { if (openRequest > lastOpen.current) { lastOpen.current = openRequest; if (!verified && !initiallyPending) setFormOpen(true); } }, [openRequest, verified, initiallyPending]);

  async function run(label: string, fallback: string, task: () => Promise<void>, retry: () => void) {
    setBusy(true); setError(null); setWaitStart(Date.now());
    try { await task(); if (label === 'reset' || label === 'verify' || label === 'start') setFailCount(0); }
    catch (e) {
      console.error('[personal-wa] step failed', label, e instanceof Error ? e.message : e);
      if (e instanceof PreparingError) { setError({ text: PERSONAL_WA_STILL_PREPARING_TEXT, retry: () => startRef.current(), temporary: true }); return; }
      setFailCount(n => n + 1); setError({ text: friendlyError(e, fallback), retry });
    }
    finally { setBusy(false); setWaitStart(null); }
    void label;
  }

  async function sendOtpTask() {
    const { data, error: err } = await withTimeout(supabase.functions.invoke('whatsapp-auth', { body: { action: 'send_sms', purpose: 'personal_wa', phone } }));
    let reason = typeof data?.error === 'string' ? data.error : '';
    if (err && !reason) { const ctx = (err as { context?: Response }).context; const body = ctx ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null; reason = body?.error ?? ''; }
    if (err || data?.success !== true) throw new Error(reason || 'שליחת הקוד נכשלה, הקוד לא נשלח');
    if (data?.test) throw new Error('זהו מספר בדיקה, ולכן לא נשלח אליו קוד אמיתי');
    const channel = data?.channel === 'whatsapp' ? 'whatsapp' as const : 'sms' as const;
    setOtpChannel(channel === 'whatsapp' ? 'וואטסאפ' : 'SMS');
    setOtpSent(true); setOtp(''); triedOtp.current = ''; setSentAt(Date.now());
    if (workspace) await withTimeout(recordOtp({ data: { workspace, phone, channel, accountId } }), 15000).catch(() => null);
  }
  const sendOtp = () => run('send', 'שליחת הקוד נכשלה', sendOtpTask, () => void sendOtp());

  const verifyOtp = () => run('verify', 'האימות נכשל', async () => {
    const { data, error: err } = await withTimeout(supabase.functions.invoke('whatsapp-auth', { body: { action: 'personal_wa_verify', phone, code: otp } }));
    let reason = typeof data?.error === 'string' ? data.error : '';
    if (err && !reason) { const ctx = (err as { context?: Response }).context; const body = ctx ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null; reason = body?.error ?? ''; }
    if (err || !data?.verified) throw new Error(reason || 'הקוד שגוי');
    setVerified(true);
    // Moving from step 2 to step 3 requests the linking code right away; the manual button appears only after a delay or failure.
    if (provisioningReady) { setAutoStarted(true); window.setTimeout(() => startRef.current(), 0); }
  }, () => void verifyOtp());

  const triedOtp = useRef('');
  useEffect(() => {
    if (!otpSent || verified || busy || otp.length !== OTP_LENGTH || triedOtp.current === otp) return;
    triedOtp.current = otp; void verifyOtp();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp, otpSent, verified, busy]);

  function changeNumber() {
    triedOtp.current = '';
    setOtpSent(false); setOtp(''); setResult(null); setVerified(false); setError(null); setSentAt(null); setEditingPhone(true);
    if (workspace) void recordOtp({ data: { workspace, phone: null, accountId } }).catch(() => null);
  }

  const linkedCallback = useRef(onLinked);
  useEffect(() => { linkedCallback.current = onLinked; }, [onLinked]);
  const connectedCallback = useRef(onConnected);
  useEffect(() => { connectedCallback.current = onConnected; }, [onConnected]);
  const resultKind = result?.kind;
  const firstPhase = useRef(true);
  useEffect(() => { if (firstPhase.current) { firstPhase.current = false; return; } setPhaseStart(Date.now()); }, [resultKind, result?.value]);
  // An expired code keeps the quiet check alive: the phone may finish linking after the code left the screen.
  const waiting = resultKind === 'code' || resultKind === 'linked' || resultKind === 'provisioning' || resultKind === 'expired';
  const [pollRound, setPollRound] = useState(0);
  const [checking, setChecking] = useState(false);
  const [checkingSlow, setCheckingSlow] = useState(false);
  const [checkStartedAt, setCheckStartedAt] = useState<number | null>(null);

  // Poll every 5 seconds. Temporary slowness and 502 responses keep the exact step and code mounted.
  useEffect(() => {
    if (!waiting || !workspace) return;
    let stopped = false; let polling = false; let failures = 0;
    const pollTimer = window.setInterval(async () => {
      if (stopped || polling) return;
      polling = true;
      try {
        setChecking(true);
        setCheckingSlow(failures > 0);
        setCheckStartedAt(Date.now());
        const r = await withTimeout(poll({ data: { workspace, phone, accountId } }), 45000);
        failures = 0; setChecking(false); setCheckingSlow(false); setCheckStartedAt(null);
        if (r.connected && !stopped) {
          window.clearInterval(pollTimer);
          toast.success('הוואטסאפ האישי חובר');
          // Step 4 opens right away; the page summary refreshes behind it without unmounting this step.
          // On the campaign screen a finished link goes straight to the connected view and its first step, with no extra click.
          if (directToConnected) setResult({ kind: 'linked', value: '' });
          else { linkedCallback.current(); setResult({ kind: 'linked', value: 'done' }); }
          window.dispatchEvent(new CustomEvent('realtyz:wa-mode-changed', { detail: 'qr_session' }));
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace, accountId) }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-groups', workspace] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-contacts', workspace] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-accounts'] }),
            queryClient.invalidateQueries({ queryKey: ['personal-wa-identity', workspace] }),
          ]);
          if (directToConnected) connectedCallback.current?.();
        } else if (!stopped && 'kind' in r && r.kind === 'provisioning') {
          setResult(cur => cur?.kind === 'provisioning' || cur?.kind === 'code' || cur?.kind === 'expired' ? cur : { kind: 'provisioning', value: '' });
        } else if (!stopped && 'kind' in r && r.kind === 'code') {
          setResult(cur => personalWaNextCode(cur, r.value));
        }
        if (!stopped && 'state' in r) setLinkState(r.state ?? null);
      } catch (e) {
        failures += 1;
        console.error('[personal-wa] link check failed', e instanceof Error ? e.message : e);
        // Slowness and a rejected (400) state check right after the instance is created mean it is still preparing: retry quietly.
        const temporary = isPersonalWaRetryableLinkError(e);
        if (!stopped && temporary) {
          setChecking(true);
          setCheckingSlow(true);
          // Only exhausted retries pause polling. Neither a code nor completed steps are cleared.
          if (failures >= PERSONAL_WA_POLL_MAX_FAILURES) {
            window.clearInterval(pollTimer); setChecking(false); setCheckingSlow(false); setCheckStartedAt(null);
            const cause = classifyPersonalWaFailure(e instanceof Error ? e.message : String(e));
            console.error('[personal-wa] diagnostic', { reason: cause.reason, failures, message: e instanceof Error ? e.message : e });
            setError({
              text: cause.reason === 'network' ? cause.text : PERSONAL_WA_STILL_PREPARING_TEXT,
              temporary: true,
              retry: () => { setError(null); setPollRound(n => n + 1); },
            });
          }
        }
        // While a linking code is on screen, background check failures never replace it; the code stays until it expires.
        else if (!stopped && resultKind !== 'code' && resultKind !== 'expired') {
          window.clearInterval(pollTimer);
          setChecking(false); setCheckingSlow(false); setCheckStartedAt(null);
          setResult({ kind: 'unavailable', value: '' });
          setFailCount(n => n + 1);
          const cause = classifyPersonalWaFailure(e instanceof Error ? e.message : String(e));
          console.error('[personal-wa] diagnostic', { reason: cause.reason, message: e instanceof Error ? e.message : e });
          setError({ text: cause.text, retry: () => void newCode() });
        }
      } finally { polling = false; }
    }, personalWaPollDelay(resultKind ?? 'provisioning'));
    return () => { stopped = true; window.clearInterval(pollTimer); };
  }, [waiting, resultKind, workspace, phone, poll, queryClient, pollRound, directToConnected]);

  // The linking code expires 150 seconds after it was issued, counted from the saved issue time.
  useEffect(() => {
    if (resultKind !== 'code') return;
    const left = CODE_TTL_S * 1000 - (Date.now() - phaseStart);
    const t = window.setTimeout(() => setResult(cur => cur?.kind === 'code' ? { kind: 'expired', value: '' } : cur), Math.max(0, left));
    return () => window.clearTimeout(t);
  }, [resultKind, phaseStart]);

  // After the user says they confirmed the device: a bounded live wait, then the exact cause instead of a generic failure.
  useEffect(() => {
    if (!confirmStartedAt || resultKind === 'linked') return;
    const left = PERSONAL_WA_CONFIRM_TIMEOUT_MS - (Date.now() - confirmStartedAt);
    const t = window.setTimeout(() => {
      const cause = classifyPersonalWaFailure(result?.kind === 'expired' ? 'expired' : '', linkState);
      console.error('[personal-wa] diagnostic: confirmation timeout', { reason: cause.reason, state: linkState, waitedMs: PERSONAL_WA_CONFIRM_TIMEOUT_MS });
      setConfirmStartedAt(null);
      setError({ text: cause.text, retry: () => void newCode() });
    }, Math.max(0, left));
    return () => window.clearTimeout(t);
  }, [confirmStartedAt, resultKind, linkState, result?.kind]);
  useEffect(() => { if (resultKind === 'linked') setConfirmStartedAt(null); }, [resultKind]);

  const newCode = () => run('restart', 'הפקת קוד חדש נכשלה', async () => {
    if (!workspace) return;
    console.info('[personal-wa] clean pairing restart requested');
    await withTimeout(restartPairing({ data: { workspace, phone, accountId } }), 20000);
    setConfirmStartedAt(null); setLinkState(null); setResult(null); setError(null); setFailCount(0);
    window.setTimeout(() => startRef.current(), 0);
  }, () => void newCode());

  // A new instance answers 400 or a temporary error for a while: retry quietly with backoff, showing only the waiting line.
  async function beginWithRetry() {
    if (!workspace) throw new Error(PERSONAL_WA_STILL_PREPARING_TEXT);
    for (let attempt = 0; ; attempt += 1) {
      try {
        const next = await withTimeout(begin({ data: { workspace, phone, accountId } }), 45000);
        if (next.kind !== 'unavailable') return next;
        if (attempt >= PERSONAL_WA_START_RETRY_DELAYS.length) return next;
      } catch (e) {
        if (!isPersonalWaRetryableLinkError(e)) throw e;
        console.info('[personal-wa] start retry', attempt + 1, e instanceof Error ? e.message : e);
        if (attempt >= PERSONAL_WA_START_RETRY_DELAYS.length) throw new Error(PERSONAL_WA_STILL_PREPARING_TEXT);
      }
      if (!mountedRef.current) throw new Error(PERSONAL_WA_STILL_PREPARING_TEXT);
      await new Promise(resolve => window.setTimeout(resolve, PERSONAL_WA_START_RETRY_DELAYS[attempt]));
    }
  }

  const start = () => run('start', 'לא ניתן להתחיל את החיבור כרגע', async () => {
    if (!workspace) return;
    let next: Awaited<ReturnType<typeof begin>>;
    try { next = await beginWithRetry(); }
    catch (e) {
      // Exhausted quiet retries: a short calm note with a green retry of this same step, never a raw provider error.
      if (isPersonalWaRetryableLinkError(e) || (e instanceof Error && e.message === PERSONAL_WA_STILL_PREPARING_TEXT)) { setResult({ kind: 'unavailable', value: '' }); throw new PreparingError(); }
      throw e;
    }
    if (next.kind === 'payment_required') { setResult({ kind: 'unavailable', value: '' }); onRequirePayment(); return; }
    if (next.kind === 'verify') {
      // Expired verification: send a fresh 4-digit code and open the code boxes, without an error on step 3.
      setVerified(false); setResult(null); setOtp(''); setOtpSent(false); setFailCount(0);
      await sendOtpTask();
      toast.info('אימות המספר פג תוקף. שלחנו קוד חדש');
      return;
    }
    if (next.kind === 'unavailable') { setResult({ kind: 'unavailable', value: '' }); throw new PreparingError(); }
    setResult(next);
    await queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace, accountId) });
  }, () => void resetFlow());
  startRef.current = () => void start();

  const resetFlow = () => run('reset', 'איפוס התהליך נכשל', async () => {
    if (!workspace) return;
    await withTimeout(resetLink({ data: { workspace, accountId } }), 20000);
    // Full start over: nothing from the stuck attempt stays on screen; step 1 (phone entry) opens right away.
    triedOtp.current = '';
    setOtpSent(false); setOtp(''); setResult(null); setVerified(false); setSentAt(null); setFormOpen(true); setError(null); setFailCount(0);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: personalWaSetupKey(workspace, accountId) }),
      queryClient.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] }),
    ]);
    toast.success('החיבור אופס. אפשר להתחיל מחדש');
  }, () => void resetFlow());
  resetRef.current = () => void resetFlow();

  const done = result?.kind === 'linked' && result.value === 'done';
  const step = done ? 4 : result && result.kind !== 'verify' && result.kind !== 'unavailable' && result.kind !== 'duplicate' ? 3 : verified ? 3 : otpSent ? 2 : 1;
  const steps = ['טלפון', 'אימות', 'קישור', 'סיום'];
  // Primary actions use the shared green (variant success, white text); a disabled one turns pale with muted text.
  const greenBtn = 'mx-auto flex min-h-12 w-full max-w-sm gap-2 text-base';
  // The page never scrolls on its own between steps: the channel tabs and the four circles stay in place under the hero.

  return (
    <div className="space-y-4 text-base">
      {showIdentity && <PersonalWhatsAppIdentityCard phone={/^05\d{8}$/.test(phone) ? phone : null} />}
      {!verified && !formOpen && !result ? (
        <Button variant="success" data-mode="solid" className={greenBtn} onClick={() => setFormOpen(true)}><WhatsAppIcon className="h-5 w-5" />התחבר לוואטסאפ</Button>
      ) : <>
        <ol className="-mx-1 grid grid-cols-4 gap-1 bg-background px-1 pb-2 pt-1 text-center text-sm" aria-label="שלבי החיבור">
          {steps.map((label, i) => { const complete = step > i + 1 || (done && i === 3); return <li key={label} aria-current={step === i + 1 ? 'step' : undefined} className="flex flex-col items-center gap-1">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-base font-bold ${complete ? 'bg-social-whatsapp text-social-foreground' : step === i + 1 ? 'border-2 border-social-whatsapp bg-background text-foreground' : 'border border-border bg-background text-muted-foreground'}`}>{complete ? '✓' : i + 1}</span>
            <span className={step === i + 1 ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
          </li>; })}
        </ol>
        {/* The hero back arrow follows these steps: from code or linking back to the phone, from the phone back to the start. */}
        {!done && !busy && (step >= 2 || formOpen) && <button type="button" data-step-back tabIndex={-1} aria-hidden="true" className="sr-only" onClick={() => { if (step >= 2) changeNumber(); else setFormOpen(false); }}>לשלב הקודם</button>}
        {waitStart && <p role="status" className="flex items-center justify-center gap-2 text-base text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />רגע, עובדים על זה… {secs(waitStart)} שניות</p>}
        {/* One relevant action per state: while an error shows, its retry replaces the step's own button. */}
        {error && !busy && <div role="alert" className={`space-y-3 rounded-xl border p-3 text-center ${error.temporary ? 'border-border bg-muted/50' : 'border-destructive/30 bg-destructive/5'}`}>
          <p className={`text-base ${error.temporary ? 'text-foreground' : 'text-destructive'}`}>{error.text}</p>
          {/* Temporary provider delays recheck in place; only genuine linking failures offer a full reset. */}
          <Button type="button" variant="success" data-mode="solid" className={greenBtn} onClick={!error.temporary && failCount >= 2 && (verified || otpSent) ? () => void resetFlow() : error.retry}><RefreshCw className="h-5 w-5" />נסו שוב</Button>
        </div>}
        {result?.kind === 'duplicate' ? (
          <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center">
            <p className="font-semibold text-foreground">המספר הזה כבר מחובר במקום אחר</p>
            <p className="text-muted-foreground">כדי לחבר אותו כאן, נתקו אותו קודם בחשבון שבו הוא מחובר.</p>
            <Button type="button" variant="outline" className="mx-auto flex" onClick={changeNumber}>חיבור מספר אחר</Button>
          </div>
        ) : done ? (
          <><p role="status" className="flex items-center justify-center gap-2 rounded-xl bg-social-whatsapp/10 p-4 text-lg font-semibold text-foreground"><CheckCircle2 className="h-6 w-6 text-social-whatsapp" />מעולה! הוואטסאפ האישי מחובר</p>{!paid && <TrialValueCard />}<SafeUsageRules workspace={workspace} phone={phone} /><Button type="button" variant="success" data-mode="solid" className={greenBtn} onClick={() => onConnected?.()}>המשך לשליחת קמפיין</Button></>
        ) : verified && (!result || result.kind === 'unavailable') && !(error && provisioningReady) ? (
          <div className="space-y-3 rounded-xl border border-social-whatsapp/25 bg-social-whatsapp/5 p-4">
            {provisioningReady ? <>
              {autoStarted && !error && failCount === 0 ? <p role="status" className="flex items-center justify-center gap-2 text-center font-semibold text-foreground"><Loader2 className="h-5 w-5 animate-spin" />ממתינים לקוד הקישור… {secs(waitStart ?? phaseStart)} שניות</p> : <p role="status" className="text-center font-semibold text-foreground">המספר אומת. לחצו לקבלת קוד קישור</p>}
              {!error && !busy && !(autoStarted && failCount === 0 && secs(waitStart ?? phaseStart) < 45) && <Button type="button" variant="success" data-mode="solid" className={greenBtn} disabled={busy || !validPhone} onClick={() => void start()}><KeyRound className="h-5 w-5" />קבלת קוד קישור</Button>}
              <PersonalWhatsAppTermsNote className="mx-auto max-w-sm text-center" />
            </> : <>
              <p role="status" className="font-semibold text-foreground">הבקשה התקבלה</p>
              <p className="text-muted-foreground">החיבור ייפתח בקרוב. לא נשלחה הודעה.</p>
              <Button type="button" variant="success" data-mode="solid" className={greenBtn} onClick={() => { void openOfficialWhatsApp(personalWaSetupRequest(phone)); }}><WhatsAppIcon className="h-5 w-5" />פתיחת שיחה עם ריטה</Button>
            </>}
          </div>
        ) : result?.kind === 'expired' ? (
          <div className="space-y-3 text-center"><p role="status" className="rounded-lg bg-muted p-3">תוקף הקוד פג.</p>{!error && <Button variant="success" data-mode="solid" className={greenBtn} disabled={busy} onClick={() => void newCode()}><RefreshCw className="h-5 w-5" />נסה שוב / הפק קוד חדש</Button>}</div>
        ) : !result || result.kind === 'verify' ? (
          !otpSent ? <div className="space-y-3">
            {phoneKnown && !editingPhone && validPhone ? <p className="text-center text-base">נשלח לך קוד אימות למספר הוואטסאפ <button type="button" dir="ltr" title="שינוי המספר" aria-label="שינוי המספר" className="rounded-md bg-social-whatsapp/10 px-2 py-0.5 font-bold text-foreground underline decoration-social-whatsapp underline-offset-4" onClick={() => setEditingPhone(true)}>{formatPhoneDisplay(phone)}</button></p> : <>
              <Label htmlFor="pwa-phone" className="block text-center text-base">מספר הוואטסאפ האישי שלך</Label>
              <Input id="pwa-phone" dir="ltr" inputMode="tel" autoFocus={editingPhone} className="h-12 text-lg" value={formatPhoneAsTyped(phone)} onChange={e => { const d = digits(e.target.value); setPhone(d.startsWith('9725') ? `0${d.slice(3)}` : d); }} />
            </>}
            {!error && <Button variant="success" data-mode="solid" className={greenBtn} disabled={busy || !validPhone} onClick={() => void sendOtp()}><WhatsAppIcon className="h-5 w-5" />שליחת קוד אימות</Button>}
          </div> : <div className="space-y-4">
            <p className="text-center text-base">שלחנו לך קוד ב{otpChannel} למספר <button type="button" dir="ltr" title="עריכת המספר" className="font-semibold text-primary underline" onClick={changeNumber}>{phone}</button>. אנא הזן אותו כאן: </p>
            <OtpBoxes value={otp} onChange={setOtp} disabled={busy} />
            <p className="text-center text-sm text-muted-foreground">{secs(sentAt) < 60 ? `לא הגיע? שליחה חוזרת בעוד ${60 - secs(sentAt)} שניות` : <button type="button" className="underline" disabled={busy} onClick={() => void sendOtp()}>לא הגיע? שלחו קוד חדש</button>}</p>
          </div>
        ) : (
          <div className="space-y-3 text-center">
            {result.kind === 'code' && <>
              <div className="flex items-center justify-between gap-2"><p className="font-semibold">קוד הקישור שלך:</p><p className="shrink-0 text-sm text-muted-foreground tabular-nums">בתוקף עוד {Math.max(0, CODE_TTL_S - secs(phaseStart))} שניות</p></div>
              <p dir="ltr" className="w-full rounded-lg border border-social-whatsapp/30 bg-social-whatsapp/5 p-3 text-4xl font-bold tracking-widest select-all">{result.value || '...'}</p>
              {result.value && <p className="text-base font-semibold">הקלידו את הקוד ידנית בוואטסאפ, אי אפשר להדביק אותו שם</p>}
              {!result.value && <p role="status" className="text-sm text-muted-foreground">הקוד עדיין לא התקבל מהמופע. ממתינים, זה מתעדכן לבד</p>}
              <WhatsAppLinkSlider />
              {/* No manual confirmation: the background check detects the linked device on its own. */}
              {confirmStartedAt && !error && <div role="status" className="space-y-1 rounded-lg border border-social-whatsapp/30 bg-social-whatsapp/5 p-3">
                <p className="flex items-center justify-center gap-2 font-semibold"><Loader2 className="h-5 w-5 animate-spin" />ממתין לאישור חיבור...</p>
                <p className="text-sm text-muted-foreground"><span dir="ltr" className="tabular-nums">{secs(confirmStartedAt)}</span> מתוך {PERSONAL_WA_CONFIRM_TIMEOUT_MS / 1000} שניות · מצב נוכחי: {linkState === 'notAuthorized' ? 'המכשיר טרם אושר' : linkState === 'starting' ? 'המופע עולה' : linkState === 'authorized' ? 'אושר, מאמתים מספר' : linkState ? linkState : 'בודקים'}</p>
              </div>}
            </>}
            {result.kind === 'provisioning' && !waitStart && secs(phaseStart) > 60 && !error && <div role="status" className="space-y-2 rounded-lg bg-muted p-3 text-sm"><p>הקישור טרם הושלם במכשיר והשרת עדיין לא החזיר קוד. ההתקדמות נשמרה.</p><Button type="button" size="sm" variant="success" onClick={() => { setPhaseStart(Date.now()); setPollRound(n => n + 1); }}>בדיקה חוזרת</Button></div>}
            {result.kind === 'provisioning' && !waitStart && secs(phaseStart) <= 60 && <p role="status" className="flex items-center justify-center gap-2 rounded-lg bg-muted p-3"><Loader2 className="h-5 w-5 animate-spin" />{result.value === 'awaiting_code' ? 'ממתינים לקוד הקישור…' : 'מכינים את החיבור…'} {secs(phaseStart)} שניות</p>}
            {checking && !error && result?.kind !== 'provisioning' && <div role="status" className="flex items-start justify-center gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              <p>{checkingSlow ? 'השרת מגיב כרגע באיטיות. ממשיכים לבדוק, ההתקדמות נשמרה.' : 'בודקים את מצב הקישור...'} <span dir="ltr" className="tabular-nums">{secs(checkStartedAt)} שניות</span></p>
            </div>}
            {result.kind === 'linked' && <p role="status" className="flex items-center justify-center gap-2 text-success"><Loader2 className="h-5 w-5 animate-spin" />המכשיר קושר, מאשרים…</p>}
          </div>
        )}
        {superAdmin && workspace && !done && <PersonalWaDiagnostics workspace={workspace} />}
        {!done && !busy && !error && (result?.kind === 'unavailable' || (result?.kind === 'provisioning' && secs(phaseStart) > 600)) && <p className="text-center text-sm text-muted-foreground">נתקעתם? <button type="button" className="font-semibold text-primary underline" disabled={busy} onClick={() => void resetFlow()}>התחלה מחדש למספר הזה</button></p>}
      </>}
      {/* Trial transparency at the bottom of the connection area: the price after the free trial and the benefits. */}
      {!done && (verified || formOpen || result) && <PersonalWaTrialNotice />}
    </div>
  );
}

/** Step 4: safe-usage rules with an active, recorded acceptance per user and phone. */
function SafeUsageRules({ workspace, phone }: { workspace?: string | null; phone: string }) {
  const intlPhone = /^05\d{8}$/.test(phone) ? `972${phone.slice(1)}` : '';
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  useEffect(() => {
    if (!intlPhone) return;
    let live = true;
    void supabase.from('personal_wa_usage_acceptances').select('accepted_at').eq('phone', intlPhone).order('accepted_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => { if (live && data) setAcceptedAt(data.accepted_at); });
    return () => { live = false; };
  }, [intlPhone]);
  async function accept() {
    if (!workspace || !intlPhone) return;
    setSaving(true);
    const { data, error } = await supabase.from('personal_wa_usage_acceptances').insert({ workspace_owner_id: workspace, phone: intlPhone }).select('accepted_at').single();
    setSaving(false);
    if (error || !data) { toast.error('שמירת האישור נכשלה. נסו שוב'); return; }
    setAcceptedAt(data.accepted_at); toast.success('הכללים אושרו');
  }
  return (
    <section className="space-y-3 rounded-xl border p-4 text-start" aria-labelledby="wa-rules-title">
      <h3 id="wa-rules-title" className="text-lg font-bold">כללים לשימוש בטוח ונכון בוואטסאפ האישי</h3>
      <div>
        <p className="flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />מותר ומומלץ</p>
        <ul className="list-disc space-y-1 ps-5">
          <li>לשלוח רק למי שפנה אליך או ביקש מידע</li>
          <li>לשמור על קצב שליחה טבעי, עם הפסקות בין הודעות</li>
          <li>לענות בצורה עניינית ואישית</li>
          <li>לכבד מיד כל בקשה להסרה ולא לשלוח שוב</li>
        </ul>
      </div>
      <div>
        <p className="flex items-center gap-2 font-semibold text-destructive"><TriangleAlert className="h-5 w-5" aria-hidden="true" />אסור ומסוכן בחסימה</p>
        <ul className="list-disc space-y-1 ps-5">
          <li>ספאם או שליחה למי שלא ביקש</li>
          <li>הצפה של הודעות זהות או קישורים בזמן קצר</li>
          <li>כל הפרה של כללי השימוש של וואטסאפ</li>
        </ul>
      </div>
      {acceptedAt ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-social-whatsapp/10 p-3 font-semibold"><CheckCircle2 className="h-5 w-5 shrink-0 text-social-whatsapp" />הכללים אושרו ב{new Date(acceptedAt).toLocaleString('he-IL')}</p>
      ) : <>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--social-whatsapp))]" checked={checked} onChange={e => setChecked(e.target.checked)} />
          <span>קראתי והבנתי את הכללים. האחריות לשימוש תקין במספר חלה עליי, ושימוש החורג מההנחיות עלול לגרום לחסימת המספר על ידי WhatsApp.</span>
        </label>
        <Button type="button" className="mx-auto flex min-h-12 w-full max-w-sm bg-emerald-600 text-base text-white hover:bg-emerald-700" disabled={!checked || saving || !workspace || !intlPhone} onClick={() => void accept()}>{saving ? 'שומרים…' : 'אישור הכללים'}</Button>
      </>}
    </section>
  );
}

/** Step 4: value first, then the free trial and the 59 ILS monthly plan. */
function TrialValueCard() {
  const trialDays = usePersonalWaTrialDays().data ?? 7;
  const perks = ['פרסום ללא הגבלה בקבוצות ובסטטוס (סטורי)', 'מענה אוטומטי להודעות וטיפול בלקוחות', 'ריטה, סוכנת AI שמתחברת לוואטסאפ שלך ועובדת בשבילך'];
  return (
    <section className="space-y-3 rounded-2xl border border-social-whatsapp/30 bg-gradient-to-b from-social-whatsapp/10 to-background p-5 text-start">
      <h3 className="text-xl font-bold">הוואטסאפ שלך עובד בשבילך</h3>
      <ul className="space-y-2">
        {perks.map(p => <li key={p} className="flex items-start gap-2 text-base"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-social-whatsapp" />{p}</li>)}
      </ul>
      <div className="rounded-xl bg-background p-3 text-center shadow-sm">
        <p className="text-lg font-bold text-social-whatsapp">{trialDays} ימי ניסיון חינם</p>
        <p className="text-base">ואחר כך מסלול בעלות של <b>59 ש"ח לחודש</b>, ללא הגבלה על הכלים המרכזיים</p>
      </div>
    </section>
  );
}

/** Shown while the personal number is linked: what it can do right now. */
