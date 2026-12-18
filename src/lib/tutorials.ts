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

const TASKS: Tutorial = { id: 'page:/command-center', title: 'מטלות', slides: [
  { icon: 'tasks', title: 'היום שלך, מסודר', body: 'סיורים, משימות, שיחות והערות ברשימה אחת. מסננים להיום, לשבוע או לבאיחור.' },
  { icon: 'tasks', title: 'מוסיפים בלחיצה', body: 'סיור, משימה או הערה חדשה, ישר מכאן.' },
  { icon: 'activity', title: 'סיור חדש', body: { m: 'בחר ליד, נכס, תאריך ושעה. הלקוח מקבל בוואטסאפ בקשה לאשר את המועד, ואתה מקבל תזכורת.', f: 'בחרי ליד, נכס, תאריך ושעה. הלקוח מקבל בוואטסאפ בקשה לאשר את המועד, ואת מקבלת תזכורת.' } },
  { icon: 'tasks', title: 'סיימת? מסמנים', body: { m: 'סמן בוצע והמשימה עוברת להושלמו.', f: 'סמני בוצע והמשימה עוברת להושלמו.' }, celebrate: true },
]};

export const TUTORIALS: Record<string, Tutorial> = {
  'page:/public-listings': { id: 'page:/public-listings', title: 'לוח השותפים של המדינה', slides: [
    { icon: 'board', title: 'כל הנכסים במקום אחד', body: 'מחפשים, מסננים ופותחים מודעה בכמה לחיצות. כל כרטיס מרכז את פרטי הנכס, המפרסם והפעולות הזמינות לך.', bullets: ['**חיפוש וסינון** למציאת נכס מדויק', '**שיתוף או יצירת קשר** ישירות מהמודעה'] },
  ]},
  // The first screen after signing in: the welcome journey, then the office at a glance.
  'page:/dashboard': { id: 'page:/dashboard', title: 'ברוך הבא', slides: [
    { icon: 'dashboard', medallion: 'intro', title: { m: 'ברוך הבא, בוא נתחיל', f: 'ברוכה הבאה, בואי נתחיל' }, body: 'אני ריטה, העוזרת האישית שלך. בשתי דקות אראה לך איך המשרד שלך רץ קדימה כמעט לבד.' },
    { icon: 'dashboard', title: 'הכול במקום אחד', body: { m: 'לקוחות, נכסים, קמפיינים ומטלות מחכים לך כאן. לחיצה אחת ואתה בפנים.', f: 'לקוחות, נכסים, קמפיינים ומטלות מחכים לך כאן. לחיצה אחת ואת בפנים.' } },
    { icon: 'whatsapp', title: 'הוואטסאפ שלך, ברמה אחרת', body: { m: 'קמפיין מהמספר האישי, וריטה שמקשיבה לקבוצות ועונה לפניות בשבילך. כמו שלא היה אף פעם, לכל מתווך.', f: 'קמפיין מהמספר האישי, וריטה שמקשיבה לקבוצות ועונה לפניות בשבילך. כמו שלא היה אף פעם, לכל מתווכת.' } },
    { icon: 'auto', medallion: 'pointing', title: 'ריטה תמיד לידך', body: { m: 'צריך ניסוח, סריקה או תזכורת? כותבים לי כאן ואני על זה.', f: 'צריכה ניסוח, סריקה או תזכורת? כותבים לי כאן ואני על זה.' } },
    { icon: 'whatsapp', title: 'מתחילים בצעד אחד', body: 'מחברים את הוואטסאפ האישי וכל הכלים נפתחים.' },
    { icon: 'dashboard', target: '.dashboard-hero', title: 'המשרד שלך במבט אחד', body: 'לידים, נכסים, פניות ועסקאות מתעדכנים כאן בזמן אמת. לחיצה על מספר פותחת את הפרטים.', cta: { m: 'בוא נחבר את הוואטסאפ', f: 'בואי נחבר את הוואטסאפ' } },
  ]},
  'page:/clients': { id: 'page:/clients', title: 'לקוחות', slides: [
    { icon: 'clients', title: 'כל הלקוחות, מסודרים', body: 'כל סוג לקוח בלשונית משלו. עוברים ביניהן בלחיצה.' },
    { icon: 'users', title: 'ליד חדש בשניות', body: { m: 'הוסף ליד ידנית או ייבא רשימה שלמה מקובץ.', f: 'הוסיפי ליד ידנית או ייבאי רשימה שלמה מקובץ.' } },
    { icon: 'clients', title: 'מוצאים כל לקוח', body: 'מחפשים ומסננים, ואפשר לסמן כמה לקוחות יחד לפעולה אחת.' },
  ]},
  'page:/lead-crm': { id: 'page:/lead-crm', title: 'כרטיס לקוח', slides: [
    { icon: 'clients', medallion: 'client', title: 'הכרטיס של הלקוח', body: 'כל מה שקשור ללקוח מרוכז כאן. העיפרון ליד השם משנה אותו.' },
    { icon: 'whatsapp', title: 'ריטה קוראת את השיחה', body: 'ריטה מייבאת את השיחה עם הלקוח, מסכמת אותה ומוציאה ממנה משימות.', faq: [{ q: 'הסריקה שולחת משהו ללקוח?', a: 'לא, היא רק קוראת ומסכמת.' }] },
    { icon: 'activity', title: 'בוחרים כמה אחורה', body: { m: 'בחר טווח ולחץ על הפעלה.', f: 'בחרי טווח ולחצי על הפעלה.' } },
    { icon: 'auto', title: 'שלושה מצבים', body: 'התראה בלבד: תקציר ומשימות. **[semi]חצי אוטומטי**: גם טיוטה לאישורך. **[auto]אוטומטי**: ריטה ממשיכה לענות בשבילך.', faq: [{ q: '"בשמי" או "בשם ריטה"?', a: 'בשמי ההודעה נכתבת כאילו ממך. בשם ריטה היא מציגה את עצמה כעוזרת שלך.' }] },
    { icon: 'semi', title: 'טיוטה מוכנה לאישור', body: { m: 'בחצי אוטומטי: קרא, ערוך אם צריך ושלח. בלי אישור שלך שום דבר לא יוצא.', f: 'בחצי אוטומטי: קראי, ערכי אם צריך ושלחי. בלי אישור שלך שום דבר לא יוצא.' } },
    { icon: 'tasks', title: 'משימות מתוך השיחה', body: { m: 'ריטה מזהה מה הבטחת לעשות. אשר, והמשימה נשמרת ב**[tasks]מטלות**.', f: 'ריטה מזהה מה הבטחת לעשות. אשרי, והמשימה נשמרת ב**[tasks]מטלות**.' } },
    { icon: 'activity', title: 'סיור בלחיצה', body: 'קובעים סיור מתוך הכרטיס, והלקוח מקבל בוואטסאפ בקשה לאשר את המועד.' },
    { icon: 'signatures', medallion: 'signature', title: 'חתימה בלי נייר', body: 'שולחים הסכם והלקוח חותם באצבע מהטלפון. המסמך החתום נשמר כאן.' },
  ]},
  'page:/whatsapp-scan': { id: 'page:/whatsapp-scan', title: 'סריקה גורפת', slides: [
    { icon: 'whatsapp', title: 'כל הלידים, סריקה אחת', body: 'ריטה עוברת על שיחות הוואטסאפ של הלידים ומוציאה מכל שיחה הצעות לפעולה.', faq: [{ q: 'נשלחות הודעות?', a: 'לא, הסריקה רק קוראת.' }] },
    { icon: 'tasks', title: 'מאשרים ומתקדמים', body: { m: 'אשר הצעה והיא נשמרת כמשימה.', f: 'אשרי הצעה והיא נשמרת כמשימה.' } },
  ]},
  'page:/monitoring': { id: 'page:/monitoring', title: 'ניטור והתערבות בקבוצות', slides: [
    { icon: 'monitoring', medallion: 'groups', title: 'ריטה מקשיבה לקבוצות', body: 'ריטה עוקבת אחרי הקבוצות שלך בוואטסאפ ובפייסבוק ומתריעה כשמישהו מחפש בדיוק מה שיש לך. דבר כזה עוד לא היה.' },
    { icon: 'monitoring', title: 'מתארים במילים פשוטות', body: { m: 'כתוב מה לחפש, למשל דירת ארבעה חדרים בחיפה. ריטה מבינה את הכוונה.', f: 'כתבי מה לחפש, למשל דירת ארבעה חדרים בחיפה. ריטה מבינה את הכוונה.' } },
    { icon: 'groups', title: 'בוחרים איפה להקשיב', body: { m: 'סמן קבוצות וואטסאפ, קבוצות ודפי פייסבוק.', f: 'סמני קבוצות וואטסאפ, קבוצות ודפי פייסבוק.' } },
    { icon: 'semi', title: 'איך מגיבים לממצא', body: 'התראה בלבד, טיוטה לאישורך, או ריטה שעונה בפרטי עד סוף השיחה, בשמך או בשמה.', faq: [{ q: 'ריטה תכתוב בלי סוף?', a: 'לא, רק באותה שיחה. שיחה חדשה דורשת אישור חדש.' }] },
    { icon: 'alert', title: 'הודעות שנמצאו', body: { m: 'כל ממצא מראה קבוצה, שולח והודעה. אשר ושלח.', f: 'כל ממצא מראה קבוצה, שולח והודעה. אשרי ושלחי.' }, faq: [{ q: 'חברי הקבוצה יודעים?', a: 'לא. ריטה רק קוראת, והתשובה יוצאת בפרטי.' }] },
    { icon: 'monitoring', title: 'סורקים עכשיו', body: 'לא רוצים לחכות? סורקים את הקבוצות ברגע זה.' },
  ]},
  // Personal WhatsApp campaign (the official channel is not in the approved table yet).
  'page:/campaigns?channel=whatsapp&wa!=official': { id: 'page:/campaigns?channel=whatsapp&wa!=official', title: 'קמפיין וואטסאפ אישי', slides: [
    { icon: 'whatsapp', title: 'קמפיין מהמספר שלך', body: { m: 'שולחים לאנשי קשר, לקבוצות ולסטורי ישר מהוואטסאפ האישי. כמו שלא היה אף פעם, לכל מתווך.', f: 'שולחים לאנשי קשר, לקבוצות ולסטורי ישר מהוואטסאפ האישי. כמו שלא היה אף פעם, לכל מתווכת.' } },
    { icon: 'whatsapp', title: 'הוואטסאפ שלך, מחובר', body: 'כאן רואים את המספר המחובר. לחיצה עליו פותחת את רשימת הקמפיינים שלך.' },
    { icon: 'users', title: 'שלב 1: למי שולחים', body: { m: 'בחר אנשי קשר, קבוצות, סטורי או לקוחות מהמערכת. כל סוג באייקון ובצבע משלו.', f: 'בחרי אנשי קשר, קבוצות, סטורי או לקוחות מהמערכת. כל סוג באייקון ובצבע משלו.' } },
    { icon: 'clients', title: 'שלב 2: מסמנים', body: 'מחפשים ומסמנים, והמונה על הכפתור גדל בכל סימון.' },
    { icon: 'campaigns', title: 'שלב 3: מה שולחים', body: 'הודעה חופשית, קידום נכס, הודעה מוקלטת של ריטה או הזמנה לשיחה עם ריטה.' },
    { icon: 'distribution', title: 'פרסום חוזר חכם', body: 'לקבוצות ולסטורי אפשר לקבוע כמה פרסומים, וריטה מנסחת כל פעם קצת אחרת.' },
    { icon: 'auto', title: 'מה קורה כשעונים לך', body: { m: 'התראה בלבד, טיוטה שמחכה לאישורך (**[semi]חצי אוטומטי**) או ריטה שעונה ושולחת לבד (**[auto]אוטומטי**). בשני האחרונים בוחרים אם התשובה יוצאת בשמך או בשם ריטה.', f: 'התראה בלבד, טיוטה שמחכה לאישורך (**[semi]חצי אוטומטי**) או ריטה שעונה ושולחת לבד (**[auto]אוטומטי**). בשני האחרונים בוחרים אם התשובה יוצאת בשמך או בשם ריטה.' } },
    { icon: 'whatsapp', title: 'שלב 4: שולחים', body: { m: 'בדוק ולחץ על שליחה. מיד, או בתור לפי קצב בטוח.', f: 'בדקי ולחצי על שליחה. מיד, או בתור לפי קצב בטוח.' }, faq: [{ q: 'הלקוחות יודעים שזה קמפיין?', a: 'לא, ההודעה מגיעה מהמספר שלך.' }, { q: 'יש הגבלה?', a: 'כן, קצב מדוד ומכסה יומית ששומרים על המספר.' }] },
    { icon: 'activity', title: 'סטטוס חי', body: 'נשלחו, הגיעו, נקראו וענו, מתעדכן בזמן אמת. פותחים את כרטיס הקמפיין ורואים כל נמען.' },
    { icon: 'semi', title: 'ענו לך, הטיוטה מוכנה', body: { m: 'התשובות של הלקוחות והטיוטות של ריטה מופיעות בצ׳אט, עם שעה ווי. אשר, ערוך או כתוב בעצמך.', f: 'התשובות של הלקוחות והטיוטות של ריטה מופיעות בצ׳אט, עם שעה ווי. אשרי, ערכי או כתבי בעצמך.' } },
    { icon: 'tasks', title: 'ריטה מסיקה מהשיחה', body: 'ריטה קוראת את השיחה ומציעה סיור, תזכורת, סיכום שיחה או משימה. מאשרים, והפריט נכנס ללשונית הנכונה ב**[tasks]מטלות**.' },
  ]},
  'page:/campaigns': { id: 'page:/campaigns', title: 'קמפיינים', slides: [
    { icon: 'campaigns', title: '7 ערוצים, מסך אחד', body: { m: 'בחר ערוץ: פייסבוק, אינסטגרם, וואטסאפ, מסרון, הודעה טלפונית מוקלטת, אימייל או שיחת טלפון אוטומטית.', f: 'בחרי ערוץ: פייסבוק, אינסטגרם, וואטסאפ, מסרון, הודעה טלפונית מוקלטת, אימייל או שיחת טלפון אוטומטית.' } },
    { icon: 'monitoring', title: 'ריטה בקבוצות שלך', body: 'הכפתור **ניטור והתערבות בקבוצות** פותח את ההקשבה לקבוצות בוואטסאפ ובפייסבוק.' },
    { icon: 'distribution', title: 'פוסט לנכס בלחיצה', body: 'בוחרים נכס, ריטה כותבת, ואתם בודקים לפני שזה יוצא.' },
  ]},
  'page:/properties': { id: 'page:/properties', title: 'נכסים', slides: [
    { icon: 'properties', medallion: 'properties', title: 'המלאי שלך במקום אחד', body: 'כל הנכסים עם תמונות, מחירים ומצב הפצה. לחיצה על שורה פותחת פרטים.' },
    { icon: 'properties', title: 'נכס חדש בשניות', body: { m: 'הוסף נכס ידנית או ייבא אותו מיד2.', f: 'הוסיפי נכס ידנית או ייבאי אותו מיד2.' } },
    { icon: 'commissions', title: 'מחיר ותגמול, ויוצאים', body: 'משלימים מחיר ותגמול לשותפים, ורק אז הנכס יוצא לפרסום.' },
  ]},
  'page:/command-center': TASKS,
  'page:/signatures': { id: 'page:/signatures', title: 'חתימות', slides: [
    { icon: 'signatures', medallion: 'signature', title: 'מכינים מסמך', body: { m: 'בחר לקוח והפק הסכם מוכן, או העלה קובץ.', f: 'בחרי לקוח והפיקי הסכם מוכן, או העלי קובץ.' } },
    { icon: 'signatures', title: 'שולחים לחתימה', body: 'הלקוח מקבל קישור אישי בוואטסאפ וחותם באצבע.', faq: [{ q: 'הלקוח צריך להתקין משהו?', a: 'לא, רק פותח קישור.' }] },
  ]},
  'page:/inbox': { id: 'page:/inbox', title: 'צ׳אטים', slides: [
    { icon: 'inbox', title: 'כל השיחות כאן', body: 'שיחות עם לקוחות ושותפים בלשונית אחת, קהילת המתווכים בשנייה.' },
  ]},
  'page:/deal-room': { id: 'page:/deal-room', title: 'עסקאות', slides: [
    { icon: 'deal', title: 'כל עסקה בשלב שלה', body: { m: 'גרור עסקה לשלב הבא ופתח לפרטים.', f: 'גררי עסקה לשלב הבא ופתחי לפרטים.' } },
  ]},
  'page:/affiliate-network': { id: 'page:/affiliate-network', title: 'שיווק שותפים', slides: [
    { icon: 'affiliate', title: 'משתפים ומרוויחים', body: { m: 'בחר נכס ולחץ על **העתקת קישור אישי**. שתף בוואטסאפ, והתגמולים נכנסים **בארנק**.', f: 'בחרי נכס ולחצי על **העתקת קישור אישי**. שתפי בוואטסאפ, והתגמולים נכנסים **בארנק**.' } },
  ]},
  'page:/invite': { id: 'page:/invite', title: 'הזמן חברים', slides: [
    { icon: 'invite', title: 'מזמינים, ושניכם מרוויחים', body: { m: 'העתק את הקישור ושלח לחבר מתווך.', f: 'העתיקי את הקישור ושלחי לחבר מתווך.' }, faq: [{ q: 'מתי מקבלים בונוס?', a: 'אחרי העסקה המאושרת הראשונה של החבר.' }] },
  ]},
  'page:/social-connect': { id: 'page:/social-connect', title: 'חיבורים', slides: [
    { icon: 'whatsapp', title: 'מחברים וואטסאפ אישי', body: { m: 'הזן את המספר שלך ואמת אותו בקוד.', f: 'הזיני את המספר שלך ואמתי אותו בקוד.' } },
    { icon: 'whatsapp', title: 'מקלידים את הקוד', body: { m: 'בטלפון פתח וואטסאפ, מכשירים מקושרים, קישור עם מספר טלפון, והקלד את הקוד.', f: 'בטלפון פתחי וואטסאפ, מכשירים מקושרים, קישור עם מספר טלפון, והקלידי את הקוד.' }, faq: [{ q: 'הקוד לא נדבק?', a: 'צריך להקליד אותו.' }, { q: 'פג תוקף?', a: 'מפיקים קוד חדש בלחיצה.' }] },
    { icon: 'facebook', title: 'מחברים פייסבוק', body: 'מחברים את הדף והקבוצות, וקמפיינים יוצאים אליהם ישירות.', celebrate: true },
  ]},
  'page:/wallet': { id: 'page:/wallet', title: 'ארנק', slides: [
    { icon: 'wallet', title: 'הארנק שלך', body: 'יתרה, בונוסים ותנועות במקום אחד. לחיצה על תנועה פותחת את הפרטים.' },
  ]},
  'page:/profile': { id: 'page:/profile', title: 'פרופיל', slides: [
    { icon: 'profile', title: 'הפרופיל שלך', body: 'לוחצים על העיפרון ומעדכנים. כל שדה נשמר מיד.' },
    { icon: 'profile', title: 'ההסברים תמיד כאן', body: 'סימן השאלה בכל מסך מחזיר את ההסבר מתי שרוצים.' },
  ]},
  'page:/my-ads': { id: 'page:/my-ads', title: 'המודעות שלי', slides: [
    { icon: 'ads', title: 'פרסום ומעקב בלי מאמץ', body: 'כל המודעות שלך מרוכזות כאן. פותחים מודעה לצפייה בפרטים, מעדכנים אותה ורואים את הפעילות וההפצה שלה.', bullets: ['**צפיות, פניות ושיתופים** בתוך המודעה', '**פעולות פרסום והפצה** זמינות לכל מודעה'] },
  ]},
  'page:/developer-dashboard': { id: 'page:/developer-dashboard', title: 'הפרויקטים שלי', slides: [
    { icon: 'developer', title: 'פרויקטים ויחידות במקום אחד', body: 'רואים את כל הפרויקטים ויחידות הדיור, מייבאים מעמוד היזם ביד2 ועורכים כל פרט בכל רגע.', bullets: ['**ייבוא פרויקט** למלאי הפרטי', '**עריכה ופרסום** רק כשאתם מוכנים'] },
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
