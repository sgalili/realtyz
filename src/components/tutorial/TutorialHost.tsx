import { useWalkthrough } from '@/lib/appWalkthrough';
import { useAppMode } from '@/hooks/useAppMode';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { ChevronLeft, ChevronRight, HelpCircle, X } from 'lucide-react';
import { useUserRole } from '@/hooks/useUserRole';
import { useAuth } from '@/hooks/useAuth';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { SpotlightOverlay, useTargetRect } from '@/components/explainer/SpotlightOverlay';
import { EXPLAINER_ICONS, ExplainerMedallion, posesForSlides } from '@/components/explainer/explainerVisuals';
import { ExplainerVideo } from '@/components/explainer/ExplainerVideo';
import '@/components/explainer/explainer.css';
import { useExplainerGender } from '@/hooks/useExplainerGender';
import { EXPLAINER_BUTTONS, genderText, type ExplainerGender, type Gendered } from '@/lib/explainerText';
import { celebrate } from '@/lib/celebrate';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  applyTutorialOverrides, registerTutorialOpener, shouldAutoOpenTutorial, tutorialForPath, tutorialStore,
  useTutorialState, type Tutorial, type TutorialOverrides,
} from '@/lib/tutorials';
import { readSiteContent } from '@/lib/siteContent';


/** Renders **bold** keywords in gold. **[auto]text**, **[semi]text**, **[tasks]text** or **[red]text** keep the app's meaning colors. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((p, k) => {
    if (!p.startsWith('**')) return p;
    const m = p.slice(2, -2).match(/^\[(auto|semi|tasks|red)\](.*)$/);
    return <strong key={k} className="explainer-keyword" data-tone={m?.[1]}>{m ? m[2] : p.slice(2, -2)}</strong>;
  })}</>;
}

/** Single dialog for all tutorials; automatic guides repeat until explicitly dismissed. */
export function TutorialHost() {
  const { user } = useAuth();
  const role = useUserRole();
  const { isPartnerMode } = useAppMode();
  const allowed = (t: Tutorial) => {
    if (role.loading || role.error) return false;
    if (role.isSuperAdmin) return true;
    const shared = ['page:/profile', 'page:/wallet', 'page:/public-listings'];
    if (isPartnerMode) return [...shared, 'page:/affiliate-network', 'page:/inbox', 'page:/campaigns', 'page:/referral'].includes(t.id);
    if (role.isPropertySeekerOnly) return shared.includes(t.id);
    if (role.isPropertyOwnerOnly) return [...shared, 'page:/owner/properties', 'page:/my-ads'].includes(t.id);
    if (role.isAffiliateOnly) return [...shared, 'page:/affiliate-network', 'page:/inbox', 'page:/campaigns', 'page:/referral'].includes(t.id);
    if (role.isDeveloper) return !['page:/properties', 'page:/deal-room', 'page:/dashboard'].includes(t.id);
    return role.isTeamMember;
  };
  const { pathname, search } = useLocation();
  // Only the query that picks a specific guide (the personal WhatsApp campaign) reopens a guide on the same page.
  const guideSearch = new URLSearchParams(search).get('channel') === 'whatsapp' && new URLSearchParams(search).get('wa') !== 'official' ? '?channel=whatsapp' : '';
  const gender = useExplainerGender(user?.id);
  const st = useTutorialState();
  const walkthrough = useWalkthrough();
  const [tut, setTut] = useState<Tutorial | null>(null);
  const [i, setI] = useState(0);
  const [, setManual] = useState(false);
  const manualOpenRef = useRef(false);
  const autoEntryRef = useRef<string | null>(null);
  const autoTimerRef = useRef<number | null>(null);

  useEffect(() => { tutorialStore.setUser(user?.id); }, [user?.id]);
  // The super admin's edits from the tutorials area replace the built-in text once loaded.
  useEffect(() => { void readSiteContent<TutorialOverrides>('tutorials').then(o => { if (o) applyTutorialOverrides(o); }); }, []);
  useEffect(() => {
    registerTutorialOpener((t) => {
      if (!allowed(t)) return;
      manualOpenRef.current = true;
      setManual(true);
      setI(0);
      setTut(t);
    });
    return () => registerTutorialOpener(null);
  }, [role.roles, role.loading, role.error, isPartnerMode]);
  useEffect(() => {
    if (!user) { autoEntryRef.current = null; return; }
    if (walkthrough || role.loading || role.error) return;
    const entryKey = `${user.id}:${pathname}${guideSearch}`;
    if (autoEntryRef.current === entryKey) return;
    autoEntryRef.current = entryKey;
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    const t = tutorialForPath(pathname, guideSearch);
    if (!t || !allowed(t)) return;
    // Partner-page entry owns its consent-aware introduction; manual guides stay available.
    if (t.id === 'page:/affiliate-network') return;
    if (!shouldAutoOpenTutorial(tutorialStore.get(), t.id)) return;
    autoTimerRef.current = window.setTimeout(() => {
      autoTimerRef.current = null;
      if (window.location.pathname !== pathname || manualOpenRef.current) return;
      manualOpenRef.current = false;
      setManual(false);
      setI(0);
      setTut(t);
    }, 600);
  }, [pathname, guideSearch, user?.id, st, role.loading, role.error, walkthrough, isPartnerMode]);

  useEffect(() => () => {
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
  }, []);

  useEffect(() => {
    const dismiss = () => setTut(null);
    window.addEventListener('realtyz:walkthrough-active', dismiss);
    return () => window.removeEventListener('realtyz:walkthrough-active', dismiss);
  }, []);

  if (!tut || !allowed(tut) || walkthrough) return null;
  const close = () => { manualOpenRef.current = false; setManual(false); setTut(null); };
  const gotIt = () => { tutorialStore.markSeen(tut.id); close(); };
  const never = () => { tutorialStore.dismiss(tut.id); close(); toast('ההסבר לא יוצג שוב. תמיד אפשר לפתוח אותו מסימן השאלה האדום בתפריט הצדדי'); };
  return <ExplainerCard tutorial={tut} index={i} onIndex={setI} gender={gender} onDone={gotIt} onNever={never} />;
}

const AUTO_ADVANCE_MS = 8000;

/**
 * VIP explainer carousel: the steps glide from left to right every 8 seconds and loop seamlessly
 * (a copy of the first step follows the last, then the track snaps back unseen). Small gold
 * arrows and fine gold lines replace big buttons. It pauses while the viewer interacts.
 */
export function ExplainerCard({ tutorial, index, onIndex, gender, onDone, onNever }: {
  tutorial: Tutorial; index: number; onIndex: (i: number) => void; gender: ExplainerGender; onDone: () => void; onNever: () => void;
}) {
  const navigate = useNavigate();
  const total = tutorial.slides.length;
  const [pos, setPos] = useState(index); // 0..total, where total is the copy of the first step
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  // A finger resting on the card holds the step; lifting it starts the clock again.
  const [held, setHeld] = useState(false);
  const current = pos % total;
  const slide = tutorial.slides[current];
  const rect = useTargetRect(slide.target);
  const cardRef = useRef<HTMLDivElement>(null);
  // A sideways swipe anywhere on the card, the action button included, moves between the steps (RTL: the next step sits on the left, so a swipe to the right pulls it in).
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const t = (text: Gendered) => genderText(text, gender);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { onIndex(current); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (slide.celebrate) celebrate(900, 'gold'); }, [slide.celebrate, current]);
  // Auto advance every 8 seconds; any interaction restarts the clock.
  useEffect(() => {
    if (total < 2 || paused || held || reduced) return;
    const id = window.setTimeout(() => { setAnimate(true); setPos((p) => p + 1); }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(id);
  }, [pos, paused, held, total, reduced]);
  // A sideways swipe (RTL: the next step sits on the left, so a swipe to the right pulls it in). Touch events, since a pointer swipe is cancelled by the browser on phones.
  const endSwipe = (x: number, y: number) => {
    const s0 = swipeRef.current; swipeRef.current = null;
    if (!s0 || total < 2) return;
    const dx = x - s0.x, dy = y - s0.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    swipedRef.current = true; window.setTimeout(() => { swipedRef.current = false; }, 350);
    go(dx > 0 ? pos + 1 : pos - 1);
  };
  const go = (next: number) => {
    setAnimate(true);
    if (next < 0) { setAnimate(false); setPos(total); requestAnimationFrame(() => requestAnimationFrame(() => { setAnimate(true); setPos(total - 1); })); return; }
    setPos(next);
  };
  useEffect(() => {
    const el = slideRefs.current[pos];
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pos]);
  // After gliding onto the copy of the first step, jump to the real first step without motion.
  const onSettled = () => { if (pos >= total) { setAnimate(false); setPos(0); } };
  // Every step shows Rita in a different standing pose that fits its screen.
  const medallion = posesForSlides(tutorial.slides)[current];
  const track = total > 1 ? [...tutorial.slides, tutorial.slides[0]] : tutorial.slides;
  const viewport = typeof window !== 'undefined' ? window.innerHeight : 800;
  const placement = !rect ? 'items-center' : rect.y + rect.h / 2 < viewport / 2 ? 'items-end pb-6' : 'items-start pt-6';
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => { if (!o) onDone(); }}>
      <DialogPrimitive.Portal>
        <SpotlightOverlay rect={rect} />
        <DialogPrimitive.Content
          dir="rtl"
          aria-describedby="explainer-body"
          aria-roledescription="קרוסלה"
          className={cn('explainer-root fixed inset-0 z-[91] flex justify-center px-4 outline-none', placement)}
          onPointerDownOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => { e.preventDefault(); cardRef.current?.focus({ preventScroll: true }); }}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(pos + 1); if (e.key === 'ArrowRight') go(pos - 1); }}
        >
          <div key={tutorial.id} ref={cardRef} tabIndex={-1} className="explainer-card mt-32 w-full max-w-[360px] touch-pan-y outline-none" onTouchStart={(e) => { const p = e.touches[0]; swipeRef.current = { x: p.clientX, y: p.clientY }; swipedRef.current = false; setHeld(true); }} onTouchEnd={(e) => { setHeld(false); const p = e.changedTouches[0]; endSwipe(p.clientX, p.clientY); }} onTouchCancel={() => { swipeRef.current = null; setHeld(false); }} onMouseDown={(e) => { swipeRef.current = { x: e.clientX, y: e.clientY }; swipedRef.current = false; }} onMouseUp={(e) => endSwipe(e.clientX, e.clientY)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setPaused(true); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPaused(false); }}>
            <ExplainerMedallion key={current} pose={medallion} step={current} />
            <div className="explainer-card-inner">
              <DialogPrimitive.Close className="explainer-x" aria-label="סגירה"><X className="h-4 w-4" /></DialogPrimitive.Close>
              <DialogPrimitive.Title className="sr-only">{tutorial.title}</DialogPrimitive.Title>
              <div className="explainer-viewport" dir="ltr" style={{ height }}>
                <div className="explainer-track" data-animate={animate ? '' : undefined} style={{ transform: `translateX(${pos * 100}%)` }} onTransitionEnd={(e) => { if (e.target === e.currentTarget) onSettled(); }}>
                  {track.map((s, k) => (
                    <section key={k} ref={(el) => { slideRefs.current[k] = el; }} className="explainer-slide" dir="rtl" aria-hidden={k !== pos} {...(k !== pos ? { inert: '' as unknown as boolean } : {})}>
                      <div className="max-h-[56dvh] space-y-3 overflow-y-auto overscroll-contain px-1">
                        <div>
                          <h2 className="explainer-title">{t(s.title).replace(/\*\*/g, '')}</h2>
                          <div aria-hidden className="explainer-rule" />
                        </div>
                        <p id={k === pos ? 'explainer-body' : undefined} className="text-center text-[17px] leading-relaxed text-white"><Rich text={t(s.body)} /></p>
                        {s.bullets && (
                          <ul className="space-y-1.5">
                            {s.bullets.map((b, j) => <li key={j} className="flex gap-2.5 text-base leading-relaxed text-white/90"><span aria-hidden className="explainer-bullet" /><span><Rich text={t(b)} /></span></li>)}
                          </ul>
                        )}
                        {s.faq?.length ? (
                          <details className="rounded-xl border border-white/10 bg-white/[.03] px-3 py-2" onToggle={(e) => setPaused((e.currentTarget as HTMLDetailsElement).open)}>
                            <summary className="cursor-pointer text-sm font-bold text-white">{EXPLAINER_BUTTONS.faq}</summary>
                            <dl className="mt-2 space-y-2 text-sm">
                              {s.faq.map((f, j) => <div key={j}><dt className="font-bold">{t(f.q)}</dt><dd className="text-white/80">{t(f.a)}</dd></div>)}
                            </dl>
                          </details>
                        ) : null}
                        {s.video && <ExplainerVideo src={s.video} label={t(s.title)} onOpenChange={setPaused} />}
                        {s.cta && <p className="explainer-cta-line"><Rich text={t(s.cta)} /></p>}
                        {s.action?.to && (() => { const visual = s.icon ? EXPLAINER_ICONS[s.icon] : null; const Icon = visual?.Icon; return <div className="flex justify-center pt-1"><button type="button" className={cn('explainer-action inline-flex h-11 items-center gap-2 rounded-full px-6 text-base font-bold', visual ? 'text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),0_3px_0_rgba(0,0,0,.25)] [text-shadow:0_1px_1px_rgba(0,0,0,.35)] active:translate-y-px' : 'btn-green-3d')} style={visual ? { background: visual.color } : undefined} onClick={() => { if (swipedRef.current) return; const to = s.action!.to!; onDone(); navigate(to); }}>{Icon && <Icon className="h-5 w-5 shrink-0" aria-hidden />}{t(s.action.label)}</button></div>; })()}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
              {total > 1 && (
                <div className="explainer-nav" dir="rtl">
                  <button type="button" className="explainer-arrow" onClick={() => go(pos - 1)} aria-label={EXPLAINER_BUTTONS.prev}><ChevronRight className="h-4 w-4" /></button>
                  <div className="explainer-lines" role="tablist" aria-label="שלבים">
                    {tutorial.slides.map((_, k) => <button key={k} type="button" role="tab" aria-selected={k === current} aria-label={`שלב ${k + 1}`} data-on={k === current ? '' : undefined} onClick={() => go(k)}><span /></button>)}
                  </div>
                  <button type="button" className="explainer-arrow" onClick={() => go(pos + 1)} aria-label={EXPLAINER_BUTTONS.next}><ChevronLeft className="h-4 w-4" /></button>
                </div>
              )}
              <button type="button" onClick={onNever} className="explainer-got-it">{t(EXPLAINER_BUTTONS.never)}</button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Manual help stays available even when automatic guides are dismissed. */
export function HelpHint({ tutorial, path, className }: { tutorial?: Tutorial | null; path?: string; className?: string }) {
  const st = useTutorialState();
  const t = tutorial ?? (path ? tutorialForPath(path, typeof window === 'undefined' ? '' : window.location.search) ?? { id: `page:${path}`, title: 'עזרה', slides: [{ icon: 'guide' as const, title: 'הפעולות במסך', body: 'פותחים פריט לצפייה בפרטים. עריכה ושמירה זמינות דרך הפעולות המוצגות לצד הפריט.' }] } : null);
  if (!t) return null;
  // Explicitly suppressed guides stay clickable, only the icon fades to a lighter gray.
  const suppressed = st.dismissed.includes(t.id);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`מדריך: ${t.title}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); import('@/lib/tutorials').then((m) => m.openTutorial(t)); }}
      className={cn(
        'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
        suppressed
          ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
          : 'text-primary/70 hover:bg-primary/10 hover:text-primary',
        className,
      )}
    >
      <HelpCircle className="h-3.5 w-3.5" />
    </Button>
  );
}
