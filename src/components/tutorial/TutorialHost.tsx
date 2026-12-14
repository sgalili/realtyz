import { useWalkthrough } from '@/lib/appWalkthrough';
import { useAppMode } from '@/hooks/useAppMode';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from '@/lib/router-compat';
import { ChevronRight, HelpCircle } from 'lucide-react';
import { useUserRole } from '@/hooks/useUserRole';
import { useAuth } from '@/hooks/useAuth';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { SpotlightOverlay, useTargetRect } from '@/components/explainer/SpotlightOverlay';
import { ExplainerMedallion, ritaPoseFor } from '@/components/explainer/explainerVisuals';
import { ExplainerVideo } from '@/components/explainer/ExplainerVideo';
import '@/components/explainer/explainer.css';
import { useExplainerGender } from '@/hooks/useExplainerGender';
import { EXPLAINER_BUTTONS, genderText, type ExplainerGender, type Gendered } from '@/lib/explainerText';
import { celebrate } from '@/lib/celebrate';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  registerTutorialOpener, shouldAutoOpenTutorial, tutorialForPath, tutorialStore,
  useTutorialState, type Tutorial,
} from '@/lib/tutorials';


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
  const { pathname } = useLocation();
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
    const entryKey = `${user.id}:${pathname}`;
    if (autoEntryRef.current === entryKey) return;
    autoEntryRef.current = entryKey;
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    const t = tutorialForPath(pathname);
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
  }, [pathname, user?.id, st, role.loading, role.error, walkthrough, isPartnerMode]);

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
  const never = () => { tutorialStore.dismiss(tut.id); close(); };
  return <ExplainerCard tutorial={tut} index={i} onIndex={setI} gender={gender} onDone={gotIt} onNever={never} />;
}

/** VIP explainer: spotlight on the element, a black and gold card, a medallion that changes per step, an optional clip and Q&A. */
export function ExplainerCard({ tutorial, index, onIndex, gender, onDone, onNever }: {
  tutorial: Tutorial; index: number; onIndex: (i: number) => void; gender: ExplainerGender; onDone: () => void; onNever: () => void;
}) {
  const slide = tutorial.slides[index];
  const total = tutorial.slides.length;
  const last = index === total - 1;
  const rect = useTargetRect(slide.target);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const t = (text: Gendered) => genderText(text, gender);
  useEffect(() => { if (slide.celebrate) celebrate(900, 'gold'); }, [slide.celebrate, index]);
  // Rita on the first step, then the screen icon and Rita's other poses take turns.
  const medallion = slide.medallion ?? (index % 2 === 1 ? 'icon' : ritaPoseFor(index / 2 + tutorial.id.length));
  // The card sits in the half of the screen away from the spotlighted element.
  const viewport = typeof window !== 'undefined' ? window.innerHeight : 800;
  const placement = !rect ? 'items-center' : rect.y + rect.h / 2 < viewport / 2 ? 'items-end pb-6' : 'items-start pt-6';
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => { if (!o) onDone(); }}>
      <DialogPrimitive.Portal>
        <SpotlightOverlay rect={rect} />
        <DialogPrimitive.Content
          dir="rtl"
          aria-describedby="explainer-body"
          className={cn('explainer-root fixed inset-0 z-[91] flex justify-center px-4 outline-none', placement)}
          onPointerDownOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => { e.preventDefault(); primaryRef.current?.focus(); }}
        >
          <div key={tutorial.id} className="explainer-card mt-12 w-full max-w-[360px]">
            <ExplainerMedallion key={index} {...(medallion === 'icon' ? { icon: slide.icon } : { pose: medallion })} />
            <div className="explainer-card-inner">
              <div key={index} className="explainer-step relative z-10 max-h-[60dvh] space-y-3 overflow-y-auto overscroll-contain pe-1">
                <div>
                  <DialogPrimitive.Title className="explainer-title">{t(slide.title).replace(/\*\*/g, '')}</DialogPrimitive.Title>
                  <div aria-hidden className="explainer-rule" />
                </div>
                <DialogPrimitive.Description id="explainer-body" className="text-center text-[17px] leading-relaxed text-white"><Rich text={t(slide.body)} /></DialogPrimitive.Description>
                {slide.bullets && (
                  <ul className="space-y-1.5">
                    {slide.bullets.map((b, k) => <li key={k} className="flex gap-2.5 text-base leading-relaxed text-white/90"><span aria-hidden className="explainer-bullet" /><span><Rich text={t(b)} /></span></li>)}
                  </ul>
                )}
                {slide.faq?.length ? (
                  <details className="rounded-xl border border-white/10 bg-white/[.03] px-3 py-2">
                    <summary className="cursor-pointer text-sm font-bold text-white">{EXPLAINER_BUTTONS.faq}</summary>
                    <dl className="mt-2 space-y-2 text-sm">
                      {slide.faq.map((f, k) => <div key={k}><dt className="font-bold">{t(f.q)}</dt><dd className="text-white/80">{t(f.a)}</dd></div>)}
                    </dl>
                  </details>
                ) : null}
                {slide.video && <ExplainerVideo src={slide.video} label={t(slide.title)} />}
              </div>
              {total > 1 && <div aria-hidden className="explainer-dots relative z-10 mt-4">{tutorial.slides.map((_, k) => <span key={k} data-on={k === index ? '' : undefined} />)}</div>}
              <div className="relative z-10 mt-4 flex items-center gap-2">
                {index > 0 && <button type="button" className="explainer-ghost flex h-12 w-12 items-center justify-center rounded-xl" onClick={() => onIndex(index - 1)} aria-label={EXPLAINER_BUTTONS.prev}><ChevronRight className="h-5 w-5" /></button>}
                <button ref={primaryRef} type="button" className="explainer-cta h-12 flex-1 rounded-xl text-lg font-extrabold" onClick={() => (last ? onDone() : onIndex(index + 1))}>
                  {last ? EXPLAINER_BUTTONS.done : EXPLAINER_BUTTONS.next}
                </button>
              </div>
              <button type="button" onClick={onNever} className="relative z-10 mt-2 w-full py-1.5 text-sm text-white/65 underline-offset-4 hover:text-white hover:underline">{t(EXPLAINER_BUTTONS.never)}</button>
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
  const t = tutorial ?? (path ? tutorialForPath(path) ?? { id: `page:${path}`, title: 'עזרה', slides: [{ icon: 'guide' as const, title: 'הפעולות במסך', body: 'פותחים פריט לצפייה בפרטים. עריכה ושמירה זמינות דרך הפעולות המוצגות לצד הפריט.' }] } : null);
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
