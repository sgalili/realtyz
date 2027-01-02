import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useExplainerGender } from '@/hooks/useExplainerGender';
import { APP_TOUR_EVENT, appTourSeenKey } from '@/lib/appWalkthrough';
import { tutorialForPath, type Tutorial, type TutorialSlide } from '@/lib/tutorials';
import { ExplainerCard } from './TutorialHost';

/**
 * The general tour from the side menu ("הדרכה"): the same explainer cards as every page, one slide per
 * screen the user can open, each telling why the screen helps and with a green button that goes there.
 */
export function buildAppTour(menus: { path: string; title: string }[]): Tutorial {
  const slides: TutorialSlide[] = [{
    icon: 'dashboard', medallion: 'intro',
    title: { m: 'בוא נראה מה המשרד שלך יכול', f: 'בואי נראה מה המשרד שלך יכול' },
    body: 'סיבוב קצר בכל המסכים: מה כל אחד עושה בשבילך, ואיך הוא חוסך לך שעות בשבוע. בכל שלב אפשר לקפוץ ישר למסך.',
  }];
  const seen = new Set<string>();
  for (const menu of menus) {
    const guide = tutorialForPath(menu.path);
    const first = guide?.slides[0];
    if (!guide || !first || seen.has(guide.id)) continue;
    seen.add(guide.id);
    const name = menu.title.trim() || guide.title;
    slides.push({ ...first, target: undefined, faq: undefined, celebrate: undefined, cta: undefined, action: { label: `ל${name}`, to: menu.path } });
  }
  // Connecting personal WhatsApp switches on campaigns, auto replies and group listening: the one step not to miss.
  if (!seen.has(tutorialForPath('/social-connect')?.id ?? '')) {
    slides.splice(1, 0, { icon: 'whatsapp', title: 'הצעד שמדליק הכול', body: 'מחברים את הוואטסאפ האישי שלך בדקה, וכל הכלים מתחילים לעבוד בשבילך: קמפיינים, מענה אוטומטי וניטור קבוצות. בלי להחליף מספר.', action: { label: 'לחיבור הוואטסאפ', to: '/campaigns?tab=broadcast&channel=whatsapp&wa=personal' } });
  }
  // The knowledge center right after the opening, so a broker looking for an answer does not walk the whole tour.
  slides.splice(slides[1]?.icon === 'whatsapp' ? 2 : 1, 0, { icon: 'guide', medallion: 'icon', title: 'מרכז הידע למתווכים', body: 'יותר ממאה מדריכים מעשיים בחמישה נושאים: לקוחות ומכירה, שיווק נכסים, חוזים ורגולציה, מיסוי ומימון, וניהול משרד. עם חיפוש ומחשבונים חינמיים.', action: { label: 'למרכז הידע', to: '/learn' } });
  slides.push({ icon: 'auto', medallion: 'pointing', title: 'ואני תמיד כאן', body: 'בכל מסך יש סימן שאלה שפותח את ההסבר מחדש, ואני בתפריט הצדדי לכל בקשה.', cta: 'יאללה, לעבודה.', celebrate: true });
  return { id: 'tour:app', title: 'סיור במערכת', slides };
}

export function AppTour() {
  const { user } = useAuth();
  const gender = useExplainerGender(user?.id);
  const [tour, setTour] = useState<Tutorial | null>(null);
  const [index, setIndex] = useState(0);
  const navigate = useNavigate();
  // The first-login tour ends on the broker's home screen: all clients, on the properties tab.
  const landing = useRef<string | null>(null);
  useEffect(() => {
    const start = (event: Event) => {
      if (!user) return;
      // The side menu is still open when the button is pressed: only the screens this user really has enter the tour.
      // The automatic first-login tour sends the menu items itself, since a closed phone menu is not on the page.
      const detail = (event as CustomEvent<{ menus?: { path: string; title: string }[]; landing?: string }>).detail;
      const sent = detail?.menus;
      landing.current = detail?.landing ?? null;
      const menus = sent?.length ? sent : Array.from(document.querySelectorAll<HTMLElement>('[data-walkthrough-path]'))
        .map((el) => ({ path: el.dataset.walkthroughPath ?? '', title: el.dataset.walkthroughTitle ?? el.textContent ?? '' }));
      window.dispatchEvent(new Event('realtyz:walkthrough-active'));
      setIndex(0);
      setTour(buildAppTour(menus));
    };
    window.addEventListener(APP_TOUR_EVENT, start);
    return () => window.removeEventListener(APP_TOUR_EVENT, start);
  }, [user]);
  if (!tour) return null;
  // The X, a tap outside the card or Escape only close it: the automatic tour comes back on the next entry.
  const close = () => { setTour(null); const to = landing.current; landing.current = null; if (to) navigate(to); };
  // "הבנתי" closes it for good for this user.
  const never = () => {
    if (user) { try { window.localStorage.setItem(appTourSeenKey(user.id), '1'); } catch { /* storage blocked: it may show again */ } }
    close();
    toast('הסיור לא יוצג שוב. אפשר לפתוח אותו בכל עת מסימן השאלה האדום בתפריט הצדדי');
  };
  return <ExplainerCard tutorial={tour} index={index} onIndex={setIndex} gender={gender} onDone={close} onNever={never} closeOnBackdrop />;
}
