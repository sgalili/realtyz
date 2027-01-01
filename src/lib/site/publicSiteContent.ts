import { BROKERS_ONLY_FAQS, type FaqItem } from '@/components/faq/faqData';

/**
 * One public, server-safe source for what search engines and AI agents read about TORAFF:
 * page metadata, the sitemap, llms.txt, the Markdown and JSON content endpoints and RSS.
 * Only marketing copy that is already public lives here: never workspace or customer data.
 */
export const SITE = {
  origin: 'https://toraff.co.il',
  name: 'TORAFF',
  alternateName: 'טוראף',
  /** Every way people type the name, so a Hebrew search for the brand finds the site. */
  alternateNames: ['טוראף', 'טוראף נדל״ן', 'טוראף למתווכים', 'Toraff'],
  tagline: 'המערכת היחידה שכל מתווך חייב',
  description: 'TORAFF (טוראף) וריטה, סוכנת ה-AI שלך: ניהול נכסים ולידים, קמפיינים, מטלות, חתימות דיגיטליות וכלים למתווכי נדל״ן במקום אחד.',
  locale: 'he_IL',
  language: 'he',
  logo: 'https://toraff.co.il/icon-512.png',
  ogImage: 'https://toraff.co.il/og-brokers.png',
  /** Official social profiles. Add each verified profile URL here; it feeds schema.org sameAs and the footer of llms.txt. */
  socialProfiles: ['https://g.page/r/CT2g9PL6Ub8sEBM'] as string[],
} as const;

/** The broker introduction slides, shared with the "מה זה TORAFF" page. */
export const ABOUT_SECTIONS = [
  { title: 'כל יום התיווך. במקום אחד.', text: 'TORAFF היא סביבת העבודה למתווכי נדל״ן ולמשרדי תיווך: הנכסים שלכם, הלקוחות, השיחות והמשימות במערכת אחת בעברית. פחות מעבר בין כלים, יותר זמן ללקוחות.' },
  { title: 'ריטה עובדת איתכם', text: 'ריטה מסייעת בכתיבת תוכן לנכסים, במענה לפניות ובבירור צרכים לפי השאלות שהגדרתם. הלקוחות והשיחות מגיעים אליכם, ואתם שולטים בהרשאות ובמענה האוטומטי.' },
  { title: 'מהנכס לקמפיין', text: 'מוסיפים נכס או מייבאים מיד2, בודקים את הפרטים ומכינים קמפיין לפייסבוק או לוואטסאפ. בוחרים את הערוץ והנמענים ומאשרים לפני שליחה. חיבורים ופעילות כפופים להרשאות ולכללי הספק.' },
  { title: 'אף פנייה לא הולכת לאיבוד', text: 'מרכזים לקוחות, סיורים, משימות, סיכומי שיחות והערות. לוח הבקרה מציג את פעילות המשרד כדי שתוכלו להתמקד במה שמצריך טיפול.' },
  { title: 'מהשיחה ועד החתימה', text: 'מנהלים מסמכים וחתימות דיגיטליות לצד העבודה השוטפת. ההרשמה חינם, מחירי פעולות בקרדיטים מוצגים לפני הביצוע, ואפשר להכיר את הכלים במרחב הדגמה לקריאה בלבד.' },
] as const;

export const PRODUCT_FEATURES = [
  { name: 'ניהול נכסים', text: 'הוספת נכסים ידנית או ייבוא מיד2, טיוטות לבדיקה ותוכן לנכס בעזרת ריטה.' },
  { name: 'לקוחות ו-CRM', text: 'כרטיס לקוח לפי סוג (קונה, מוכר, שוכר, משכיר, משקיע), היסטוריית שיחות, משימות וסריקת שיחות וואטסאפ עם תקציר והצעות לפעולה.' },
  { name: 'ריטה, סוכנת ה-AI', text: 'מענה לפניות, בירור צרכים, טיוטות תשובה לאישור ומצב אוטומטי מלא לפי בחירת המתווך.' },
  { name: 'קמפיינים', text: 'קמפיינים בפייסבוק ובוואטסאפ, רשמי (Meta) או אישי, עם אישור לפני שליחה ומעקב אחר התוצאות.' },
  { name: 'ניטור קבוצות', text: 'ניטור מילות מפתח בקבוצות וואטסאפ ופייסבוק והתראה על הזדמנויות.' },
  { name: 'מטלות וסיורים', text: 'משימות, סיורים, תזכורות וסיכומי שיחות במקום אחד.' },
  { name: 'חתימות דיגיטליות', text: 'העלאת מסמך, שליחה ללקוח ומעקב אחר מצב החתימה.' },
  { name: 'קרדיטים', text: 'הרשמה חינם, חיוב לפי שימוש בקרדיטים, השלמה חודשית וטעינת ארנק ללא התחייבות.' },
] as const;

export type PublicPage = {
  path: string;
  title: string;
  description: string;
  /** sitemap hints */
  priority: number;
  changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  /** ISO date of the last meaningful copy change */
  updated: string;
  /** Breadcrumb label; the home page has none */
  label?: string;
};

const UPDATED = '2026-12-14';

export const LANDING_COPY = {
  title: 'CRM למתווכים ותוכנה לניהול נכסים | TORAFF',
  heading: 'CRM למתווכים',
  subheading: 'ותוכנה לניהול נכסים',
  description: 'TORAFF מרכזת ניהול לקוחות ונכסים למתווכים: כרטיס לקוח עם דרישות ושיחות, ייבוא נכסים מיד2, התאמות, משימות וחתימות דיגיטליות במערכת אחת בעברית.',
  sections: [
    { title: 'ניהול לקוחות למתווכים, מהפנייה ועד המעקב', text: 'בכרטיס הלקוח מרכזים פרטים, דרישות חיפוש, שיחות, הערות ומשימות. מפרידים בין קונים, מוכרים, שוכרים ומשכירים, ובודקים למי צריך לחזור ומה הצעד הבא.' },
    { title: 'תוכנה לניהול נכסים שמחברת בין הנכס ללקוח', text: 'מוסיפים נכס ידנית או מייבאים מיד2, בודקים את הפרטים ושומרים תמונות, מחיר ומאפיינים. משווים את הנכסים לדרישות של קונה או שוכר, בוחנים את ההתאמות ומכינים הודעה לעריכה ולאישור לפני שליחה.' },
    { title: 'ריטה מסייעת, המתווך מאשר', text: 'ריטה מסייעת בסיכום שיחות, בהכנת תוכן לנכסים ובניסוח הודעות. לפני שליחת הודעה בוחרים את הנמען, בודקים את הנוסח ומאשרים. החיבורים והפעולות הזמינים תלויים בהרשאות החשבון.' },
  ],
  faq: [
    { q: 'מה זה CRM למתווכים?', a: 'מערכת לניהול קשרי לקוחות המותאמת לעבודת התיווך. ב־TORAFF מרכזים בכרטיס הלקוח את הפרטים, דרישות החיפוש, השיחות, ההערות והמשימות לצד הנכסים של המשרד.' },
    { q: 'מה כוללת התוכנה לניהול נכסים?', a: 'הוספת נכסים ידנית, ייבוא מיד2, שמירת תמונות ומאפייני הנכס, חיפוש ובדיקת התאמות לדרישות של קונים ושוכרים. לפני שימוש בפרטים מיובאים בודקים שהם נכונים ועדכניים.' },
    { q: 'איך מתאימים נכס ללקוח?', a: 'שומרים את דרישות הקונה או השוכר ובודקים נכסים מתאימים לפי התקציב והמאפיינים. בוחנים גם פערים מול הדרישות, ועורכים ומאשרים את ההודעה לפני שליחתה ללקוח. התאמה אינה הבטחה לעסקה.' },
    { q: 'אפשר לייבא לקוחות ממערכת אחרת?', a: 'אפשר לייבא לקוחות ונכסים מקובץ ייצוא, מאקסל או בהדבקה דרך כלי הייבוא. בודקים את השדות והפרטים המתקבלים לפני המשך העבודה.' },
    { q: 'האם ריטה שולחת הודעות בלי אישור?', a: 'לפני שליחה נדרש אישור מפורש לנמען ולנוסח ההודעה. בחצי אוטומט ריטה מכינה טיוטות לעריכה ולאישור, ואינה שולחת אותן בעצמה.' },
    { q: 'איך מתחילים ומה בתשלום?', a: 'ההרשמה חינם. פעולות בתשלום מחויבות בקרדיטים לפי המחירון המוצג לפני הביצוע. אפשר לעיין במחירים ובשאלות והתשובות לפני שמתחילים; לחיבורים נפרדים עשויים להיות תנאים ותשלום נוספים.' },
  ],
} as const;

export const PUBLIC_PAGES: PublicPage[] = [
  { path: '/', title: 'טוראף TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: SITE.description, priority: 1, changefreq: 'weekly', updated: UPDATED },
  { path: '/what-is-toraff', label: 'מה זה TORAFF', title: 'מה זה טוראף (TORAFF) | מערכת ההפעלה למתווכי נדל״ן', description: 'הכירו את TORAFF למתווכים: נכסים, ייבוא מיד2, לקוחות, ריטה, קמפיינים, מטלות וחתימות דיגיטליות.', priority: 0.9, changefreq: 'monthly', updated: UPDATED },
  { path: '/landing', label: 'CRM למתווכים ותוכנה לניהול נכסים', title: LANDING_COPY.title, description: LANDING_COPY.description, priority: 0.9, changefreq: 'monthly', updated: '2027-01-01' },
  { path: '/faq', label: 'שאלות ותשובות', title: 'שאלות ותשובות | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'תשובות על סביבת העבודה למתווכים, התחברות בקוד, מרחב הדגמה, ניהול נכסים ולידים וקרדיטים.', priority: 0.8, changefreq: 'monthly', updated: UPDATED },
  { path: '/pricing', label: 'מחירים', title: 'מחירים שירותים וקרדיטים | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'מידע על מחירים וקרדיטים לכלי העבודה למתווכים ב-TORAFF.', priority: 0.8, changefreq: 'monthly', updated: UPDATED },
  { path: '/commission-mechanism', label: 'מחירים וקרדיטים', title: 'מחירים וקרדיטים | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'מחירים וקרדיטים ב-TORAFF למתווכים: חיוב לפי שימוש, השלמה חודשית, טעינת ארנק ושקיפות לפני ביצוע פעולה.', priority: 0.7, changefreq: 'monthly', updated: UPDATED },
  { path: '/contact', label: 'צרו קשר', title: 'צרו קשר | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'צרו קשר עם TORAFF לעזרה בהתחברות, בריטה ובכלי ניהול המשרד למתווכים.', priority: 0.6, changefreq: 'yearly', updated: UPDATED },
  { path: '/terms', label: 'תנאי שימוש', title: 'תנאי שימוש | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'תנאי השימוש בכלי TORAFF למתווכים: הרשאות משרד, נכסים, ריטה, קמפיינים, חתימות וקרדיטים.', priority: 0.3, changefreq: 'yearly', updated: UPDATED },
  { path: '/privacy-policy', label: 'מדיניות פרטיות', title: 'מדיניות פרטיות | TORAFF | מערכת ההפעלה למתווכי נדל״ן', description: 'כיצד TORAFF מעבדת ומגינה על נתוני המשרד, הלקוחות, הלקוחות והשיחות בסביבת העבודה למתווכים.', priority: 0.3, changefreq: 'yearly', updated: UPDATED },
];

export const PUBLIC_FAQS: FaqItem[] = BROKERS_ONLY_FAQS;

export function absoluteUrl(path: string) {
  return `${SITE.origin}${path === '/' ? '/' : path.replace(/\/$/, '')}`;
}

export function publicPage(path: string) {
  const clean = path === '/' ? '/' : path.replace(/\/$/, '');
  return PUBLIC_PAGES.find(page => page.path === clean);
}

/** Every important link an AI agent or crawler should know, with a one line summary. */
export const MACHINE_ENDPOINTS = [
  { path: '/llms.txt', text: 'תקציר האתר והקישורים החשובים למודלים של AI' },
  { path: '/llms-full.txt', text: 'כל התוכן הציבורי בקובץ טקסט אחד' },
  { path: '/api/public/content.md', text: 'התוכן הציבורי בפורמט Markdown' },
  { path: '/api/public/content.json', text: 'התוכן הציבורי בפורמט JSON' },
  { path: '/sitemap.xml', text: 'מפת האתר' },
  { path: '/rss.xml', text: 'עדכונים ועמודים ציבוריים בפורמט RSS' },
] as const;
