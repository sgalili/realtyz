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
};
export type Tutorial = { id: string; title: string; slides: TutorialSlide[] };

export const TUTORIALS: Record<string, Tutorial> = {
  'page:/public-listings': { id: 'page:/public-listings', title: 'לוח השותפים של המדינה', slides: [
    { icon: 'board', title: 'כל הנכסים במקום אחד', body: 'מחפשים, מסננים ופותחים מודעה בכמה לחיצות. כל כרטיס מרכז את פרטי הנכס, המפרסם והפעולות הזמינות לך.', bullets: ['**חיפוש וסינון** למציאת נכס מדויק', '**שיתוף או יצירת קשר** ישירות מהמודעה'] },
  ]},
  'page:/command-center': { id: 'page:/command-center', title: 'מטלות', slides: [
    { video: '/tutorials/tasks-calendar.mp4', icon: 'tasks', title: 'היום שלך, מסודר', body: 'כל השיחות החוזרות, הסיורים והמעקבים מחכים לך ברשימה אחת ברורה.', bullets: ['**הוספת מטלה** עם מועד ומשימה מוגדרת', '**לחיצה על מטלה** פותחת את הפרטים והפעולה הבאה'] },
    { icon: 'activity', title: 'מטפלים ומסמנים שהסתיימה', body: 'מעדכנים את המטלה ברגע שהטיפול הסתיים, כדי לשמור על יום עבודה רצוף ופשוט.' },
  ]},
  'page:/dashboard': { id: 'page:/dashboard', title: 'לוח בקרה', slides: [
    { video: '/tutorials/dashboard.mp4', icon: 'dashboard', title: 'הפעילות שלך בזמן אמת', body: 'מקבלים תמונת מצב עדכנית של לידים, נכסים, פניות ועסקאות, בלי לאסוף נתונים ממסכים שונים.', bullets: ['**מגמות ופעילות** מוצגות בצורה ברורה', '**לחיצה על נתון** מובילה לפרטים הרלוונטיים'] },
    { icon: 'dashboard', target: '.dashboard-hero', title: 'המספרים של כל העמודים', body: 'מטלות, נכסים, קונים, צ׳אטים, קמפיינים וקרדיטים. אותם מספרים בדיוק כמו בתפריט, ולחיצה על קובייה פותחת את העמוד שלה.' },
    { icon: 'tasks', target: '[data-dashboard-section="workspace-task-summary"]', title: 'מטלות ומעקבים', body: 'כמה משימות להיום, לשבוע הקרוב, באיחור, ללא תאריך וכמה הושלמו. לחיצה פותחת את הרשימה המסוננת.' },
    { icon: 'properties', target: '[data-dashboard-section="kpis"]', title: 'מדדים מרכזיים', body: 'נכסים בטיפול, לידים חדשים, פגישות ועסקאות שנסגרו החודש מול היעד.' },
    { icon: 'activity', target: '[data-dashboard-section="activity-and-neighborhoods"]', title: 'פעילות נדל״ן ושכונות', body: 'פניות, סיורים וחוזים אחרונים, ואיפה מתרכזים הנכסים שלך.' },
    { icon: 'auto', target: '[data-dashboard-section="pending-listings"]', title: 'נכסים שזוהו אוטומטית', body: 'ריטה מזהה נכסים מתוך שיחות הוואטסאפ ומכינה אותם לאישור שלך. מאשרים, עורכים או מוחקים.' },
    { icon: 'clients', target: '[data-dashboard-section="match-progress"]', title: 'התאמות לידים ונכסים', body: 'לכל לקוח מחפש רואים כמה נכסים התאימו לו. לחיצה פותחת את כרטיס הלקוח עם ההתאמות.' },
    { icon: 'alert', target: '[data-dashboard-section="market-alerts"]', title: 'התראות שוק', body: 'רגעים שדורשים אותך עכשיו: בקשת הנחה, לקוח שמבקש סיור או מבקש לדבר איתך.', cta: 'פותחים כרטיסייה ומתחילים לעבוד' },
  ]},
  'page:/campaigns': { id: 'page:/campaigns', title: 'קמפיינים', slides: [
    { icon: 'campaigns', title: 'מהכנה ועד הפצה', body: 'בוחרים נכס, יוצרים תוכן ובודקים טיוטה לפני שליחה. ללא חיבור אפשר לשמור בממתין לפרסום; לאחר החיבור משחררים לפרסום או לתזמון באישור שלך.', bullets: ['**תזמון ושליחה** מהמסך שאתם כבר מכירים', '**מעקב אחרי סטטוס ההפצה** לכל יעד'] },
    { icon: 'distribution', title: 'ההפצה ממשיכה ברקע', body: 'נכסים שנוספו לתור נשמרים בו, ואפשר לחזור למסך ולראות את ההתקדמות והפעילות העדכנית.' },
  ]},
  'page:/clients': { id: 'page:/clients', title: 'לקוחות', slides: [
    { video: '/tutorials/client-card.mp4', icon: 'clients', title: 'כל הכלים בכרטיס הלקוח', body: 'פותחים לקוח ומקבלים סרגל כלים קבוע: חתימה דיגיטלית, סריקת וואטסאפ, מצב ריטה, איתור קונים ומטלה. לחיצה על כלי פותחת אותו מתחת לסרגל, ולחיצה נוספת סוגרת.', cta: 'פותחים לקוח ומנסים' },
  ]},
  'page:/lead-crm': { id: 'page:/lead-crm', title: 'לידים', slides: [
    { icon: 'users', title: 'מוסיפים ליד בכמה לחיצות', body: 'מוסיפים ליד ידנית או מייבאים רשימה, ואז מחפשים, מסננים ומעדכנים הכול ממקום אחד.', bullets: ['**ייבוא מקובץ** לרשימה קיימת', '**תגיות ושלבים** לניהול מסודר', '**בחירה מרובה** לפעולות משותפות'] },
  ]},
  'page:/properties': { id: 'page:/properties', title: 'נכסים', slides: [
    { icon: 'properties', title: 'מוסיפים נכס בקלות', body: 'מייבאים או מוסיפים נכס, בודקים את הפרטים ושומרים טיוטה. לפני פרסום משלימים ושומרים **מחירים ותגמולים**.' },
    { icon: 'commissions', title: 'קובעים תגמולים בצורה ברורה', body: 'פותחים את הנכס, מגדירים את המחירים הרצוי ושומרים. פותחים שורה לפרטים, תמונות ופעולות; עצירת הפצה דורשת אישור.' },
  ]},
  'page:/my-ads': { id: 'page:/my-ads', title: 'המודעות שלי', slides: [
    { icon: 'ads', title: 'פרסום ומעקב בלי מאמץ', body: 'כל המודעות שלך מרוכזות כאן. פותחים מודעה לצפייה בפרטים, מעדכנים אותה ורואים את הפעילות וההפצה שלה.', bullets: ['**צפיות, פניות ושיתופים** בתוך המודעה', '**פעולות פרסום והפצה** זמינות לכל מודעה'] },
  ]},
  'page:/inbox': { id: 'page:/inbox', title: 'צ׳אטים/קהילה', slides: [
    { icon: 'inbox', title: 'שיחות, קבוצות וקהילה', body: 'עוברים בין **צ׳אטים** ל**קהילה** כדי לנהל שיחות פרטיות, קבוצות וערוצים. החיפוש והמועדפים נשמרים בכל תצוגה.' },
    { icon: 'groups', title: 'מוסיפים אנשים ויוצרים קבוצה', body: '**הוספת משתמש** פותחת פעולה חדשה בצ׳אטים או בקהילה. יוצרים קבוצה, בוחרים משתתפים ומתחילים לשוחח בקלות.', bullets: ['**סימניית שיחה או הודעה** נשמרת במועדפים', '**חיפוש משתמשים** מזרז יצירת שיחה או קבוצה'] },
  ]},
  'page:/deal-room': { id: 'page:/deal-room', title: 'עסקאות', slides: [
    { icon: 'deal', title: 'מקדמים כל עסקה בביטחון', body: 'גוררים כל עסקה בין השלבים, פותחים אותה לצפייה בפרטים ומעדכנים את הפעולה הבאה עד לסגירה.', bullets: ['**רישום עמלה** בכרטיס העסקה', '**חתימה דיגיטלית** מהפעולות הזמינות'] },
  ]},
  'page:/affiliate-network': { id: 'page:/affiliate-network', title: 'שיווק שותפים', slides: [
    { icon: 'affiliate', title: 'משתפים קישור אישי', body: 'בחרו נכס ולחצו על **העתקת קישור אישי**. שתפו את הקישור בוואטסאפ, בהודעה או באימייל.' },
    { icon: 'activity', title: 'מנהלים את השיתופים שלך', body: 'חזרו למסך שלכם כדי לעקוב אחרי **השיתופים והפניות** שהגיעו דרך הקישורים שלכם ולראות את הפעילות העדכנית.' },
    { icon: 'rewards', title: 'התגמולים שלך, בצורה ברורה', body: 'בדקו את **התגמולים שהתקבלו** ואת פירוט התנועות **בארנק**.' },
  ]},
  'page:/developer-dashboard': { id: 'page:/developer-dashboard', title: 'הפרויקטים שלי', slides: [
    { icon: 'developer', title: 'פרויקטים ויחידות במקום אחד', body: 'רואים את כל הפרויקטים ויחידות הדיור, מייבאים מעמוד היזם ביד2 ועורכים כל פרט בכל רגע.', bullets: ['**ייבוא פרויקט** למלאי הפרטי', '**עריכה ופרסום** רק כשאתם מוכנים'] },
  ]},
  'page:/wallet': { id: 'page:/wallet', title: 'ארנק', slides: [
    { video: '/tutorials/wallet.mp4', icon: 'wallet', title: 'היתרה והתנועות שלך', body: 'בדקו את **היתרה** ואת **היסטוריית התנועות** שלכם, ולחצו על כל תנועה לצפייה בפרטים.', bullets: ['**טעינת קרדיטים** בחבילה שמתאימה לך', '**ניהול אמצעי תשלום** מהאזור המאובטח'] },
  ]},
  'page:/profile': { id: 'page:/profile', title: 'פרופיל', slides: [
    { icon: 'profile', title: 'הפרטים שלך, בדיוק כפי שרוצים', body: 'עדכנו את **הפרטים והתמונה** שלכם. כל שדה נשמר בנפרד, כך שהעדכון מהיר ופשוט.', bullets: ['**עריכת פרופיל** באמצעות סמל העריכה לצד השדה', '**המדריכים** תמיד זמינים בסימני השאלה'] },
  ]},
  'page:/owner/properties': { id: 'page:/owner/properties', title: 'הנכסים שלי', slides: [
    { icon: 'owner', title: 'הנכסים והפניות שלך', body: 'רואים נכסים, צפיות ופניות במקום אחד. פותחים מודעה כדי לעדכן פרטים ולאשר זמינות, ועוקבים אחרי הפעילות העדכנית.' },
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
export const tutorialForPath = (path: string): Tutorial | null => {
  const aliases: Record<string, string> = {
    '/': '/public-listings',
    '/partner/chats': '/inbox',
    '/communication': '/inbox',
    '/posts': '/campaigns',
    '/developers': '/developer-dashboard',
  };
  path = aliases[path] ?? path;
  const key = Object.keys(TUTORIALS).filter((k) => k.startsWith('page:')).sort((a, b) => b.length - a.length)
    .find((k) => { const p = k.slice(5); return path === p || path.startsWith(`${p}/`); });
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
