import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import ritaPointing from '@/assets/rita-pointing.webp';
import { CoinsCurrency, NetworkHomes } from '@/components/public/welcomeIcons';
import { PlatformTicker } from '@/components/landing/LogoTickers';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { dismissWelcome, welcomeDismissed } from '@/lib/welcomePreference';
import { openFaq } from '@/components/faq/FaqDialog';
import { useNavigate } from '@/lib/router-compat';
import { usePlatformMode } from '@/hooks/usePlatformMode';
import { useSiteContent } from '@/lib/siteContent';

/** A welcome slide as the super admin edits it: plain text, **bold** words, and an optional red second title line. */
export type EditableWelcomeSlide = { title: string; highlight?: string; text: string; icon: 'network' | 'coins' | 'rita'; theme: 1 | 2 | 3 };
export type WelcomeSlidesContent = { slides: EditableWelcomeSlide[] };
/** The built-in slides as editable text, the starting point in the super admin editor. */
export const DEFAULT_EDITABLE_WELCOME: EditableWelcomeSlide[] = [
  { icon: 'network', theme: 1, title: 'המהפכה בעולם הנדל״ן', highlight: 'מתחילה כאן!', text: 'מערכת **TORAFF** מבוססת AI, מחברת אוטומטית בין מתווכים, בעלי נכסים ורשת שותפים ענקית שמוכרים ומשכירים את הנכסים שלכם על טייס אוטומטי 24/7 וכולם מרוויחים.\nיותר חשיפה, יותר לידים, יותר עסקאות סגורות באפס מאמץ. **זה מטורף!**' },
  { icon: 'coins', theme: 2, title: 'כאן כולם מרוויחים', text: '**בעלי נכס / מתווכים** אתם קובעים מראש את עמלת הסגירה ומחיר הלידים שאתם מוכנים לשלם.\n**קונים / שוכרים** משלמים עמלת תיווך קבועה של 1% לאחר הקנייה או 10% מגובה השכירות החודשית לאחר חתימת חוזה.\n**חברים בתוכנית השותפים** משתפים נכסים מהמאגר, יוצרים ומפרסמים קמפיינים ברשתות ומרוויחים עמלות באוטומציה מלאה.' },
  { icon: 'rita', theme: 3, title: 'היי, אני ריטה.', highlight: 'סוכנת ה-AI האישית שלכם', text: 'מייצגת אתכם נאמנה 24/7 בווטסאפ ובכל הערוצים.\nמאתרת עבורכם נכסים ולקוחות ומזהה התאמות.\nיוצרת ומפרסמת קמפיינים בכל הרשתות דרך השותפים שלנו, עונה לתגובות ומניעה לפעולה.\nבקיצור, אני מייצרת לכם לידים לוהטים גם בזמן שאתם ישנים 😍' },
];

const richLines = (text: string) => text.split('\n').map((line, i) => <p key={i} className={i ? 'mt-3' : undefined}>{line.split(/(\*\*[^*]+\*\*)/g).map((part, k) => part.startsWith('**') ? <strong key={k} className="font-bold">{part.slice(2, -2)}</strong> : part)}</p>);
const editableToSlide = (s: EditableWelcomeSlide) => ({
  icon: s.icon === 'network' ? NetworkHomes : s.icon === 'coins' ? CoinsCurrency : null,
  theme: s.theme,
  title: <>{s.title}{s.highlight ? <><br /><span className="text-destructive">{s.highlight}</span></> : null}</>,
  text: <div>{richLines(s.text)}</div>,
});

type Accent = 'gold' | 'red' | 'sky';
const Hi = ({ children, tone }: { children: ReactNode; tone: Accent }) => <span className={`welcome-accent-${tone}`}>{children}</span>;

const DEFAULT_SLIDES = [
  { icon: NetworkHomes, theme: 1, title: <>המהפכה בעולם הנדל״ן<br /><span className="text-destructive">מתחילה כאן!</span></>, text: <>מערכת <strong className="font-bold text-destructive">TORAFF</strong> מבוססת AI - מחברת אוטומטית בין מתווכים, בעלי נכסים ורשת שותפים ענקית שמוכרים ומשכירים את הנכסים שלכם על טייס אוטמטי 24/7 וכולם מרוויחים.&nbsp;<br /><br />יותר חשיפה, יותר לידים, יותר עסקאות סגורות באפס מאמץ. <strong className="font-bold text-destructive">זה מטורף!</strong><br /></> },
  { icon: CoinsCurrency, theme: 2, title: <>כאן כולם <Hi tone="gold">מרוויחים</Hi></>, text: <div className="space-y-4">
    <p><strong>בעלי נכס / מתווכים</strong><br />אתם קובעים מראש את עמלת הסגירה ומחיר הלידים שאתם מוכנים לשלם.</p>
    <p><strong>קונים / שוכרים</strong><br />משלמים עמלת תיווך קבועה של 1% לאחר הקנייה או 10% מגובה השכירות החודשית לאחר חתימת חוזה.</p>
    <p><strong>חברים בתוכנית השותפים</strong><br />משתפים נכסים מהמאגר, יוצרים ומפרסמים קמפיינים ברשתות ומרוויחים עמלות באוטומציה מלאה.</p>
  </div> },
  { icon: null, theme: 3, title: <>היי, אני <span className="text-destructive">ריטה</span>.<br />סוכנת ה-AI האישית שלכם</>, text: <>&nbsp;מייצגת אתכם נאמנה 24/7 בווטסאפ ובכל הערוצים.<br /><br />מאתרת עבורכם נכסים ולקוחות ומזהה התאמות.&nbsp;<br /><br />יוצרת ומפרסמת קמפיינים בכל הרשתות דרך השותפים שלנו, עונה לתגובות ומניעה לפעולה.<br /><br />בקיצור, אני מייצרת לכם לידים לוהטים גם בזמן שאתם ישנים 😍</> },
] as const;

const GeminiSparkle = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinejoin="round" className="h-full w-full"><path d="M12 2C12.6 7.4 16.6 11.4 22 12C16.6 12.6 12.6 16.6 12 22C11.4 16.6 7.4 12.6 2 12C7.4 11.4 11.4 7.4 12 2Z" /></svg>;

export function hasSeenWelcomeSlides() {
  return welcomeDismissed();
}

export function WelcomeSlides({ onDone, preview }: { onDone: () => void; preview?: EditableWelcomeSlide[] }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const backgroundIcon = useRef<HTMLDivElement>(null);
  const { data: mode } = usePlatformMode();
  const { data: content } = useSiteContent<WelcomeSlidesContent>(mode === 'full_marketplace' ? 'welcome:full_marketplace' : 'welcome:brokers_only');
  // The super admin's slides for the current platform mode; the built-in slides until any are saved.
  const SLIDES: readonly { icon: unknown; theme: number; title: ReactNode; text: ReactNode }[] = preview?.length ? preview.map(editableToSlide) : content?.slides?.length ? content.slides.map(editableToSlide) : DEFAULT_SLIDES;
  const slide = SLIDES[Math.min(index, SLIDES.length - 1)];
  const Icon = slide.icon as typeof NetworkHomes | null;
  const last = index === SLIDES.length - 1;
  const go = (next: number) => setIndex(Math.max(0, Math.min(SLIDES.length - 1, next)));

  useEffect(() => {
    const html = document.documentElement.style.overflow, body = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = html; document.body.style.overflow = body; };
  }, []);

  useEffect(() => {
    const element = backgroundIcon.current;
    if (!element) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation: Animation | undefined;
    let stopped = false;
    let current = 'translate3d(0%, 0%, 0) rotate(0deg) scale(.94)';
    const drift = () => {
      if (stopped || reducedMotion.matches) return;
      const next = `translate3d(${Math.random() * 8 - 4}%, ${Math.random() * 10 - 5}%, 0) rotate(${Math.random() * 16 - 8}deg) scale(${.9 + Math.random() * .08})`;
      animation = element.animate([{ transform: current }, { transform: next }], {
        duration: 5000 + Math.random() * 4000,
        easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards',
      });
      current = next;
      animation.onfinish = drift;
    };
    const motionChanged = () => {
      animation?.cancel();
      current = 'translate3d(0%, 0%, 0) rotate(0deg) scale(.94)';
      drift();
    };
    drift();
    reducedMotion.addEventListener('change', motionChanged);
    return () => { stopped = true; animation?.cancel(); reducedMotion.removeEventListener('change', motionChanged); };
  }, []);

  const finish = () => { setLeaving(true); window.setTimeout(onDone, 250); };

  return (
    <section
      dir="rtl"
      aria-roledescription="carousel"
      aria-label="היכרות עם TORAFF"
      data-theme={slide.theme}
      className={cn('welcome-slide relative mt-2 flex h-[calc(100dvh-4.75rem)] w-full select-none flex-col overflow-hidden rounded-3xl transition-opacity duration-300 motion-reduce:transition-none', leaving && 'opacity-0')}
      onTouchStart={e => { const t = e.touches[0]; touch.current = t ? { x: t.clientX, y: t.clientY } : null; }}
      onTouchEnd={e => { const s = touch.current, t = e.changedTouches[0]; touch.current = null; if (!s || !t) return; const dx = t.clientX - s.x; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(t.clientY - s.y)) { if (last && dx > 0) finish(); else go(index + (dx > 0 ? 1 : -1)); } }}
    >
      <div ref={backgroundIcon} aria-hidden="true" className="welcome-icon pointer-events-none absolute inset-0 flex items-center justify-center">{Icon ? <Icon className="h-full w-full" strokeWidth={4} /> : <span className="welcome-sparkle block h-full w-full"><GeminiSparkle /></span>}</div>
      <Button type="button" variant="ghost" size="icon" aria-label="סגירת ההיכרות" onClick={finish} className="welcome-control absolute left-2 top-2 z-20 h-10 w-10 rounded-none border-0 bg-transparent p-0 shadow-none ring-0 hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 active:bg-transparent"><X className="!h-[30px] !w-[30px]" /></Button>
      <div key={index} className="welcome-content relative z-10 mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col px-6 pb-4 pt-12 text-right sm:px-14 sm:pt-16" aria-live="polite">
        <div className="welcome-text min-h-0 overflow-y-auto overscroll-contain">
          <h2 className="welcome-title welcome-enter text-[38px] font-black leading-[1.08] sm:text-[74px]">{slide.title}</h2>
          <div className="welcome-copy welcome-enter mt-5 max-w-2xl text-[22px] font-normal leading-[1.35] [animation-delay:80ms] sm:text-[26px]">{slide.text}</div>
        </div>
        {last && <img src={ritaPointing} alt="ריטה" width={768} height={1376} decoding="async" className="welcome-rita w-auto object-contain" />}
        {last && <div aria-hidden="true" className="welcome-divider" />}
        {last && <div className="welcome-marquee"><PlatformTicker /></div>}
        {last && <Button type="button" onClick={() => { onDone(); navigate('/auth', { state: { signup: true } }); }} className="welcome-cta welcome-enter h-12 min-h-0 whitespace-nowrap rounded-xl px-7 py-2 text-[20px] font-extrabold leading-tight shadow-lg ring-2 ring-background/60 [animation-delay:150ms]">להרשמה חינם</Button>}
      </div>
      <div className="welcome-footer relative z-10 flex shrink-0 flex-col items-center gap-2 pb-4">
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon" aria-label="הקודם" onClick={() => go(index - 1)} className={cn('welcome-arrow h-10 w-10 bg-transparent hover:bg-transparent', index === 0 && 'invisible')}><ChevronRight className="h-8 w-8" /></Button>
          {SLIDES.map((_, i) => <Button key={i} type="button" variant="ghost" size="icon" aria-label={`שקופית ${i + 1}`} aria-current={i === index} onClick={() => go(i)} className="h-8 w-8 hover:bg-transparent"><span className={cn('welcome-dot h-2.5 rounded-full transition-all duration-300', i === index ? 'w-8' : 'w-2.5 opacity-45')} /></Button>)}
          <Button type="button" variant="ghost" size="icon" aria-label="הבא" onClick={() => (last ? finish() : go(index + 1))} className="welcome-arrow h-10 w-10 bg-transparent hover:bg-transparent"><ChevronLeft className="h-8 w-8" /></Button>
        </div>
        <div className="flex items-center gap-4">
          <Button variant="link" className="welcome-dismiss h-auto p-0 text-base font-semibold" onClick={openFaq}>שאלות ותשובות</Button>
          <Button variant="link" className="welcome-dismiss h-auto p-0 text-base" onClick={() => { dismissWelcome(); finish(); }}>אל תציגו לי יותר</Button>
        </div>
      </div>
    </section>
  );
}