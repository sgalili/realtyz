import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { useReducedMotion } from 'framer-motion';
import { tipLook } from '@/lib/tipLook';
import { useAuth } from '@/hooks/useAuth';
import { useAppMode } from '@/hooks/useAppMode';
import { useUserRole } from '@/hooks/useUserRole';
import { useRotatingMessages } from '@/hooks/useRotatingMessages';
import { resolveRotatingMessageAudience, rotatingMessageNavigation } from '@/lib/rotatingMessages';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { CornerDownLeft, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';

/** Closing the banner hides it until the next sign in: signing out clears it, so it shows again after logging back in. */
const DISMISS_KEY = 'toraff:typewriter-dismissed-at';
const DISMISS_EVENT = 'toraff:typewriter-dismissed';
function dismissedNow(): boolean {
  try { return Number(localStorage.getItem(DISMISS_KEY) ?? 0) > 0; } catch { return false; }
}
if (typeof window !== 'undefined') {
  try { sessionStorage.removeItem(DISMISS_KEY); } catch { /* storage unavailable */ }
  supabase.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return;
    try { localStorage.removeItem(DISMISS_KEY); } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event(DISMISS_EVENT));
  });
}

/** Brokers-only demo for visitors: broker-focused tips only, no partners, commissions or public board. */
const BROKER_DEMO_MESSAGES = [
  { message_text: 'מחברים את הוואטסאפ האישי שלך וריטה עונה ללקוחות בשמכם או בשמה, גם בקבוצות', href: '/campaigns?channel=whatsapp&wa=personal' },
  { message_text: 'כל הנכסים שלכם במקום אחד, מסודרים ונגישים מכל מכשיר', href: '/properties' },
  { message_text: 'ניטור קבוצות וואטסאפ: ריטה מזהה מי מחפש נכס ומנסחת לכם תשובה מוכנה', href: '/campaigns?channel=whatsapp&wa=personal' },
  { message_text: 'ריטה עונה ללקוחות שלכם מסביב לשעון ומסננת עבורכם את הרציניים', href: '/inbox' },
  { message_text: 'מפרסמים נכס לקבוצות הפייסבוק בלחיצה אחת', href: '/campaigns' },
  { message_text: 'חתימות דיגיטליות על הסכמי תיווך תוך דקות', href: '/signatures' },
  { message_text: 'הזמינו מתווכים חברים וקבלו קרדיטים חינם', href: '/referral' },
  { message_text: 'נרשמים חינם ומתחילים לעבוד עוד היום', href: '/auth' },
] as const;

/** Signed in but the personal WhatsApp trial was never started: these lines run second and fourth. */
const PERSONAL_WA_URL = '/campaigns?channel=whatsapp&wa=personal';
const PERSONAL_WA_TRIAL_MESSAGES = [
  { message_text: 'נסו את חיבור הוואטסאפ האישי: ריטה עונה ללקוחות בשמכם או בשמה, ישירות ובקבוצות', href: PERSONAL_WA_URL },
  { message_text: 'ניטור קבוצות וואטסאפ: כל מי שמחפש או מציע נכס מגיע אליכם עם תשובה מוכנה', href: PERSONAL_WA_URL },
] as const;

export function TypewriterBanner({ brokersOnly = false, framed = false }: { brokersOnly?: boolean; framed?: boolean } = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { roles, loading: rolesLoading } = useUserRole();
  const { isPartnerMode } = useAppMode();
  const reducedMotion = useReducedMotion();
  const simulation = usePublicWorkspace();
  const audience = resolveRotatingMessageAudience({ signedIn: !!user && !simulation, roles, partnerMode: isPartnerMode, brokersOnly });
  const brokerDemo = brokersOnly && !!simulation;
  const { data } = useRotatingMessages(audience, !brokerDemo && (!user || !rolesLoading));
  const waSetup = usePersonalWhatsAppSetup();
  const offerWaTrial = !!user && !simulation && waSetup.data?.stage === 'trial_offer';
  const messageRows = useMemo(() => {
    const rows = [...((brokerDemo ? BROKER_DEMO_MESSAGES : data ?? []) as ReadonlyArray<{ message_text: string; action_path?: string | null; href?: string }>)];
    if (offerWaTrial && rows.length) { rows.splice(1, 0, PERSONAL_WA_TRIAL_MESSAGES[0]); rows.splice(3, 0, PERSONAL_WA_TRIAL_MESSAGES[1]); }
    return rows as ReadonlyArray<{ message_text: string; action_path?: string | null; href?: string }>;
  }, [brokerDemo, data, offerWaTrial]);
  // Writing starts only once every source is in, so the first message is not restarted when a late one adds its tips.
  const settling = !!user && !simulation && waSetup.isLoading;
  const messages = useMemo(() => messageRows.map((message) => message.message_text), [messageRows]);
  const signature = messages.join('\u0000');
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(true);
  const [dismissed, setDismissed] = useState(dismissedNow);
  useEffect(() => { const sync = () => setDismissed(dismissedNow()); window.addEventListener(DISMISS_EVENT, sync); return () => window.removeEventListener(DISMISS_EVENT, sync); }, []);
  const dismiss = () => { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* storage unavailable */ } setDismissed(true); window.dispatchEvent(new Event(DISMISS_EVENT)); };
  useEffect(() => setIndex(0), [signature]);

  // A new sentence every 10 seconds, with a short fade; a swipe moves on or back at once and restarts the count.
  const go = (step: number) => {
    if (messages.length < 2) return;
    setShown(false);
    window.setTimeout(() => { setIndex(current => (current + step + messages.length) % messages.length); setShown(true); }, reducedMotion ? 0 : 220);
  };
  useEffect(() => {
    if (messages.length < 2) return;
    const timer = window.setTimeout(() => go(1), 10_000);
    return () => window.clearTimeout(timer);
  }, [index, messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const messageIndex = messages.length > 0 ? index % messages.length : 0;
  const currentMessage = messages[messageIndex] ?? '';
  const currentHref = messageRows[messageIndex]?.href;
  const currentAction = currentHref ? { path: currentHref, state: undefined } : rotatingMessageNavigation(messageRows[messageIndex]?.action_path as never);
  const look = tipLook(currentMessage, currentAction?.path);
  const Icon = look.icon;

  // One line only. A sentence longer than the row slides slowly sideways after a moment, so its end is read too.
  const clipRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);
  const [slide, setSlide] = useState(false);
  useLayoutEffect(() => {
    const clip = clipRef.current; const text = textRef.current;
    setSlide(false);
    if (!clip || !text) { setOverflow(0); return; }
    const measure = () => setOverflow(Math.max(0, text.offsetWidth - clip.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(clip);
    const t = window.setTimeout(() => setSlide(true), 1800);
    return () => { observer.disconnect(); window.clearTimeout(t); };
  }, [currentMessage]);

  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  if (dismissed) return null;
  // While loading, the same height is kept so nothing below moves.
  if (messages.length === 0 || settling) return <div className={framed ? 'min-h-[46px] min-w-0 flex-1 rounded-xl border border-gray-200' : 'min-h-11 min-w-0 flex-1'} aria-hidden="true" />;

  const k = look.keyword ? currentMessage.indexOf(look.keyword) : -1;
  const text = k < 0 ? currentMessage : <>{currentMessage.slice(0, k)}<span className="font-bold underline decoration-1 underline-offset-2" style={{ color: look.color }}>{look.keyword}</span>{currentMessage.slice(k + look.keyword!.length)}</>;

  return (
    <div className={`flex min-h-11 min-w-0 flex-1 touch-pan-y items-center${framed ? ' rounded-xl border border-gray-200 bg-card pe-2' : ''}`}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; swiped.current = false; }}
      onTouchEnd={(e) => { const s = touch.current; touch.current = null; if (!s) return; const dx = e.changedTouches[0].clientX - s.x; const dy = e.changedTouches[0].clientY - s.y; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { swiped.current = true; go(dx > 0 ? 1 : -1); } }}>
    <button
      type="button"
      disabled={!currentAction}
      onClick={() => {
        if (swiped.current) { swiped.current = false; return; }
        if (!currentAction) return;
        navigate(currentAction.path, { state: currentAction.state });
      }}
      className="mx-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-start transition-opacity disabled:cursor-default sm:mx-4"
      style={{ opacity: shown ? 1 : 0, transitionDuration: '220ms' }}
      aria-label={currentMessage}
      title={currentMessage}
    >
      <span className="sr-only" aria-live="polite">{currentMessage}</span>
      <Icon className="h-4 w-4 shrink-0" style={{ color: look.color }} strokeWidth={2} aria-hidden="true" />
      <span ref={clipRef} aria-hidden="true" className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        <span
          ref={textRef}
          className="block w-max max-w-none whitespace-nowrap text-[16px] font-medium leading-[1.45] text-muted-foreground"
          style={{
            transform: `translateX(${slide ? overflow : 0}px)`,
            transition: reducedMotion || !slide ? 'none' : `transform ${Math.max(2, overflow / 40)}s linear`,
          }}
        >
          {text}
        </span>
      </span>
    </button>
    {framed && <button type="button" onClick={() => { const detail = { text: currentMessage, handled: false }; window.dispatchEvent(new CustomEvent('rita:prefill', { detail })); if (!detail.handled) { window.dispatchEvent(new Event('rita:open-sidebar')); window.setTimeout(() => window.dispatchEvent(new CustomEvent('rita:prefill', { detail: { text: currentMessage } })), 450); } }} aria-label="העברת המשפט לשדה של ריטה" title="לשליחה לריטה" className="ms-1 flex h-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 px-1.5 text-muted-foreground shadow-[0_1px_0_hsl(var(--border))] hover:bg-muted hover:text-foreground active:translate-y-px"><CornerDownLeft className="h-3.5 w-3.5" strokeWidth={2.2} /></button>}
    <button type="button" onClick={dismiss} aria-label="סגירת הטיפים" title="סגירה" className="-me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}

export default TypewriterBanner;
