import { classifyHebrewName } from '@/lib/hebrewNameGender';
import { markTermsSeen } from '@/lib/termsAcceptance';
import { readWebOtp } from '@/lib/webOtp';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { OTP_LENGTH, OTP_SLOTS, otpDigits } from '@/lib/otpPolicy';
import { toast } from '@/i18n/personalToast';
import { ArrowRight, ChevronLeft, Eye, User, UserRound, X } from 'lucide-react';
import { PlatformBrand } from '@/components/branding/PlatformBrand';
import realtyzLogo from '@/assets/realtyz-logo.webp';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { isInvitedVisitor, demoRef } from '@/lib/demoLinkTracking';
import { clearPendingSignupRole, clearPostSignupWelcome } from '@/lib/signupRole';
import { clearSmsSignup, formatAuthMobile, israeliMobile, saveSmsSignup, smsSignupSchema } from '@/lib/smsSignup';
import { OtpFailureActions } from '@/components/auth/OtpFailureActions';
import { otpNeedsNewCode } from '@/lib/otpRetryPolicy';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { authEntrySignup } from '@/lib/authEntryMode';

// Gray, unbolded placeholder; black bold typed text; no border/ring on focus.
const fieldClass = 'h-12 min-w-0 text-lg md:text-lg font-normal text-foreground placeholder:text-lg placeholder:font-normal placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0';

const PENDING_OTP_KEY = 'toraff-pending-sms-otp';
const PENDING_OTP_TTL_MS = 5 * 60 * 1000;
const Auth = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const brokerId = new URLSearchParams(location.search).get('broker');
  // Super Admin rehearsal of the first-time invite entry: same WhatsApp OTP screens, own account only.
  const inviteSimulation = new URLSearchParams(location.search).get('simulate') === 'invite';
  const invitedBroker = !!brokerId || inviteSimulation;
  const brokersOnly = useBrokersOnly();
  const [signup, setSignup] = useState(() => authEntrySignup({ brokersOnly, invitedBroker, search: location.search, signupState: location.state?.signup }));
  useEffect(() => { if (!codeSent) setSignup(authEntrySignup({ brokersOnly, invitedBroker, search: location.search, signupState: location.state?.signup })); }, [brokersOnly, invitedBroker, location.search, location.state?.signup]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState('');
  const genderTouched = useRef(false);
  // The phone of the last successful sign in stays filled in by default.
  // A phone handed over by the /join landing page comes first; otherwise the last successful sign in.
  const [phone, setPhone] = useState(() => { const handed = new URLSearchParams(location.search).get('phone'); if (handed) return formatAuthMobile(handed); try { return formatAuthMobile(localStorage.getItem(LAST_LOGIN_PHONE_KEY) ?? ''); } catch { return ''; } });
  const [otp, setOtp] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [needsNewCode, setNeedsNewCode] = useState(false);
  // Came from one of our invitations or demo links: his account and properties are already in, he only signs in.
  const [cameInvited, setCameInvited] = useState(false);
  useEffect(() => { setCameInvited(isInvitedVisitor()); }, []);
  // His own name on the message, so he knows the account is really his and not a line every visitor sees.
  const [invitedName, setInvitedName] = useState<string | null>(null);
  useEffect(() => {
    const code = demoRef();
    const broker = brokerId && /^[0-9a-f-]{36}$/i.test(brokerId) ? brokerId : null;
    if (!code && !broker) return;
    void supabase.rpc('invited_greeting_name' as never, { _code: code, _broker: broker } as never).then(({ data }) => { const name = data as unknown; if (typeof name === 'string' && name.trim()) setInvitedName(name.trim().slice(0, 60)); });
  }, [brokerId]);
  const accountReady = brokersOnly && (invitedBroker || cameInvited);
  useEffect(() => { if (accountReady) setSignup(false); }, [accountReady]);
  const [delivery, setDelivery] = useState<'sms' | 'whatsapp'>(invitedBroker ? 'whatsapp' : 'sms');
  const mobile = israeliMobile.safeParse(phone);
  const profile = smsSignupSchema.safeParse({ firstName, lastName, gender, phone });
  const ready = mobile.success && (!signup || profile.success);
  useEffect(() => { clearPendingSignupRole(); }, []);
  useEffect(() => {
    const token = new URLSearchParams(location.search).get('invitation');
    if (token && /^[0-9a-f-]{36}$/i.test(token)) {
      void supabase.functions.invoke('import-invitation-click', { body: { token } });
    }
  }, [location.search]);
  // Restore a recently sent code so a refresh or return still lets the user type it.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PENDING_OTP_KEY) ?? 'null');
      if (!saved || Date.now() - saved.sentAt > PENDING_OTP_TTL_MS) { localStorage.removeItem(PENDING_OTP_KEY); return; }
      if (invitedBroker) return;
      setPhone(saved.phone); setSignup(!!saved.signup); setGender(saved.gender ?? ''); setCodeSent(true);
      setResendSeconds(Math.max(0, 60 - Math.floor((Date.now() - saved.sentAt) / 1000)));
    } catch { localStorage.removeItem(PENDING_OTP_KEY); }
  }, []);
  // Android Chrome: fill the SMS code automatically after one tap on Allow, then continue as if typed.
  useEffect(() => {
    if (!codeSent || delivery !== 'sms') return;
    const controller = new AbortController();
    void readWebOtp(controller.signal).then(code => {
      if (!code || controller.signal.aborted) return;
      const value = otpDigits(code);
      setOtp(value);
      if (value.length === OTP_LENGTH) void verify(value);
    });
    return () => controller.abort();
  }, [codeSent, delivery]);
  const switchPhone = () => { localStorage.removeItem(PENDING_OTP_KEY); setCodeSent(false); setOtp(''); setAttempts(0); setPhone(''); setFailure(null); };
  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds(value => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);
  const sendCode = async (event?: React.FormEvent) => {
    markTermsSeen();
    event?.preventDefault();
    if (!ready || !mobile.success || loading || resendSeconds > 0) return;
    setLoading(true);
    setFailure(null);
    try {
      const { data, error } = await supabase.functions.invoke('whatsapp-auth', { body: { action: invitedBroker ? 'send' : 'send_sms', phone: `+${mobile.data}`, ...(brokerId ? { broker_id: brokerId } : {}) } });
      if (error || data?.error) {
        let message = data?.error as string | undefined;
        try { if (!message && error && 'context' in error) message = (await (error as { context: Response }).context.json())?.error; } catch { /* keep default */ }
        throw new Error(message ?? 'לא ניתן לשלוח קוד כרגע. נסו שוב.');
      }
      if (signup && profile.success) saveSmsSignup(profile.data);
      setCodeSent(true); setOtp(''); setAttempts(0); setNeedsNewCode(false); setResendSeconds(60);
      setDelivery(data?.channel === 'whatsapp' ? 'whatsapp' : data?.channel === 'sms' || !invitedBroker ? 'sms' : 'whatsapp');
      localStorage.setItem(PENDING_OTP_KEY, JSON.stringify({ phone, signup, gender, sentAt: Date.now() }));
      toast.success(data?.channel === 'whatsapp' || (invitedBroker && data?.channel !== 'sms') ? 'קוד האימות נשלח בוואטסאפ' : 'קוד האימות נשלח ב-SMS');
    } catch (error) { const message = error instanceof Error ? error.message : 'שליחת הקוד נכשלה'; setFailure(message); toast.error(message); }
    finally { setLoading(false); }
  };
  const verify = async (code = otp) => {
    if (!mobile.success || code.length !== OTP_LENGTH || loading || needsNewCode || attempts >= 3) return;
    setLoading(true);
    setFailure(null);
    try {
      const { data, error } = await supabase.functions.invoke('whatsapp-auth', { body: { action: 'verify', phone: `+${mobile.data}`, code, ...(brokerId ? { broker_id: brokerId } : {}) } });
      if (error || data?.error) {
        let message = data?.error as string | undefined;
        let detail = data;
        try { if (!detail && error && 'context' in error) detail = await (error as { context: Response }).context.json(); } catch { /* keep default */ }
        message = message ?? detail?.error;
        setNeedsNewCode(otpNeedsNewCode(detail?.code));
        throw new Error(message ?? 'קוד האימות אינו תקין');
      }
      // The server verifies OTP; there are no client master-code or alternate-provider paths.
      let result: { error: unknown } = data?.session ? await supabase.auth.setSession(data.session)
        : data?.token_hash ? await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' })
        : { error: new Error('הכניסה נכשלה. נסו שוב.') };
      if (result.error && data?.token_hash) result = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'email' });
      if (result.error) { setNeedsNewCode(true); throw result.error; }
      localStorage.removeItem(PENDING_OTP_KEY);
      try { localStorage.setItem(LAST_LOGIN_PHONE_KEY, phone); } catch { /* storage unavailable */ }
      // Strict guard: an account that already holds a real role never sees registration.
      let established = !!data?.existing_account;
      if (!established) {
        const { data: { user: signedIn } } = await supabase.auth.getUser();
        if (signedIn) {
          const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', signedIn.id);
          established = (roleRows ?? []).some(r => !['user', 'affiliate'].includes(r.role));
        }
      }
      if (established) { clearSmsSignup(); clearPendingSignupRole(); clearPostSignupWelcome(); }
      navigate(invitedBroker ? '/properties' : '/', { replace: true });
    } catch (error) {
      setAttempts(value => value + 1); setOtp('');
      const message = attempts + 1 >= 3 ? 'שלחו קוד חדש ונסו שוב.' : error instanceof Error ? error.message : 'האימות נכשל';
      setFailure(message); toast.error(message);
    } finally { setLoading(false); }
  };
  return <div dir="rtl" className={`auth-gradient-shell relative flex h-[100dvh] flex-col overflow-hidden bg-background px-4 pb-14 text-foreground ${brokersOnly ? 'broker-auth-shell' : ''}`}>
    <Button type="button" variant="ghost" size="icon" aria-label="סגירת ההרשמה וחזרה לדף הבית" className="absolute left-4 top-4 z-20 h-10 w-10 bg-transparent p-1 hover:bg-transparent" onClick={() => navigate('/')}><X className="h-8 w-8" /></Button>
    {/* Back arrow only where there is a previous step to return to: the SMS code slide. */}
    {codeSent && <Button type="button" variant="ghost" size="icon" aria-label="חזרה" className="absolute right-4 top-4 h-10 w-10" onClick={switchPhone}><ArrowRight className="h-8 w-8" /></Button>}

    <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col items-center pt-[40px]">
      {inviteSimulation && <p role="status" className="mb-3 rounded-md bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">מצב סימולציה: כניסה ראשונה של מתווך מוזמן</p>}
      {brokersOnly ? <PlatformBrand tagline className="h-10" /> : <img src={realtyzLogo} alt="TORAFF" className="h-14 w-auto shrink-0 object-contain" />}
      <h1 className={brokersOnly ? 'broker-auth-heading mb-3 mt-8 text-center text-3xl font-bold' : `mb-8 mt-[50px] text-center !font-normal ${codeSent ? 'text-xl' : 'text-[17px]'}`}>{codeSent ? `הזינו את הקוד שקיבלתם ${delivery === 'whatsapp' ? 'בוואטסאפ' : 'ב-SMS'}` : brokersOnly ? signup ? 'מתחילים לעבוד חכם' : 'טוב לראות אתכם שוב!' : signup ? 'להרשמה מהירה בחינם:' : 'כניסה לחשבון'}</h1>
      {accountReady && !codeSent && <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-center text-base font-semibold leading-relaxed text-emerald-900">{invitedName && <span className="mb-1 block text-lg font-bold">{invitedName}, זה בשבילך 👋</span>}כבר יצרנו לך חשבון, עם הנכסים שלך בפנים.<br />אין צורך בהרשמה: מזינים את מספר הנייד, מקבלים קוד, ונכנסים.</p>}
      {brokersOnly && (codeSent || signup) && <p className="mb-5 text-center text-base leading-relaxed text-muted-foreground">{codeSent ? 'עוד רגע ואתם בפנים.' : signup ? 'הרשמה חינם, עם ריטה לצידכם.' : ''}</p>}
      <div className={`min-h-0 w-full overflow-y-auto overscroll-contain ${brokersOnly ? 'broker-auth-form rounded-lg px-5 py-5' : ''}`}>
        {codeSent ? <div className="space-y-5 text-center">
          <p className={`${brokersOnly ? '' : '-mt-6'} text-base text-muted-foreground`}>נשלח למספר <span dir="ltr" className="font-medium text-foreground">{phone}</span> <Button type="button" variant="link" className="ms-1 h-auto p-0 text-sm" onClick={switchPhone}>החלפת מספר</Button></p>
          <InputOTP maxLength={OTP_LENGTH} value={otp} onChange={raw => { const value = otpDigits(raw); setOtp(value); if (value.length === OTP_LENGTH) void verify(value); }} pasteTransformer={text => { const d = text.replace(/\D/g, ''); return d.length > OTP_LENGTH ? d.slice(-OTP_LENGTH) : d; }} inputMode="numeric" autoComplete="one-time-code" containerClassName="justify-center" dir="ltr" disabled={loading || needsNewCode || attempts >= 3}>
            <InputOTPGroup className="flex-row-reverse gap-1.5 sm:gap-2">{OTP_SLOTS.map(index => <InputOTPSlot key={index} index={index} className="h-14 w-11 rounded-md border bg-background text-[30px] font-bold sm:h-16 sm:w-14 sm:text-[38px] text-primary focus-visible:outline-hidden focus-visible:ring-0 aria-[current=true]:ring-0" />)}</InputOTPGroup>
          </InputOTP>
          <Button type="button" className="w-full text-[17px]" disabled={loading || needsNewCode || otp.length !== OTP_LENGTH || attempts >= 3} onClick={() => void verify()}>{loading ? 'מאמת...' : 'אימות הקוד'}</Button>
          <Button type="button" variant="link" disabled={loading || resendSeconds > 0} onClick={() => void sendCode()}>{resendSeconds > 0 ? `שליחה חוזרת בעוד ${resendSeconds}` : 'שלחו לי קוד שוב'}</Button>
        </div> : <form onSubmit={sendCode} className="space-y-3">
          {signup && <div className="grid grid-cols-2 gap-3">
            <Input aria-label="שם פרטי" placeholder="שם פרטי" autoComplete="given-name" maxLength={80} className={fieldClass} value={firstName} onChange={e => { setFirstName(e.target.value); if (!genderTouched.current) { const g = classifyHebrewName(e.target.value); setGender(g.confidence === 'high' && g.gender !== 'unknown' ? g.gender : ''); } }} />
            <Input aria-label="שם משפחה" placeholder="שם משפחה" autoComplete="family-name" maxLength={80} className={fieldClass} value={lastName} onChange={e => setLastName(e.target.value)} />
          </div>}
          {brokersOnly && <label htmlFor="auth-mobile" className="block text-base font-semibold">{invitedBroker ? 'מספר הוואטסאפ שלי' : 'מספר הטלפון הנייד שלכם'}</label>}
          <div className={signup ? 'grid grid-cols-2 gap-3' : ''}>
            <Input id="auth-mobile" type="tel" inputMode="tel" autoComplete="tel" aria-label={invitedBroker ? 'מספר הוואטסאפ שלי' : 'מספר טלפון נייד'} placeholder={brokersOnly ? '05X-XXXXXXX' : invitedBroker ? 'מספר הוואטסאפ שלי' : 'מספר טלפון נייד'} maxLength={11} className={fieldClass} dir={phone || brokersOnly ? 'ltr' : 'rtl'} value={phone} onChange={e => setPhone(formatAuthMobile(e.target.value))} />
            {signup && <div role="group" aria-label="מגדר" className="flex min-w-0 gap-1">{[['male', 'גבר', User], ['female', 'אישה', UserRound]].map(([value, label, Icon]) => <Button key={value as string} type="button" variant={gender === value ? 'default' : 'outline'} aria-pressed={gender === value} className="h-12 min-w-0 flex-1 gap-1 px-2 text-lg font-normal" onClick={() => { genderTouched.current = true; setGender(value as string); }}><Icon className="h-5 w-5 shrink-0" />{label as string}</Button>)}</div>}
          </div>
          {(ready || brokersOnly) && <Button type="submit" disabled={loading || !ready} className={`h-12 w-full text-xl font-bold ${brokersOnly ? 'broker-auth-submit' : ''}`}>{loading ? 'שולח...' : invitedBroker ? 'שלחו לי קוד בוואטסאפ' : 'שלחו לי קוד ב-SMS'}</Button>}
          {(ready || brokersOnly) && <p className="text-center text-xs leading-5 text-muted-foreground">בכניסה אני מאשר את <a href="/terms" target="_blank" rel="noopener" className="underline underline-offset-2">תנאי השימוש</a> ואת <a href="/privacy-policy" target="_blank" rel="noopener" className="underline underline-offset-2">מדיניות הפרטיות</a></p>}
          {/* Quiet ways out for whoever looks for them; the phone check stays the focus. */}
          {brokersOnly && <div className="flex items-center justify-center gap-5 pt-1 text-xs text-muted-foreground/80">
            <a href="/demo/broker/properties" className="inline-flex items-center gap-0.5 hover:text-foreground">חשבון להדגמה<ChevronLeft className="h-3 w-3" aria-hidden /></a>
            <a href="/" className="inline-flex items-center gap-0.5 hover:text-foreground">לעמוד הבית<ChevronLeft className="h-3 w-3" aria-hidden /></a>
          </div>}
        </form>}
        {failure && <div className="mt-4 space-y-3"><p role="alert" className="text-center text-sm text-destructive">{failure}</p><OtpFailureActions disabled={loading || (codeSent && (needsNewCode || attempts >= 3) && resendSeconds > 0)} retryLabel={codeSent && (needsNewCode || attempts >= 3) ? resendSeconds > 0 ? `קוד חדש בעוד ${resendSeconds}` : 'בקשת קוד חדש' : 'ניסיון נוסף'} onRetry={() => { if (codeSent && !needsNewCode && attempts < 3) { setFailure(null); setOtp(''); } else void sendCode(); }} /></div>}
      </div>
    </div>
    {!codeSent && !accountReady && <div className={brokersOnly ? 'flex shrink-0 justify-center py-3' : 'absolute inset-x-0 bottom-[68px] flex justify-center'}>
      <Button type="button" variant="link" className="text-base text-muted-foreground underline decoration-dotted underline-offset-4" onClick={() => { setSignup(value => !value); setOtp(''); }}>{signup ? 'יש לי חשבון' : brokersOnly ? 'הרשמה חינם' : 'פתח חשבון חדש'}</Button>
    </div>}
  </div>;
};
const LAST_LOGIN_PHONE_KEY = 'toraff:last-login-phone';

export default Auth;
