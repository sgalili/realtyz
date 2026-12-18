import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useExplainerGender } from '@/hooks/useExplainerGender';
import { APP_TOUR_EVENT } from '@/lib/appWalkthrough';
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
  slides.push({ icon: 'auto', medallion: 'pointing', title: 'ואני תמיד כאן', body: 'בכל מסך יש סימן שאלה שפותח את ההסבר מחדש, ואני בתפריט הצדדי לכל בקשה.', cta: 'יאללה, לעבודה.', celebrate: true });
  return { id: 'tour:app', title: 'סיור במערכת', slides };
}

export function AppTour() {
  const { user } = useAuth();
  const gender = useExplainerGender(user?.id);
  const [tour, setTour] = useState<Tutorial | null>(null);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const start = () => {
      if (!user) return;
      // The side menu is still open when the button is pressed: only the screens this user really has enter the tour.
      const menus = Array.from(document.querySelectorAll<HTMLElement>('[data-walkthrough-path]'))
        .map((el) => ({ path: el.dataset.walkthroughPath ?? '', title: el.dataset.walkthroughTitle ?? el.textContent ?? '' }));
      window.dispatchEvent(new Event('realtyz:walkthrough-active'));
      setIndex(0);
      setTour(buildAppTour(menus));
    };
    window.addEventListener(APP_TOUR_EVENT, start);
    return () => window.removeEventListener(APP_TOUR_EVENT, start);
  }, [user]);
  if (!tour) return null;
  const close = () => setTour(null);
  return <ExplainerCard tutorial={tour} index={index} onIndex={setIndex} gender={gender} onDone={close} onNever={close} />;
}
