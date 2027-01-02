// Contextual tutorials: content registry + per-user acknowledgement/dismissal state.
// "seen" records acknowledgement only; automatic guides repeat until dismissed.
// Manual help always remains available and never changes suppression.
import { useSyncExternalStore } from 'react';
import type { Gendered } from '@/lib/explainerText';

export type TutorialIcon =
  | 'guide' | 'board' | 'tasks' | 'dashboard' | 'campaigns' | 'distribution'
  | 'leads' | 'users' | 'properties' | 'ads' | 'commissions' | 'inbox'
  | 'groups' | 'deal' | 'affiliate' | 'activity' | 'developer' | 'wallet'
  | 'profile' | 'owner' | 'rewards' | 'clients' | 'signatures' | 'invite' | 'share'
  | 'monitoring' | 'auto' | 'semi' | 'alert' | 'whatsapp' | 'facebook';

export type TutorialSlide = {
  icon: TutorialIcon;
  title: Gendered;
  body: Gendered;
  bullets?: Gendered[];
  /** CSS selector of the element to spotlight while this step is open. */
  target?: string;
  /** Short silent phone clip of the flow (webm or mp4 under /tutorials/). */
  video?: string;
  /** Questions and answers, only where they truly prevent questions. */
  faq?: { q: Gendered; a: Gendered }[];
  /** The medallion: a Rita pose, or 'icon' for the screen's own icon. Unset rotates between them. */
  medallion?: 'icon' | 'pointing' | 'avatar' | 'client' | 'day' | 'groups' | 'inquiries' | 'intro' | 'properties' | 'signature';
  /** A short, quiet closing line that invites action (last step, or the only step). */
  cta?: Gendered;
  /** A celebration moment (confetti and Rita cheering). */
  celebrate?: boolean;
  /** The green call to action: opens a page (to), or just closes so the user can start right here. */
  action?: { label: Gendered; to?: string };
  /** The help screen: tour, questions, calculators and guides by topic, in place of the body's buttons. */
  hub?: boolean;
};
export type Tutorial = { id: string; title: string; slides: TutorialSlide[] };

const g = (m: string, f: string): Gendered => ({ m, f });

const TASKS: Tutorial = { id: 'page:/command-center', title: 'מטלות', slides: [
  { icon: 'tasks', title: 'אף לקוח לא נופל בין הכיסאות', body: 'כל סיור, שיחה חוזרת ומעקב מחכים לך כאן, בסדר הנכון. ריטה אפילו מוסיפה לבד מטלות מתוך השיחות שלך. פחות לזכור, יותר עסקאות.', cta: 'פותחים את הבוקר כאן, ואף מעקב לא נשכח.' },
  { icon: 'tasks', title: 'פלוס אחד, וזה בפנים', body: 'סיור, משימה, תזכורת או הערה נוספים בשנייה. בסיור הלקוח גם מקבל בוואטסאפ בקשה לאשר את המועד.' },
  { icon: 'tasks', title: 'סיימת? וי, והלאה', body: 'מסמנים בוצע והמטלה עוברת להושלמו. רואים בדיוק מה עוד נשאר להיום.', celebrate: true },
]};

export const TUTORIALS: Record<string, Tutorial> = {
  'page:/dashboard': { id: 'page:/dashboard', title: 'לוח בקרה', slides: [
    { icon: 'dashboard', medallion: 'intro', title: g('ברוך הבא, המשרד שלך התעורר', 'ברוכה הבאה, המשרד שלך התעורר'), body: 'אני ריטה. אני עונה ללקוחות, מקשיבה לקבוצות ומזכירה לך כל מעקב, כדי שתסגרו יותר עסקאות בפחות שעות.' },
    { icon: 'dashboard', target: '.dashboard-hero', title: 'כל המשרד במבט אחד', body: 'לקוחות, נכסים, פניות ועסקאות מתעדכנים כאן בזמן אמת. רואים מיד איפה הכסף מחכה, ולחיצה על מספר לוקחת ישר לשם.' },
    { icon: 'whatsapp', title: 'הצעד שמדליק הכול', body: 'מחברים את הוואטסאפ האישי שלך, וכל הכלים מתחילים לעבוד בשבילך: קמפיינים, מענה אוטומטי וניטור קבוצות.', action: { label: 'לחיבור הוואטסאפ', to: '/campaigns?tab=broadcast&channel=whatsapp&wa=personal' } },
  ]},
  'page:/clients': { id: 'page:/clients', title: 'לקוחות', slides: [
    { icon: 'clients', title: 'ארבעה סוגי לקוחות, תמונה אחת', body: 'כל לקוח שייך לסוג אחד או יותר: מוכר, קונה, משכיר או שוכר. כל סוג בלשונית שלו עם מונה, כדי שתדע בדיוק מי מחכה לך.', cta: 'מתחילים מהלקוח הכי חם שלך.' },
    { icon: 'properties', title: 'מוכרים', body: 'בעלי נכס שרוצים למכור. הנכס שלהם נכנס אוטומטית לנכסים למכירה, וריטה מחפשת לו קונים מתאימים מהרשימה שלך.' },
    { icon: 'users', title: 'קונים', body: 'מחפשים נכס לקנייה. רושמים עיר, חדרים ותקציב, וריטה מציגה להם נכסים מתאימים ומציעה לשלוח אותם בוואטסאפ.' },
    { icon: 'properties', title: 'משכירים', body: 'בעלי נכס שרוצים להשכיר. הנכס שלהם נכנס לנכסים להשכרה, וריטה מתאימה לו שוכרים.' },
    { icon: 'users', title: 'שוכרים', body: 'מחפשים דירה לשכירות. לפי האזור והתקציב ריטה מוצאת להם נכסים, גם מתוך נכסים שמצאת ביד2.' },
    { icon: 'clients', title: 'לקוח חדש בעשר שניות', body: 'מוסיפים לקוח ידנית או מייבאים רשימה שלמה, ובוחרים לו סוג. לחיצה ארוכה מסמנת כמה לקוחות יחד לפעולה אחת.' },
  ]},
  'page:/lead-crm': { id: 'page:/lead-crm', title: 'כרטיס לקוח', slides: [
    { icon: 'clients', medallion: 'client', title: 'הלקוח, מכל הכיוונים', body: 'שיחות, נכסים מתאימים, סיורים, חתימות ומטלות, הכול בכרטיס אחד. לא מחפשים כלום, רק מתקדמים לעסקה.', cta: 'כל צעד מכאן מקרב את העסקה.' },
    { icon: 'whatsapp', title: 'ריטה קוראת בשבילך', body: 'סריקת וואטסאפ קוראת את כל השיחה עם הלקוח, מסכמת אותה ומוציאה ממנה את מה שהבטחת לעשות. שום דבר לא נשלח ללקוח.' },
    { icon: 'auto', title: 'מי עונה ללקוח?', body: 'התראה בלבד, **[semi]חצי אוטומטי** עם טיוטה שמחכה לאישורך, או **[auto]אוטומטי** שבו ריטה עונה לבד, בשמך או בשמה.' },
    { icon: 'signatures', medallion: 'signature', title: 'מסיור ועד חתימה', body: 'קובעים סיור והלקוח מאשר בוואטסאפ. שולחים הסכם והוא חותם באצבע מהטלפון. בלי נייר ובלי לרדוף.' },
  ]},
  'page:/whatsapp-scan': { id: 'page:/whatsapp-scan', title: 'סריקה גורפת', slides: [
    { icon: 'whatsapp', title: 'כל הוואטסאפ שלך, בסריקה אחת', body: 'ריטה עוברת על השיחות עם כל הלקוחות ומוציאה הזדמנויות שפספסת: מי ביקש סיור, למי הבטחת לחזור ומי מחכה להצעה.', cta: 'סריקה אחת, וחוזרים ללקוחות ששכחת.' },
    { icon: 'tasks', title: 'מאשרים, והיום מסודר', body: 'כל הצעה שמאשרים נכנסת ל**[tasks]מטלות**. שום הודעה לא נשלחת ללקוחות.' },
  ]},
  'page:/monitoring': { id: 'page:/monitoring', title: 'ניטור והתערבות בקבוצות', slides: [
    { icon: 'monitoring', medallion: 'groups', title: 'הלקוח הבא כבר כתב בקבוצה', body: 'ריטה מקשיבה לקבוצות שלך בוואטסאפ ובפייסבוק, 24 שעות ביממה, ומתריעה ברגע שמישהו מחפש בדיוק מה שיש לך. אתה מגיע ראשון.', cta: 'כותבים מה מחפשים, וריטה כבר מקשיבה.' },
    { icon: 'monitoring', title: 'כותבים כמו לחבר', body: 'למשל "דירת 4 חדרים בחיפה עד 2 מיליון". ריטה מבינה את הכוונה ובוחרת את הקבוצות שבהן להקשיב.' },
    { icon: 'semi', title: 'ריטה יכולה גם לענות', body: 'התראה בלבד, טיוטה לאישורך, או ריטה שפונה בפרטי ומנהלת את השיחה עד הסוף. חברי הקבוצה לא רואים כלום.' },
  ]},
  'page:/campaigns?channel=whatsapp&wa!=official': { id: 'page:/campaigns?channel=whatsapp&wa!=official', title: 'קמפיין הוואטסאפ שלי', slides: [
    { icon: 'whatsapp', title: 'מאות לקוחות, מהמספר שלך', body: 'קמפיין שיוצא לאנשי קשר, לקבוצות ולסטורי ישר מהוואטסאפ האישי שלך. ההודעה נראית אישית, ולכן עונים לה.', cta: 'הקמפיין הראשון שלך במרחק כמה לחיצות.' },
    { icon: 'users', title: 'בוחרים, מסמנים, שולחים', body: 'למי שולחים, מה שולחים (נכס, הודעה חופשית או הודעה מוקלטת של ריטה), ושליחה בקצב בטוח ששומר על המספר.' },
    { icon: 'auto', title: 'ענו לך? ריטה כבר על זה', body: 'כל תשובה מגיעה עם טיוטה מוכנה (**[semi]חצי אוטומטי**), או שריטה עונה לבד (**[auto]אוטומטי**). אתה רואה הכול בזמן אמת: נשלחו, נקראו וענו.' },
  ]},
  'page:/campaigns': { id: 'page:/campaigns', title: 'קמפיינים', slides: [
    { icon: 'campaigns', title: 'הנכס שלך, בכל מקום', body: 'פייסבוק, אינסטגרם, וואטסאפ, מסרונים, אימייל, הודעות מוקלטות ושיחות של ריטה. ריטה כותבת, אתם מאשרים, והנכס מגיע לכולם.', cta: 'בוחרים ערוץ, וריטה כותבת את השאר.' },
    { icon: 'whatsapp', title: 'הכי חזק: הוואטסאפ שלי', body: 'קמפיין מהמספר שלך מקבל הכי הרבה תשובות. מתחילים ממנו.', action: { label: 'לקמפיין הוואטסאפ שלי', to: '/campaigns?channel=whatsapp' } },
    { icon: 'monitoring', title: 'ריטה בקבוצות שלך', body: '**ניטור והתערבות בקבוצות** מוצא לקוחות שמחפשים בדיוק את מה שיש לך, עוד לפני כולם.' },
  ]},
  'page:/properties': { id: 'page:/properties', title: 'נכסים', slides: [
    { icon: 'properties', medallion: 'properties', title: 'כל הנכסים, בשלוש קבוצות', body: 'נכסים למכירה, נכסים להשכרה ונכסים שמצאתי. כל קבוצה עם מונה משלה, וכל נכס מוכן לשיווק ולהתאמה ללקוחות.', cta: 'כל נכס כאן הוא קמפיין שמחכה לצאת.' },
    { icon: 'properties', title: 'נכסים למכירה', body: 'הנכסים של המוכרים שלך. מכאן יוצאים לקמפיין, שולחים לקונים מתאימים ומשתפים עם שותפים.' },
    { icon: 'properties', title: 'נכסים להשכרה', body: 'הנכסים של המשכירים שלך. ריטה מתאימה להם שוכרים ומפרסמת אותם בלחיצה.' },
    { icon: 'ads', title: 'נכסים שמצאתי', body: 'מודעות מיד2 של בעלים או משרדים אחרים, שמצאת או שריטה מצאה בשביל הקונים והשוכרים שלך. אפשר לשייך כל אחת ללקוח.' },
    { icon: 'commissions', title: 'נכס חדש בדקה', body: 'מייבאים מיד2 או מוסיפים ידנית, משלימים מחיר, והנכס מוכן לפרסום.' },
  ]},
  'page:/command-center': TASKS,
  'page:/signatures': { id: 'page:/signatures', title: 'חתימות', slides: [
    { icon: 'signatures', medallion: 'signature', title: 'חתימה תוך דקה', body: 'הסכם תיווך, הזמנת שירות או כל מסמך: הלקוח חותם באצבע מהטלפון, בלי פגישה ובלי מדפסת. העסקה לא מתקררת.', cta: 'ההסכם הבא שלך חתום עוד היום.' },
    { icon: 'signatures', title: 'שולחים, והוא חותם', body: 'הלקוח מקבל קישור אישי בוואטסאפ. לא צריך להתקין כלום, והמסמך החתום נשמר אצלך.' },
  ]},
  'page:/inbox': { id: 'page:/inbox', title: 'צ׳אטים', slides: [
    { icon: 'inbox', title: 'כל השיחות, תיבה אחת', body: 'לקוחות, שותפים וקהילת המתווכים במקום אחד, עם הטיוטות של ריטה מוכנות לשליחה. עונים מהר יותר, וסוגרים מהר יותר.', cta: 'תשובה מהירה היא חצי עסקה.' },
  ]},
  'page:/deal-room': { id: 'page:/deal-room', title: 'עסקאות', slides: [
    { icon: 'deal', title: 'כל עסקה, צעד לפני', body: 'רואים כל עסקה בשלב שלה, ממשא ומתן ועד חתימה. גוררים לשלב הבא ויודעים בדיוק איפה הכסף שלך עומד.', cta: 'מזיזים עסקה אחת קדימה, עוד היום.' },
  ]},
  'page:/affiliate-network': { id: 'page:/affiliate-network', title: 'שיווק שותפים', slides: [
    { icon: 'affiliate', title: 'כל שיתוף יכול להכניס כסף', body: 'בוחרים נכס ולוחצים על **העתקת קישור אישי**. משתפים בוואטסאפ, וכל פנייה שמגיעה דרכך נרשמת, והתגמול נכנס **בארנק**.', cta: 'נכס אחד, קישור אחד, ותגמול בדרך.' },
  ]},
  'page:/invite': { id: 'page:/invite', title: 'הזמן חברים', slides: [
    { icon: 'invite', title: 'מזמינים חבר, ושניכם מרוויחים', body: 'שולחים לחבר את הקישור האישי. כשהוא מצטרף, שניכם מקבלים קרדיטים לארנק.', cta: 'חבר אחד שמצטרף, ושניכם מרוויחים.' },
  ]},
  'page:/social-connect': { id: 'page:/social-connect', title: 'חיבורים', slides: [
    { icon: 'whatsapp', title: 'דקה אחת, וכל הכלים נפתחים', body: 'מחברים את הוואטסאפ האישי שלך, וריטה יכולה לשלוח קמפיינים, לענות ללקוחות ולהקשיב לקבוצות. בלי להחליף מספר ובלי טלפון נוסף.', cta: 'דקה אחת עכשיו, שעות שנחסכות כל שבוע.' },
    { icon: 'whatsapp', title: 'קוד אחד בטלפון', body: 'בוואטסאפ בטלפון: מכשירים מקושרים, קישור עם מספר טלפון, ומקלידים את הקוד שמופיע כאן.', faq: [{ q: 'פג תוקף הקוד?', a: 'מפיקים קוד חדש בלחיצה.' }] },
    { icon: 'facebook', title: 'גם פייסבוק', body: 'מחברים את הדף והקבוצות, וקמפיינים יוצאים אליהם ישירות.', celebrate: true },
  ]},
  'page:/wallet': { id: 'page:/wallet', title: 'ארנק', slides: [
    { icon: 'wallet', title: 'משלמים רק על מה שעובד', body: 'בלי מנוי ובלי התחייבות. כל יום מחכים לך 5 קרדיטים מתנה, ורואים בדיוק על מה כל קרדיט הלך.', cta: 'הקרדיטים של היום כבר מחכים לך.' },
  ]},
  'page:/profile': { id: 'page:/profile', title: 'פרופיל', slides: [
    { icon: 'profile', title: 'הכרטיס שלך מול הלקוחות', body: 'תמונה, משרד ותחומי פעילות. ככה ריטה מציגה אותך, וככה לקוחות ושותפים סומכים עליך.', cta: 'פרופיל מלא מביא יותר אמון ויותר פניות.' },
    { icon: 'profile', title: 'ההסברים תמיד כאן', body: 'סימן השאלה בכל מסך פותח את ההסבר מחדש, מתי שרוצים.' },
  ]},
  'page:/public-listings': { id: 'page:/public-listings', title: 'לוח השותפים של המדינה', slides: [
    { icon: 'board', title: 'כל הנכסים של השותפים, פתוחים לך', body: 'נכסים ממתווכים בכל הארץ, מוכנים לשיתוף. מוצאים נכס לקונה שלך ומרוויחים יחד עם השותף.', cta: 'הנכס לקונה שלך אולי כבר כאן.' },
  ]},
  'page:/my-ads': { id: 'page:/my-ads', title: 'המודעות שלי', slides: [
    { icon: 'ads', title: 'המודעות שלך עובדות', body: 'כל המודעות שלך במקום אחד, עם צפיות ופניות. מעדכנים בלחיצה ורואים מה מביא לקוחות.', cta: 'מודעה מעודכנת מביאה יותר פניות.' },
  ]},
  'page:/developer-dashboard': { id: 'page:/developer-dashboard', title: 'הפרויקטים שלי', slides: [
    { icon: 'developer', title: 'הפרויקט שלך, מוכן למכירה', body: 'כל הפרויקטים והיחידות במקום אחד. מייבאים מעמוד היזם ביד2, והמתווכים מקבלים הכול מוכן לשיווק.', cta: 'פרויקט מעודכן נמכר מהר יותר.' },
  ]},
  'page:/owner/properties': { id: 'page:/owner/properties', title: 'הנכסים שלי', slides: [
    { icon: 'owner', title: 'הנכס שלך, בידיים טובות', body: 'רואים צפיות ופניות לנכס בזמן אמת, ומעדכנים פרטים וזמינות בלחיצה.', cta: 'כל נכס כאן הוא קמפיין שמחכה לצאת.' },
  ]},
};

/** The built-in content, kept so the super admin can always restore a guide to its original. */
export const DEFAULT_TUTORIALS: Record<string, Tutorial> = JSON.parse(JSON.stringify(TUTORIALS));
export type TutorialOverrides = Record<string, { title?: string; slides?: TutorialSlide[] }>;

/** Applies the super admin's saved edits over the built-in guides (a missing entry keeps the default). */
export function applyTutorialOverrides(overrides: TutorialOverrides | null | undefined) {
  for (const id of Object.keys(TUTORIALS)) if (!DEFAULT_TUTORIALS[id]) delete TUTORIALS[id];
  for (const [id, base] of Object.entries(DEFAULT_TUTORIALS)) TUTORIALS[id] = JSON.parse(JSON.stringify(base));
  for (const [id, o] of Object.entries(overrides ?? {})) {
    if (!o || !id.startsWith('page:')) continue;
    const base = TUTORIALS[id] ?? { id, title: o.title ?? id.slice(5), slides: [] };
    const slides = Array.isArray(o.slides) && o.slides.length ? o.slides.filter(sl => sl && sl.title && sl.body) : base.slides;
    TUTORIALS[id] = { ...base, title: o.title?.trim() || base.title, slides };
  }
}

/** Menu-item tutorials reuse page tutorials by URL. */
/** A key may carry query conditions after "?": k=v must match, k!=v must not. */
const searchMatches = (cond: string, search: string) => {
  const q = new URLSearchParams(search);
  return cond.split('&').every((part) => {
    const neg = part.includes('!=');
    const [k, v] = part.split(neg ? '!=' : '=');
    return neg ? q.get(k) !== v : q.get(k) === v;
  });
};

export const tutorialForPath = (path: string, search = ''): Tutorial | null => {
  const aliases: Record<string, string> = {
    '/': '/public-listings',
    '/partner/chats': '/inbox',
    '/communication': '/inbox',
    '/posts': '/campaigns',
    '/developers': '/developer-dashboard',
  };
  path = aliases[path] ?? path;
  const key = Object.keys(TUTORIALS).filter((k) => k.startsWith('page:')).sort((a, b) => b.length - a.length)
    .find((k) => {
      const [p, cond] = k.slice(5).split('?');
      if (cond && !searchMatches(cond, search)) return false;
      return path === p || path.startsWith(`${p}/`);
    });
  return key ? TUTORIALS[key] : null;
};

type State = { seen: string[]; dismissed: string[] };
const KEY = 'realtyz-tutorials:v1';
let uid = 'anon';
let state: State = { seen: [], dismissed: [] };
const listeners = new Set<() => void>();
const load = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(`${KEY}:${uid}`) ?? '') as Partial<State>;
    state = { seen: Array.isArray(parsed.seen) ? parsed.seen : [], dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : [] };
  } catch { state = { seen: [], dismissed: [] }; }
};
const save = () => { try { localStorage.setItem(`${KEY}:${uid}`, JSON.stringify(state)); } catch { /* ignore */ } listeners.forEach((l) => l()); };

/** Seen pages still open on later visits; only explicit dismissal suppresses them. */
export const shouldAutoOpenTutorial = (state: State, id: string) => !state.dismissed.includes(id);

export const tutorialStore = {
  setUser(id: string | null | undefined) { const n = id ?? 'anon'; if (n !== uid) { uid = n; load(); listeners.forEach((l) => l()); } },
  markSeen(id: string) { if (!state.seen.includes(id)) { state = { ...state, seen: [...state.seen, id] }; save(); } },
  dismiss(id: string) { state = { seen: [...new Set([...state.seen, id])], dismissed: [...new Set([...state.dismissed, id])] }; save(); },
  restoreAll(resetSeen = false) { state = { seen: resetSeen ? [] : state.seen, dismissed: [] }; save(); },
  subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); },
  get: () => state,
};
load();

export function useTutorialState() {
  return useSyncExternalStore(tutorialStore.subscribe, tutorialStore.get, tutorialStore.get);
}

// Open requests from ❓ buttons anywhere in the app are always manual.
type Opener = (t: Tutorial) => void;
let opener: Opener | null = null;
export const registerTutorialOpener = (fn: Opener | null) => { opener = fn; };
export const openTutorial = (t: Tutorial) => opener?.(t);
