import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { useReducedMotion } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { useAppMode } from '@/hooks/useAppMode';
import { useUserRole } from '@/hooks/useUserRole';
import { useRotatingMessages } from '@/hooks/useRotatingMessages';
import { resolveRotatingMessageAudience, rotatingMessageNavigation } from '@/lib/rotatingMessages';
import { advanceTypewriter, INITIAL_TYPEWRITER_STATE, typewriterDelay } from '@/lib/typewriter';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { X } from 'lucide-react';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';

/** Closing the banner hides it for this session; a new session, or 24 hours later, shows it again. */
const DISMISS_KEY = 'toraff:typewriter-dismissed-at';
const DISMISS_EVENT = 'toraff:typewriter-dismissed';
const DISMISS_MS = 24 * 60 * 60 * 1000;
function dismissedNow(): boolean {
  try { const at = Number(sessionStorage.getItem(DISMISS_KEY) ?? 0); return at > 0 && Date.now() - at < DISMISS_MS; } catch { return false; }
}

/** Brokers-only demo for visitors: broker-focused tips only, no partners, commissions or public board. */
const BROKER_DEMO_MESSAGES = [
  { message_text: 'מחברים את הוואטסאפ האישי שלך וריטה עונה ללקוחות בשמכם או בשמה, גם בקבוצות', action_path: '/auth' },
  { message_text: 'כל הנכסים שלכם במקום אחד, מסודרים ונגישים מכל מכשיר', action_path: '/auth' },
  { message_text: 'ניטור קבוצות וואטסאפ: ריטה מזהה מי מחפש נכס ומנסחת לכם תשובה מוכנה', action_path: '/auth' },
  { message_text: 'ריטה עונה ללידים שלכם מסביב לשעון ומסננת עבורכם את הרציניים', action_path: '/auth' },
  { message_text: 'מפרסמים נכס לקבוצות הפייסבוק בלחיצה אחת', action_path: '/auth' },
  { message_text: 'חתימות דיגיטליות על הסכמי תיווך תוך דקות', action_path: '/auth' },
  { message_text: 'הזמינו מתווכים חברים וקבלו קרדיטים חינם', action_path: '/auth' },
  { message_text: 'נרשמים חינם ומתחילים לעבוד עוד היום', action_path: '/auth' },
] as const;

/** Signed in but the personal WhatsApp trial was never started: these lines run second and fourth. */
const PERSONAL_WA_URL = '/campaigns?channel=whatsapp&wa=personal';
const PERSONAL_WA_TRIAL_MESSAGES = [
  { message_text: 'נסו את חיבור הוואטסאפ האישי: ריטה עונה ללקוחות בשמכם או בשמה, ישירות ובקבוצות', href: PERSONAL_WA_URL },
  { message_text: 'ניטור קבוצות וואטסאפ: כל מי שמחפש או מציע נכס מגיע אליכם עם תשובה מוכנה', href: PERSONAL_WA_URL },
] as const;

export function TypewriterBanner({ brokersOnly = false }: { brokersOnly?: boolean } = {}) {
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
  const [state, setState] = useState(INITIAL_TYPEWRITER_STATE);
  const [dismissed, setDismissed] = useState(dismissedNow);
  useEffect(() => { const sync = () => setDismissed(dismissedNow()); window.addEventListener(DISMISS_EVENT, sync); return () => window.removeEventListener(DISMISS_EVENT, sync); }, []);
  const dismiss = () => { try { sessionStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* storage unavailable */ } setDismissed(true); window.dispatchEvent(new Event(DISMISS_EVENT)); };

  useEffect(() => setState(INITIAL_TYPEWRITER_STATE), [signature]);

  useEffect(() => {
    if (reducedMotion || messages.length === 0) return;
    const timer = window.setTimeout(() => {
      setState((current) => advanceTypewriter(current, messages));
    }, typewriterDelay(state, messages));
    return () => window.clearTimeout(timer);
  }, [messages, reducedMotion, state]);

  const messageIndex = messages.length > 0 ? state.messageIndex % messages.length : 0;
  const currentMessage = messages[messageIndex] ?? '';
  const currentHref = messageRows[messageIndex]?.href;
  const currentAction = currentHref ? { path: currentHref, state: undefined } : rotatingMessageNavigation(messageRows[messageIndex]?.action_path as never);
  const visibleText = reducedMotion ? currentMessage : currentMessage.slice(0, state.characterCount);

  // One line only: the sentence never wraps to a second line. When it is longer
  // than the room left in the toolbar, the line slides sideways inside the same
  // row so the characters written last stay visible until the end of the text.
  const clipRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useLayoutEffect(() => {
    const clip = clipRef.current;
    const text = textRef.current;
    if (!clip || !text) {
      setOverflow(0);
      return;
    }
    const measure = () => setOverflow(Math.max(0, text.offsetWidth - clip.clientWidth));
    measure();
    // The text element grows one character at a time, so watching its own box
    // keeps the sideways position in step with the writing without re-creating
    // the observer on every character.
    const observer = new ResizeObserver(measure);
    observer.observe(clip);
    observer.observe(text);
    return () => observer.disconnect();
  }, [signature]);

  if (dismissed) return null;
  // While loading, the same height is kept so nothing below moves.
  if (messages.length === 0 || settling) return <div className="min-h-11 min-w-0 flex-1" aria-hidden="true" />;

  return (
    <div className="flex min-h-11 min-w-0 flex-1 items-center">
    <button
      type="button"
      disabled={!currentAction}
      onClick={() => {
        if (!currentAction) return;
        navigate(currentAction.path, { state: currentAction.state });
      }}
      className="mx-2 flex min-w-0 flex-1 cursor-pointer items-center text-start disabled:cursor-default sm:mx-4"
      aria-label={currentMessage}
      title={currentMessage}
    >
      <span className="sr-only" aria-live="polite">{currentMessage}</span>
      <span ref={clipRef} aria-hidden="true" className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap">
        <span
          ref={textRef}
          className="block w-max max-w-none whitespace-nowrap text-[16px] font-medium leading-[1.45] text-muted-foreground"
          style={{
            transform: `translateX(${overflow}px)`,
            transition: reducedMotion ? 'none' : 'transform 140ms linear',
          }}
        >
          {visibleText}
          {!reducedMotion && <span className="ms-0.5 inline-block h-[1.05em] w-px translate-y-[2px] animate-pulse bg-primary" />}
        </span>
      </span>
    </button>
    <button type="button" onClick={dismiss} aria-label="סגירת הטיפים" title="סגירה" className="-me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}

export default TypewriterBanner;
