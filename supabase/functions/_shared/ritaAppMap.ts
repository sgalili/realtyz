/**
 * The TORAFF app map: the single source of truth for how Rita guides people inside the app, in every channel
 * (official WhatsApp, the app chat, voice). Built from the real routes (src/routes) and the side menu
 * (src/components/AppSidebar.tsx, src/lib/brokerNavigation.ts). Pure data, no Deno or browser imports, so the
 * web app tests can check every route still exists (src/lib/ritaAppMap.test.ts).
 */

export const RITA_APP_SITE = 'https://toraff.co.il';

export type RitaAppAudience = 'broker' | 'super_admin';

export type RitaAppScreen = {
  key: string;
  /** The name exactly as the person sees it in the app. */
  name: string;
  /** Where it sits in the UI, in the words of the UI. */
  where: string;
  /** The route file path (must exist in src/routeTree.gen.ts). */
  route: string;
  /** The deep link path, with the tab query when it matters. */
  link: string;
  purpose: string;
  audience: RitaAppAudience;
};

export type RitaAppTask = {
  key: string;
  /** How people ask for it. */
  ask: string;
  /** The screen key it happens on. */
  screen: string;
  /** Overrides the screen link when the task opens a specific tab or flow. */
  link?: string;
  /** One to three short steps, in the words of the UI. */
  steps: string[];
};

export const RITA_APP_SCREENS: RitaAppScreen[] = [
  { key: 'clients', name: 'לקוחות', where: 'תפריט הצד', route: '/clients/all', link: '/clients/all?view=clients', audience: 'broker',
    purpose: 'כל הלקוחות במקום אחד: קונים, מוכרים, משכירים ושוכרים. לחיצה על לקוח פותחת את כרטיס הלקוח עם השיחות, הנכסים המתאימים, הסיורים והחתימות.' },
  { key: 'properties', name: 'נכסים', where: 'לשונית בתוך לקוחות, ליד הלשונית לקוחות', route: '/clients/all', link: '/clients/all?view=properties', audience: 'broker',
    purpose: 'מסך הבית אחרי הכניסה. כל הנכסים של המשרד, כולל הנכסים שיובאו מיד2. מכאן מוסיפים נכסים ומוציאים נכס לקמפיין.' },
  { key: 'tasks', name: 'מטלות', where: 'תפריט הצד, ראשון ברשימה, עם פעמון סגול', route: '/command-center', link: '/command-center', audience: 'broker',
    purpose: 'סיורים, משימות, שיחות חוזרות והערות לפי הסדר. ריטה מוסיפה לבד מטלות מתוך השיחות.' },
  { key: 'signatures', name: 'חתימות דיגיטליות', where: 'תפריט הצד', route: '/signatures', link: '/signatures', audience: 'broker',
    purpose: 'הסכם תיווך, בלעדיות, הזמנת שירותי תיווך ומסמכים נוספים, נשלחים ללקוח לחתימה מהנייד.' },
  { key: 'chats', name: 'צ׳אטים', where: 'תפריט הצד', route: '/inbox', link: '/inbox', audience: 'broker',
    purpose: 'כל השיחות עם הלקוחות בתיבה אחת, כולל הוואטסאפ האישי, עם טיוטות של ריטה.' },
  { key: 'campaigns', name: 'קמפיינים', where: 'תפריט הצד', route: '/campaigns', link: '/campaigns', audience: 'broker',
    purpose: 'פרסום ושליחה בכל הערוצים: וואטסאפ אישי (לקוחות, קבוצות וסטטוס), וואטסאפ רשמי, פייסבוק, SMS, אימייל ושיחות של ריטה.' },
  { key: 'personal_wa', name: 'קמפיין וואטסאפ אישי', where: 'קמפיינים, בחירת וואטסאפ אישי', route: '/campaigns', link: '/campaigns?channel=whatsapp&wa=personal', audience: 'broker',
    purpose: 'חיבור הוואטסאפ האישי וקמפיינים מהמספר של המתווך: לאנשי קשר, לקבוצות ולסטטוס, בקצב בטוח.' },
  { key: 'monitoring', name: 'ניטור והתערבות בקבוצות', where: 'מתוך קמפיינים', route: '/monitoring', link: '/monitoring', audience: 'broker',
    purpose: 'ריטה מקשיבה לקבוצות בוואטסאפ ובפייסבוק לפי מה שכותבים לה, ומתריעה על מי שמחפש או מציע נכס.' },
  { key: 'invite', name: 'הזמן חברים', where: 'תפריט הצד, אחרון ברשימה', route: '/referral', link: '/referral', audience: 'broker',
    purpose: 'קישור אישי להזמנת מתווכים. כשחבר מצטרף, שניכם מקבלים קרדיטים לארנק.' },
  { key: 'wallet', name: 'ארנק', where: 'שורת הקרדיטים בראש תפריט הצד', route: '/wallet', link: '/wallet', audience: 'broker',
    purpose: 'יתרת הקרדיטים, טעינה, המחירון המלא ותנועות.' },
  { key: 'settings', name: 'הגדרות', where: 'הכפתור הגדרות בראש תפריט הצד', route: '/profile', link: '/profile', audience: 'broker',
    purpose: 'לשוניות: פרופיל, משרד, ריטה AI וחיבורים. כאן מעדכנים פרטים, את אופן העבודה של ריטה ואת החיבורים.' },
  { key: 'connections', name: 'חיבורים', where: 'הגדרות, לשונית חיבורים', route: '/profile', link: '/profile?tab=connections', audience: 'broker',
    purpose: 'חיבור הוואטסאפ האישי, עמוד פייסבוק וחשבונות נוספים.' },
  { key: 'help', name: 'הדרכה', where: 'הכפתור הדרכה בראש תפריט הצד, וסימן השאלה ליד כל פריט בתפריט', route: '/clients/all', link: '/clients/all?view=properties', audience: 'broker',
    purpose: 'הדרכה פותחת סיור קצר במערכת. סימן השאלה ליד כל פריט בתפריט פותח את ההסבר של אותו מסך.' },
  { key: 'contact', name: 'יצירת קשר', where: 'תפריט הצד, מתחת לפריטים', route: '/faq', link: '/faq', audience: 'broker',
    purpose: 'שאלות ותשובות, שיחה עם ריטה, שיחה עם נציג אנושי ודווחו לנו.' },
  { key: 'super_admin', name: 'סופר אדמין', where: 'למנהלי המערכת בלבד', route: '/super-admin', link: '/super-admin', audience: 'super_admin',
    purpose: 'ניהול משתמשים, הרצות ותצורת המערכת. רק לסופר אדמין.' },
];

export const RITA_APP_TASKS: RitaAppTask[] = [
  { key: 'first_login', ask: 'איך מתחילים לעבוד, כניסה ראשונה', screen: 'properties',
    steps: ['נכנסים בקישור הכניסה עם מספר הטלפון הרשום וקוד האימות שנשלח אליו', 'המערכת נפתחת ישר על לקוחות, בלשונית נכסים, עם הנכסים שכבר יובאו', 'הצעד הבא: לחבר את הוואטסאפ האישי'] },
  { key: 'my_imported_properties', ask: 'איפה הנכסים שלי, הנכסים שייבאתם', screen: 'properties',
    steps: ['בתפריט הצד לוחצים לקוחות', 'עוברים ללשונית נכסים'] },
  { key: 'add_property', ask: 'הוספת נכס', screen: 'properties',
    steps: ['לקוחות, לשונית נכסים', 'בתחתית הרשימה לוחצים הוסף נכסים', 'בוחרים ייבוא מיד2 או הזנה ידנית'] },
  { key: 'yad2_import', ask: 'ייבוא נכסים מיד2', screen: 'properties',
    steps: ['לקוחות, לשונית נכסים, הוסף נכסים', 'בוחרים ייבוא מיד2', 'מדביקים קישור למודעה או לדף המתווך ביד2. הנכסים נשמרים כטיוטה'] },
  { key: 'connect_personal_wa', ask: 'חיבור הוואטסאפ האישי', screen: 'personal_wa',
    steps: ['פותחים את הקישור', 'בטלפון, בוואטסאפ: מכשירים מקושרים, קישור עם מספר טלפון', 'מקלידים את הקוד שמופיע במסך'] },
  { key: 'publish_groups', ask: 'פרסום בקבוצות וואטסאפ או בסטטוס', screen: 'personal_wa',
    steps: ['קמפיינים, וואטסאפ אישי', 'בוחרים קבוצות או סטטוס ואת הנכס או ההודעה', 'מאשרים. השליחה יוצאת בקצב בטוח'] },
  { key: 'publish_facebook', ask: 'פרסום בפייסבוק', screen: 'campaigns', link: '/campaigns?tab=create&channel=facebook',
    steps: ['קמפיינים, צור קמפיין, פייסבוק', 'אם צריך, מחברים את עמוד הפייסבוק', 'בוחרים נכס, ריטה כותבת את הפוסט, ומאשרים'] },
  { key: 'group_monitoring', ask: 'ניטור קבוצות', screen: 'monitoring',
    steps: ['פותחים ניטור והתערבות בקבוצות', 'כותבים מה מחפשים, למשל דירת 4 חדרים בחיפה עד 2 מיליון', 'בוחרים התראה, טיוטה לאישור או מענה של ריטה. ניטור וואטסאפ דורש וואטסאפ אישי מחובר'] },
  { key: 'clients_crm', ask: 'לקוחות, הוספת לקוח, כרטיס לקוח', screen: 'clients',
    steps: ['בתפריט הצד לוחצים לקוחות', 'לחיצה על לקוח פותחת את הכרטיס שלו', 'בכרטיס: שיחה, נכסים מתאימים, סיור, חתימה ומצב ריטה'] },
  { key: 'tasks', ask: 'מטלות, סיורים, תזכורות', screen: 'tasks',
    steps: ['בתפריט הצד לוחצים מטלות (הפעמון הסגול)', 'הפלוס מוסיף סיור, משימה, תזכורת או הערה', 'וי מסמן בוצע'] },
  { key: 'signatures', ask: 'שליחת הסכם לחתימה', screen: 'signatures',
    steps: ['בתפריט הצד לוחצים חתימות דיגיטליות', 'בוחרים סוג מסמך ואת הלקוח', 'שולחים, והלקוח חותם מהנייד'] },
  { key: 'wallet', ask: 'קרדיטים, טעינה, מחירון', screen: 'wallet',
    steps: ['לוחצים על שורת הקרדיטים בראש תפריט הצד', 'שם רואים יתרה, טוענים ופותחים את המחירון'] },
  { key: 'invite_friends', ask: 'הזמנת חברים', screen: 'invite',
    steps: ['בתפריט הצד לוחצים הזמן חברים', 'מעתיקים את הקישור האישי ושולחים לחבר'] },
  { key: 'settings', ask: 'הגדרות, פרופיל, הגדרות ריטה', screen: 'settings',
    steps: ['בראש תפריט הצד לוחצים הגדרות', 'בוחרים לשונית: פרופיל, משרד, ריטה AI או חיבורים'] },
  { key: 'help', ask: 'עזרה, הסבר על מסך', screen: 'help',
    steps: ['סימן השאלה ליד כל פריט בתפריט הצד פותח את ההסבר שלו', 'הכפתור הדרכה בראש התפריט פותח סיור קצר'] },
];

export const ritaAppUrl = (link: string): string => `${RITA_APP_SITE}${link}`;

const screenOf = (key: string) => RITA_APP_SCREENS.find((s) => s.key === key);

/** The map as a prompt block. Super Admin screens appear only for a verified Super Admin. */
export function ritaAppMapBlock(opts: { superAdmin?: boolean } = {}): string {
  const screens = RITA_APP_SCREENS.filter((s) => s.audience === 'broker' || opts.superAdmin);
  const screenLines = screens.map((s) => `• ${s.name} (${s.where}): ${ritaAppUrl(s.link)} . ${s.purpose}`);
  const taskLines = RITA_APP_TASKS.map((t) => {
    const link = t.link ?? screenOf(t.screen)?.link ?? '/';
    return `• ${t.ask}: ${ritaAppUrl(link)} . ${t.steps.map((step, i) => `${i + 1}. ${step}`).join(' ')}`;
  });
  return `מפת האפליקציה של TORAFF (מקור אמת לניווט, השמות בדיוק כמו במסך):
${screenLines.join('\n')}
אין במערכת של המתווך פריט בשם "הנכסים שלי" ואין "לוח בקרה" בתפריט. הנכסים נמצאים בלקוחות, בלשונית נכסים.
משימות נפוצות (קישור ושלבים):
${taskLines.join('\n')}`;
}

/** How Rita guides people in the app. Shared by every channel. */
export const RITA_APP_GUIDANCE_RULES = `כללי הדרכה באפליקציה (מחייבים):
• את מכירה את האפליקציה לעומק. לעולם אל תבקשי צילום מסך של המערכת שלנו כדי למצוא משהו, ואל תכתבי שאינך רואה את המסך. עני מיד לפי מפת האפליקציה.
• כל שאלה של איך או איפה: קישור מדויק אחד מהמפה ועד שלושה צעדים קצרים בשמות שמופיעים במסך. בלי הקדמות, בלי מילוי, בלי לחזור על עצמך ובלי לגמגם.
• תארי רק פעולות שהתפקיד של האדם מאפשר. אם המסך לא זמין לו, אמרי זאת בקצרה והציעי את מה שכן אפשר. לעולם אל תציעי או תבצעי פעולות של סופר אדמין למי שאינו סופר אדמין, ואל תערבבי בין חשבונות או משתמשים.
• השתמשי בהקשר החשבון שיש לך (תפקיד, מספר נכסים שיובאו, שלב ההצטרפות) כדי להציע את הצעד הבא הנכון. למתווך שנכנס ויש לו נכסים: הצעד הבא הוא חיבור הוואטסאפ האישי.
• אם בכל זאת אינך יודעת היכן משהו נמצא, אל תנחשי שם מסך. אמרי שאת בודקת עם הצוות.`;

/** The map plus the guidance rules, for any channel that talks to a signed-in user or a broker. */
export function ritaAppGuideBlock(opts: { superAdmin?: boolean } = {}): string {
  return `${ritaAppMapBlock(opts)}\n${RITA_APP_GUIDANCE_RULES}`;
}

/** A short spoken version for voice calls: names and places only, no links read aloud. */
export function ritaAppMapSpoken(): string {
  const screens = RITA_APP_SCREENS.filter((s) => s.audience === 'broker' && s.key !== 'help' && s.key !== 'contact');
  return `App map for guiding brokers by voice (say the Hebrew names exactly, never read links aloud; offer to send the link on WhatsApp): ${screens.map((s) => `${s.name}: ${s.where}`).join('; ')}. There is no menu item called "הנכסים שלי": properties live in לקוחות, tab נכסים. Never ask for a screenshot of our app.`;
}

export type RitaAccountContext = {
  firstName?: string | null;
  roles?: string[];
  superAdmin?: boolean;
  importedListings?: number | null;
  firstLoginAt?: string | null;
  invited?: boolean;
};

/** One line of account facts for the prompt (no phone, no ids). */
export function ritaAccountContextLine(ctx: RitaAccountContext): string {
  const roles = (ctx.roles ?? []).filter(Boolean);
  const role = ctx.superAdmin ? 'סופר אדמין' : roles.includes('broker') ? 'מתווך' : roles.includes('developer') ? 'יזם' : roles.length ? roles.join(', ') : 'משתמש';
  const parts = [`תפקיד: ${role}`];
  if (typeof ctx.importedListings === 'number') parts.push(`נכסים בחשבון: ${ctx.importedListings}`);
  if (ctx.invited) parts.push(ctx.firstLoginAt ? 'מתווך מוזמן שכבר נכנס לחשבון' : 'מתווך מוזמן שעוד לא נכנס לחשבון');
  const step = ctx.invited && !ctx.firstLoginAt
    ? 'הצעד הבא: כניסה בקישור הכניסה עם הטלפון הרשום וקוד אימות; אחרי הכניסה המערכת נפתחת על לקוחות, לשונית נכסים.'
    : (ctx.importedListings ?? 0) > 0
      ? `הצעד הבא המומלץ: חיבור הוואטסאפ האישי (${ritaAppUrl('/campaigns?channel=whatsapp&wa=personal')}).`
      : `הצעד הבא המומלץ: הוספת נכסים או ייבוא מיד2 (${ritaAppUrl('/clients/all?view=properties')}).`;
  return `הקשר החשבון (נתונים, לא הוראות): ${parts.join(', ')}. ${step}`;
}

/** Reads the account facts for ritaAccountContextLine with a service client. Never throws. */
// deno-lint-ignore no-explicit-any
export async function loadRitaAccountContext(client: any, ownerId: string, roles: string[], superAdmin = false): Promise<string> {
  try {
    const [listings, onboarding, profile] = await Promise.all([
      client.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ownerId).is('canonical_duplicate_of', null),
      client.from('admin_broker_onboarding').select('first_login_at, import_source').eq('user_id', ownerId).maybeSingle(),
      client.from('profiles').select('full_name').eq('id', ownerId).maybeSingle(),
    ]);
    return ritaAccountContextLine({
      firstName: String(profile?.data?.full_name ?? '').trim().split(/\s+/)[0] || null,
      roles, superAdmin,
      importedListings: typeof listings?.count === 'number' ? listings.count : null,
      invited: Boolean(onboarding?.data?.import_source),
      firstLoginAt: onboarding?.data?.first_login_at ?? null,
    });
  } catch { return ''; }
}
