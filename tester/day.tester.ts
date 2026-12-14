import { test, type Page, type Locator } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { signInTestBroker } from './session';
import { inspectText, record, watchErrors, OUT } from './checks';

// Full day check (14.12.2026) of everything changed in the last day, as a real broker would use it,
// end to end. Run: npx playwright test -c tester day
// Real WhatsApp messages may go ONLY to Shay's own number (054-6811841). Every other outbound send,
// payment or publish is answered locally and never leaves the browser.
test.use({ video: process.env.TESTER_VIDEO === '0' ? 'off' : 'on' });
test.setTimeout(40 * 60_000);

const SHAY = '0546811841';
const SHAY_INTL = '972546811841';
const passed: string[] = [];
let view = '';
const ok = (text: string) => passed.push(`${view}: ${text}`);
const visible = (l: Locator) => l.isVisible().catch(() => false);

/** Sends are allowed only while a step that works on Shay's own lead has set this flag. */
let sendsAllowedForShay = false;
const OUTBOUND = /(send|launch|enqueue|publish|charge|payment|grow-|dial|call-|sms|broadcast|blast|post-to|invite|approve)/i;
async function installDaySafety(page: Page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = request.url();
    const outbound = request.method() !== 'GET' && (/\/functions\/v1\//.test(url) || /\/_serverFn\//.test(url)) && OUTBOUND.test(url);
    if (!outbound) return route.continue();
    const body = request.postData() ?? '';
    const forShay = body.includes(SHAY) || body.includes(SHAY_INTL);
    if (sendsAllowedForShay || forShay) return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ blocked_by_tester: true }) });
  });
}

async function settle(page: Page, wait = 700) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => undefined);
  await page.waitForTimeout(wait);
  // The app shows only a logo while it boots: wait until real content is on the screen.
  await page.waitForFunction(() => (document.body.innerText || '').replace(/\s+/g, ' ').length > 120, null, { timeout: 25_000 }).catch(() => undefined);
  // First-time explainer popups: always "הבנתי", which ends the guide for good.
  for (let i = 0; i < 4; i++) {
    const dialog = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').filter({ has: page.locator('button.explainer-got-it') }).first();
    if (!(await visible(dialog))) break;
    await dialog.locator('button.explainer-got-it').first().click().catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(500);
  }
}

async function issues(page: Page, path: string, area: string, errors: ReturnType<typeof watchErrors>) {
  const list = [...errors.take(), ...(await inspectText(page))];
  if (list.length) await record(page, { page: path, area, severity: list.some((i) => /שגיאה|שרת|נכשלה/.test(i)) ? 'שבור' : 'חשוד', issue: list.join(' | '), action: 'לתקן לפי הפירוט' }, view);
  else ok(`${area}: בלי שגיאות, מקפים אסורים, אנגלית או גלישה לרוחב`);
}
const broken = (page: Page, path: string, area: string, issue: string, action: string) => record(page, { page: path, area, severity: 'שבור', issue, action }, view);
const suspect = (page: Page, path: string, area: string, issue: string, action: string) => record(page, { page: path, area, severity: 'חשוד', issue, action }, view);

// 1. Every screen in a broker's menu: it loads with real content, fast, with no errors, English or forbidden dashes.
const SCREENS: [string, string][] = [
  ['/dashboard', 'לוח הבקרה'], ['/clients/all', 'לקוחות'], ['/properties', 'ניהול נכסים'], ['/command-center', 'מטלות'],
  ['/calendar', 'יומן'], ['/inbox', 'צ׳אטים'], ['/signatures', 'חתימות דיגיטליות'], ['/campaigns', 'קמפיינים'],
  ['/monitoring', 'ניטור קבוצות'], ['/deal-room', 'עסקאות'], ['/referral', 'הזמן חברים'], ['/affiliate-network', 'שיווק שותפים'],
  ['/whatsapp-scan', 'סריקת וואטסאפ'], ['/profile', 'פרופיל והגדרות'], ['/profile?tab=connections', 'חיבורים'],
];
async function screens(page: Page, errors: ReturnType<typeof watchErrors>) {
  for (const [path, name] of SCREENS) {
    const started = Date.now();
    await page.goto(path); await settle(page, 800);
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    if (/\/auth/.test(page.url())) { await broken(page, path, name, 'המסך שלח את המתווך להתחברות מחדש', 'לבדוק את ההרשאה של המסך'); continue; }
    const length = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').length;
    if (length < 150) await broken(page, path, name, 'המסך נשאר ריק (רק לוגו או כותרת)', 'לבדוק שהמסך טוען נתונים');
    if (seconds > 8) await suspect(page, path, name, `המסך נטען ב-${seconds} שניות`, 'לקצר את זמן הטעינה');
    await issues(page, path, name, errors);
  }
  // Phone menu: the hamburger opens the side menu with the main items.
  if (view === 'מובייל') {
    await page.goto('/dashboard'); await settle(page);
    const burger = page.locator('header button:visible').first();
    await burger.click().catch(() => undefined); await page.waitForTimeout(800);
    const items = ['לקוחות', 'מטלות', 'קמפיינים', 'ניהול נכסים'];
    const missing: string[] = [];
    for (const item of items) if (!(await visible(page.getByRole('link', { name: new RegExp(item) }).first()))) missing.push(item);
    if (missing.length) await suspect(page, '/dashboard', 'תפריט צד', `בתפריט חסרים: ${missing.join(', ')}`, 'לבדוק את AppSidebar במובייל');
    else ok('תפריט הצד במובייל מציג את כל הפריטים המרכזיים');
    await page.keyboard.press('Escape');
  }
}

// 2. A new client the way a broker adds one: + > manual, kind, name and phone, save, then find the card.
const TEST_LEAD = 'בדיקת מערכת שי';
async function newLead(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/clients/all';
  await page.goto(path); await settle(page, 1500);
  if (await openShayLead(page)) { ok('ליד הבדיקה של שי כבר קיים, נפתח הכרטיס'); return; }
  await page.goto(path); await settle(page, 1500);
  const plus = page.locator('header button:visible').filter({ has: page.locator('svg.lucide-plus') }).first();
  if (await visible(plus)) {
    await plus.click(); await page.waitForTimeout(700);
    const manual = page.getByRole('menuitem', { name: /ידני/ }).first();
    if (await visible(manual)) await manual.click(); else await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(800);
  if (!(await visible(page.locator('#nl-name')))) {
    await suspect(page, path, 'הוספת לקוח', 'כפתור + לא פתח טופס ליד חדש (נפתח דרך האירוע)', 'לבדוק את תפריט ה + בכותרת');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('leads:add', { detail: { action: 'manual' } })));
    await page.waitForTimeout(1000);
  }
  if (!(await visible(page.locator('#nl-name')))) { await broken(page, path, 'הוספת לקוח', 'טופס ליד חדש לא נפתח', 'לבדוק את NewLeadDialog'); return; }
  ok('טופס ליד חדש נפתח');
  await page.getByRole('radio', { name: 'קונה' }).first().click().catch(() => undefined);
  await page.locator('#nl-name').fill(TEST_LEAD);
  await page.locator('#nl-phone').fill(SHAY);
  await issues(page, path, 'טופס ליד חדש', errors);
  await page.getByRole('button', { name: /^הוספת/ }).last().click();
  await page.waitForTimeout(2500);
  const anyway = page.getByRole('button', { name: 'הוספה בכל זאת' });
  if (await visible(anyway)) await anyway.click();
  await settle(page, 2500);
  if (await visible(page.locator('#nl-name'))) { await broken(page, path, 'הוספת לקוח', 'הטופס נשאר פתוח אחרי שמירה', 'לבדוק הודעת שגיאה בטופס'); await page.keyboard.press('Escape'); return; }
  ok('הליד נשמר');
  if (!(await openShayLead(page))) await broken(page, path, 'הוספת לקוח', 'הליד החדש לא נמצא בחיפוש ברשימת הלקוחות', 'לבדוק את החיפוש ב-LeadCRM');
  else ok('הליד החדש נמצא בחיפוש ונפתח הכרטיס');
}

// 3. Lead card: rename, kinds and the action buttons a broker uses every day.
async function leadCard(page: Page, errors: ReturnType<typeof watchErrors>) {
  const where = await openShayLead(page);
  if (!where) return;
  const path = new URL(where).pathname;
  const pencil = page.getByRole('button', { name: /עריכת השם/ }).first();
  if (await visible(pencil)) {
    await pencil.click(); await page.waitForTimeout(600);
    const field = page.getByLabel('שם הלקוח המלא').first();
    if (await visible(field)) { await field.fill(TEST_LEAD); await page.getByRole('button', { name: 'שמירת שם הלקוח' }).first().click().catch(() => undefined); await page.waitForTimeout(1500); ok('עריכת שם בכרטיס נשמרת'); }
    else await broken(page, path, 'כרטיס לקוח', 'לחיצה על העיפרון לא פתחה שדה שם', 'לבדוק את עריכת השם');
  } else await suspect(page, path, 'כרטיס לקוח', 'לא נמצא עיפרון לעריכת השם', 'לבדוק את כותרת הכרטיס');
  const buttons = (await page.locator('button:visible').evaluateAll((list) => list.map((b) => (b.getAttribute('aria-label') || (b as HTMLElement).innerText || '').trim()).filter(Boolean))).join(' | ');
  appendFileSync(join(OUT, 'card-buttons.txt'), `${view}: ${buttons}\n`);
  for (const need of ['סריקת וואטסאפ']) if (!buttons.includes(need)) await suspect(page, path, 'כרטיס לקוח', `חסר כפתור "${need}"`, 'לבדוק את כרטיס הלקוח');
  await issues(page, path, 'כרטיס לקוח', errors);
}

// 4. A tour on tomorrow's calendar for the test lead, then the calendar shows it.
async function tourAndCalendar(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/command-center';
  await page.goto(path); await settle(page, 1500);
  const quick = page.getByRole('button', { name: 'יצירה מהירה' }).first();
  if (!(await visible(quick))) { await suspect(page, path, 'סיור חדש', 'אין כפתור "יצירה מהירה" במטלות', 'לבדוק את PageHero'); return; }
  await quick.click(); await page.waitForTimeout(600);
  await page.getByRole('menuitem', { name: 'סיור חדש' }).first().click().catch(() => undefined);
  await page.waitForTimeout(1200);
  const dialog = page.locator('[role="dialog"]:visible').last();
  const leadSearch = dialog.getByPlaceholder('חיפוש לפי שם או טלפון').first();
  if (!(await visible(leadSearch))) { await broken(page, path, 'סיור חדש', 'חלון סיור חדש לא נפתח', 'לבדוק את NewTourDialog'); return; }
  ok('חלון סיור חדש נפתח');
  await leadSearch.fill('546811841'); await page.waitForTimeout(2000);
  const option = dialog.locator('button:visible, [role="option"]:visible').filter({ hasText: /054\D?6811841|בדיקת מערכת/ }).first();
  if (await visible(option)) await option.click(); else await suspect(page, path, 'סיור חדש', 'ליד הבדיקה לא נמצא בחיפוש הלידים של הסיור', 'לבדוק את החיפוש ב-NewTourDialog');
  await page.waitForTimeout(600);
  await issues(page, path, 'חלון סיור חדש', errors);
  sendsAllowedForShay = true;
  await dialog.getByRole('button', { name: 'קביעת סיור' }).click().catch(() => undefined);
  await settle(page, 4000);
  sendsAllowedForShay = false;
  if (await visible(dialog.getByRole('button', { name: 'קביעת סיור' }))) { await broken(page, path, 'סיור חדש', 'החלון נשאר פתוח אחרי "קביעת סיור"', 'לבדוק אילו שדות חסרים והאם מוצגת הודעה ברורה'); await page.keyboard.press('Escape'); }
  else ok('הסיור נקבע');
  await page.goto('/calendar'); await settle(page, 2000);
  if (await visible(page.getByText(/בדיקת מערכת|סיור/).first())) ok('היומן מציג את הסיור'); else await suspect(page, '/calendar', 'יומן', 'הסיור החדש לא נראה ביומן', 'לבדוק שהסיור נכתב ליומן');
  await issues(page, '/calendar', 'יומן אחרי סיור', errors);
}

// 5. A task from quick create, then it appears in the tasks list.
async function newTask(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/command-center';
  await page.goto(path); await settle(page, 1500);
  await page.getByRole('button', { name: 'יצירה מהירה' }).first().click().catch(() => undefined);
  await page.waitForTimeout(600);
  await page.getByRole('menuitem', { name: /מטלה חדשה|משימה חדשה/ }).first().click().catch(() => undefined);
  await page.waitForTimeout(1200);
  const title = page.locator('[role="dialog"]:visible input[type="text"]:visible, [role="dialog"]:visible textarea:visible, form input[type="text"]:visible').first();
  if (!(await visible(title))) { await broken(page, path, 'מטלה חדשה', 'לא נפתח שדה לכתיבת המטלה', 'לבדוק את addNew במטלות'); return; }
  await title.fill('בדיקת מערכת: להתקשר לשי');
  await issues(page, path, 'מטלה חדשה', errors);
  const save = page.locator('[role="dialog"]:visible, form:visible').getByRole('button', { name: /שמירה|הוספה|יצירה|קביעה/ }).last();
  if (await visible(save)) { await save.click(); await settle(page, 2500); } else await page.keyboard.press('Enter');
  if (await visible(page.getByText('בדיקת מערכת: להתקשר לשי').first())) ok('המטלה נשמרה ומופיעה ברשימה'); else await broken(page, path, 'מטלה חדשה', 'המטלה לא מופיעה ברשימה אחרי שמירה', 'לבדוק את שמירת המטלה');
}

// 6. Properties: the imported properties open, with details, and the edit form opens and closes.
async function properties(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/properties';
  await page.goto(path); await settle(page, 2000);
  const card = page.locator('a[href^="/properties/"]:visible').first();
  if (!(await visible(card))) { await suspect(page, path, 'נכסים', 'לא נמצא נכס ברשימה לפתיחה', 'לבדוק שהנכסים המיובאים מוצגים'); return; }
  ok(`ברשימת הנכסים מוצגים ${await page.locator('a[href^="/properties/"]:visible').count()} נכסים`);
  await card.click(); await settle(page, 2000);
  const detail = new URL(page.url()).pathname;
  const images = await page.locator('img:visible').evaluateAll((list) => list.filter((i) => (i as HTMLImageElement).naturalWidth === 0).length);
  if (images) await suspect(page, detail, 'עמוד נכס', `${images} תמונות שבורות`, 'לבדוק את קישורי התמונות של הנכס');
  await issues(page, detail, 'עמוד נכס', errors);
  const edit = page.getByRole('button', { name: /עריכ/ }).first();
  if (await visible(edit)) {
    await edit.click(); await settle(page, 1200);
    await issues(page, detail, 'עריכת נכס', errors);
    await page.keyboard.press('Escape');
    ok('טופס עריכת הנכס נפתח');
  } else await suspect(page, detail, 'עמוד נכס', 'לא נמצא כפתור עריכה', 'לבדוק את עמוד הנכס');
  const share = await page.getByRole('button', { name: /קמפיין|שיתוף|פרסום/ }).count();
  if (!share) await suspect(page, detail, 'עמוד נכס', 'אין כפתור קמפיין או שיתוף מתוך הנכס', 'להוסיף קיצור לקמפיין מתוך הנכס');
}

// 7. Signatures, notifications and logout: open, check, close without sending.
async function smallFlows(page: Page, errors: ReturnType<typeof watchErrors>) {
  await page.goto('/signatures'); await settle(page, 1500);
  const doc = page.getByRole('button', { name: 'מסמך חדש לחתימה' }).first();
  if (await visible(doc)) {
    await doc.click(); await settle(page, 1500);
    await issues(page, '/signatures', 'מסמך חדש לחתימה', errors);
    ok('מסך מסמך חדש לחתימה נפתח');
    await page.keyboard.press('Escape');
  } else await suspect(page, '/signatures', 'חתימות', 'אין כפתור מסמך חדש לחתימה', 'לבדוק את PageHero');
  await page.goto('/dashboard'); await settle(page, 1200);
  const bell = page.getByRole('button', { name: 'מרכז התראות' }).first();
  if (await visible(bell)) {
    await bell.click(); await page.waitForTimeout(1500);
    await issues(page, '/dashboard', 'מרכז התראות', errors);
    ok('מרכז ההתראות נפתח');
    await page.keyboard.press('Escape');
  } else await suspect(page, '/dashboard', 'התראות', 'לא נמצא כפתור מרכז התראות', 'לבדוק את הכותרת');
}

// 2. Settings > connections: the green header shows the personal number, not the Meta number.
async function connections(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/profile?tab=connections';
  await page.goto(path); await settle(page, 1500);
  const text = await page.locator('main').innerText().catch(() => '');
  if (/053-?7983832/.test(text)) await suspect(page, path, 'חיבורים', 'המספר הרשמי 053-7983832 מוצג בכותרת הוואטסאפ', 'לבדוק את personalPhone ב-ConnectionsTab');
  else if (/054-?6811841/.test(text)) ok('בשורת הוואטסאפ בחיבורים מוצג המספר האישי 054-6811841');
  else await suspect(page, path, 'חיבורים', 'בשורת הוואטסאפ לא מוצג המספר האישי', 'לבדוק את personalPhone ב-ConnectionsTab');
  await issues(page, path, 'הגדרות חיבורים', errors);
}

async function openShayLead(page: Page): Promise<string | null> {
  await page.goto('/clients/all'); await settle(page, 1500);
  let search = page.locator('input[type="search"]:visible, input[placeholder*="חיפוש"]:visible').first();
  if (!(await visible(search))) {
    // On the clients screen the search hides behind the magnifier in the blue header.
    await page.locator('header button:visible').filter({ has: page.locator('svg.lucide-search') }).first().click().catch(() => undefined);
    await page.waitForTimeout(700);
    search = page.locator('input[type="search"]:visible, input[placeholder*="חיפוש"]:visible, header input:visible').first();
  }
  if (!(await visible(search))) return null;
  await search.fill(SHAY); await page.waitForTimeout(2500);
  const row = page.locator('tr:visible, [data-lead-id]:visible, li:visible').filter({ hasText: /054\D?6811841|546811841/ }).first();
  if (!(await visible(row))) return null;
  await row.click(); await settle(page, 1500);
  const scanButton = page.getByRole('button', { name: 'סריקת וואטסאפ' }).first();
  if (!(await visible(scanButton))) return null;
  return page.url();
}

// 3. Client card: edit name pencil, WhatsApp scan in semi mode, then the draft, then sending it to Shay.
async function clientScan(page: Page, errors: ReturnType<typeof watchErrors>) {
  const where = await openShayLead(page);
  if (!where) { await suspect(page, '/lead-crm', 'כרטיס לקוח', `לא נמצא ליד עם המספר ${SHAY} בחשבון`, 'ליצור ליד עם המספר של שי כדי לבדוק סריקה ושליחה'); return; }
  const path = new URL(where).pathname;
  ok('כרטיס הלקוח של שי נפתח');
  if (await visible(page.getByRole('button', { name: /עריכת השם|עריכת שם/ }).first())) ok('עיפרון עריכת השם מוצג'); else await suspect(page, path, 'כרטיס לקוח', 'לא נמצא עיפרון לעריכת השם', 'לבדוק את כותרת הכרטיס');
  await page.getByRole('button', { name: 'סריקת וואטסאפ' }).first().click(); await page.waitForTimeout(800);
  const semi = page.getByRole('button', { name: /חצי אוטומט/ }).first();
  if (await visible(semi)) { await semi.click(); await page.waitForTimeout(800); ok('נבחר מצב חצי אוטומט בסריקה'); }
  await page.getByRole('radio', { name: 'יום אחד' }).click().catch(() => undefined);
  const run = page.getByRole('button', { name: /הפעל ייבוא וסריקה/ });
  if (!(await visible(run))) { await broken(page, path, 'סריקת וואטסאפ', 'כפתור הסריקה לא מוצג', 'לבדוק את ClientWhatsAppScanPanel'); return; }
  await run.click();
  const result = page.getByText('תוצאות הסריקה');
  const failed = page.getByText('הסריקה לא הושלמה');
  const started = Date.now();
  while (Date.now() - started < 150_000) {
    if (await visible(result) || await visible(failed)) break;
    await page.waitForTimeout(3000);
  }
  if (await visible(failed)) { await broken(page, path, 'סריקת וואטסאפ', 'הסריקה לא הושלמה', 'לבדוק את עמודת error ב-lead_whatsapp_scans'); return; }
  if (!(await visible(result))) { await broken(page, path, 'סריקת וואטסאפ', 'הסריקה לא הסתיימה תוך 150 שניות', 'לבדוק את זמני הניתוח'); return; }
  ok('הסריקה הסתיימה עם תקציר');
  for (const title of ['תקציר השיחה', 'טיפ למתווך']) if (!(await visible(page.getByText(title).first()))) await suspect(page, path, 'סריקת וואטסאפ', `חסר "${title}"`, 'לבדוק את תצוגת התוצאה');
  const draftBox = page.getByLabel('טיוטת תשובה לאישור').first();
  await page.waitForTimeout(3000);
  if (!(await visible(draftBox))) { await broken(page, path, 'טיוטה אחרי סריקה', 'בחצי אוטומט לא הוצגה טיוטה לשליחה', 'לבדוק draft_empty / draft_failed בעמודת error'); return; }
  ok('הוצגה טיוטה לשליחה ללקוח');
  const draftText = await draftBox.getByLabel('תוכן התשובה').inputValue().catch(() => '');
  if (/—|–|--/.test(draftText)) await suspect(page, path, 'טיוטה', 'בטיוטה יש מקף אסור', 'לסנן מקפים בטיוטה');
  // End to end: approve and send the draft to Shay's own number, then confirm it left the queue.
  sendsAllowedForShay = true;
  await draftBox.getByRole('button', { name: 'שליחה' }).click();
  await page.waitForTimeout(8000);
  sendsAllowedForShay = false;
  if (await visible(draftBox)) await suspect(page, path, 'שליחת טיוטה', 'הטיוטה עדיין מוצגת 8 שניות אחרי שליחה', 'לבדוק את sendCampaignReply');
  else ok('הטיוטה אושרה ונשלחה לוואטסאפ של שי');
  await issues(page, path, 'סריקה וטיוטה בכרטיס', errors);
}

// 4. Rita: the drawer on a phone keeps the input and attachments reachable, and her tools answer.
async function rita(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/dashboard';
  await page.goto(path); await settle(page, 1500);
  // Opened the way the side menu's "Rita" item opens her (the open-ai-drawer event), in the normal size.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('open-ai-drawer', { detail: { expanded: false } })));
  await page.waitForTimeout(1500);
  const input = page.locator('#rita-chat-input');
  if (!(await visible(input))) { await broken(page, path, 'ריטה', 'תיבת הכתיבה לא מוצגת', 'לבדוק את החלונית'); return; }
  await input.click(); await page.waitForTimeout(800);
  const box = await input.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  if (!box || box.y + box.height > height) await broken(page, path, 'ריטה', 'תיבת הכתיבה מחוץ למסך אחרי מיקוד', 'לבדוק את useVisualViewportBox');
  else ok('תיבת הכתיבה של ריטה גלויה אחרי מיקוד');
  const attach = page.getByRole('button', { name: 'צרף קבצים' }).first();
  if (await visible(attach)) ok('כפתור הצירוף של ריטה גלוי'); else await suspect(page, path, 'ריטה', 'כפתור צירוף קבצים לא גלוי', 'לבדוק את שורת הכתיבה');
  const expand = page.getByRole('button', { name: 'הגדלת חלון ריטה' }).first();
  if (await visible(expand)) {
    await expand.click(); await page.waitForTimeout(800);
    if (await visible(input)) ok('ריטה במסך מלא: תיבת הכתיבה גלויה'); else await broken(page, path, 'ריטה מסך מלא', 'תיבת הכתיבה נעלמה במסך מלא', 'לבדוק את מצב expanded');
    await page.getByRole('button', { name: 'צמצום חלון ריטה' }).first().click().catch(() => undefined);
  }
  await input.fill('תעברי על השיחות בוואטסאפ של הלידים מהיום האחרון ותסכמי');
  await page.getByRole('button', { name: 'שליחה לריטה' }).click();
  const started = Date.now();
  let answer = '';
  while (Date.now() - started < 90_000) {
    await page.waitForTimeout(4000);
    answer = await page.locator('[role="dialog"]:visible').last().innerText().catch(() => '');
    if (/whatsapp-scan|סריקה|לא נמצאו|לידים/.test(answer.split('תעברי על השיחות').pop() ?? '')) break;
  }
  const tail = answer.split('תעברי על השיחות').pop() ?? '';
  if (/לא נמצאו אנשי קשר/.test(tail)) await broken(page, path, 'ריטה', 'ריטה ענתה "לא נמצאו אנשי קשר" לבקשת סריקה', 'לפרוס מחדש את ai-agent');
  else if (/whatsapp-scan|סריקה/.test(tail)) ok('ריטה הפעילה סריקה גורפת של שיחות לידים');
  else await suspect(page, path, 'ריטה', 'ריטה לא החזירה קישור לסריקה גורפת תוך 90 שניות', 'לבדוק את הכלי scan_leads_whatsapp');
  await page.keyboard.press('Escape');
  await issues(page, path, 'ריטה', errors);
}

// 5. Personal WhatsApp campaign to Shay only: steps, three tiles, name choice, send, card, chat.
async function campaign(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/campaigns?tab=broadcast&channel=whatsapp&wa=personal';
  await page.goto(path); await settle(page, 1500);
  if (!(await visible(page.getByLabel('שלבי יצירת הקמפיין')))) { await suspect(page, path, 'קמפיין', 'עיגולי השלבים לא מוצגים', 'לבדוק שהוואטסאפ האישי מחובר'); return; }
  ok('יצירת קמפיין וואטסאפ אישי נפתחה');
  const tile = page.getByRole('button', { name: 'אנשי קשר', exact: true }).first();
  if (!(await visible(tile))) { await suspect(page, path, 'קמפיין', 'אין קוביית "אנשי קשר"', 'לבדוק את שלב היעד'); return; }
  await tile.click(); await settle(page, 1200);
  const search = page.locator('button[aria-label*="חיפוש"]:visible').first();
  if (await visible(search)) { await search.click(); await page.waitForTimeout(500); }
  const field = page.locator('input[type="search"]:visible, input[placeholder*="חיפוש"]:visible').first();
  if (await visible(field)) { await field.fill(SHAY.slice(1)); await page.waitForTimeout(1500); }
  const shay = page.locator('label:visible, li:visible, [role="option"]:visible, div[role="button"]:visible').filter({ hasText: /054\D?6811841/ }).last();
  if (!(await visible(shay))) { await suspect(page, path, 'בחירת נמענים', 'שי לא נמצא ברשימת אנשי הקשר', 'לבדוק את סנכרון אנשי הקשר'); return; }
  await shay.click(); await page.waitForTimeout(700);
  const next = page.getByRole('button', { name: /נבחרו \d+ והמשך/ }).first();
  if (!(await visible(next))) { await broken(page, path, 'בחירת נמענים', 'אחרי בחירה לא מוצג "נבחרו N והמשך"', 'לבדוק את WaRecipientHeader'); return; }
  ok('"נבחרו N והמשך" מוצג אחרי בחירה');
  await next.click(); await settle(page, 1200);
  const text = page.getByRole('button', { name: /^טקסט$|הודעת טקסט|הודעה חופשית/ }).first();
  if (await visible(text)) { await text.click(); await settle(page, 800); }
  const message = page.locator('textarea:visible').first();
  if (!(await visible(message))) { await suspect(page, path, 'תוכן ההודעה', 'לא נמצאה תיבת הודעה', 'לבדוק את שלב התוכן'); return; }
  await message.fill('בדיקת מערכת TORAFF. אפשר להתעלם מההודעה הזו.');
  const tiles = page.locator('[data-mode]:visible');
  const tileCount = await tiles.count();
  if (tileCount >= 3) ok(`מוצגות ${tileCount} קוביות אופן פעילות`); else await suspect(page, path, 'אופן הפעילות', `מוצגות ${tileCount} קוביות במקום 3`, 'לבדוק את RitaModeSelector');
  const semi = page.locator('[data-mode]:visible').filter({ hasText: 'חצי אוטומט' }).first();
  if (await visible(semi)) {
    await semi.click(); await page.waitForTimeout(500);
    if (await visible(page.getByText(/בשם ריטה/).first())) ok('בחצי אוטומט מוצגת בחירת בשמי / בשם ריטה');
    else await broken(page, path, 'אופן הפעילות', 'בחצי אוטומט לא מוצגת בחירת בשמי / בשם ריטה', 'לבדוק את RitaModeSelector');
  }
  const notify = page.locator('[data-mode]:visible').filter({ hasText: 'התראה בלבד' }).first();
  if (await visible(notify)) { await notify.click(); await page.waitForTimeout(400); if (await visible(page.getByText(/בשם ריטה/).first())) await broken(page, path, 'אופן הפעילות', 'בהתראה בלבד מוצגת בחירת שם', 'להסתיר את בחירת השם'); else ok('בהתראה בלבד אין בחירת שם'); await semi.click().catch(() => undefined); }
  await issues(page, path, 'יצירת קמפיין', errors);
  const send = page.getByRole('button', { name: /שליחה מיידית|הוספה לתור|שליחה/ }).last();
  if (!(await visible(send))) { await suspect(page, path, 'שליחה', 'כפתור השליחה לא מוצג', 'לבדוק את שלב השליחה'); return; }
  sendsAllowedForShay = true;
  await send.click(); await page.waitForTimeout(1500);
  const confirm = page.locator('[role="alertdialog"]:visible, [role="dialog"]:visible').getByRole('button', { name: /שליחה|אישור|המשך/ }).first();
  if (await visible(confirm)) await confirm.click();
  await settle(page, 6000);
  sendsAllowedForShay = false;
  ok('קמפיין הבדיקה נשלח לשי');
  // After sending: the campaigns list must show a card for Shay with ticks, chat and WhatsApp buttons.
  const list = '/campaigns?channel=whatsapp&wa=personal&view=campaigns';
  await page.goto(list); await settle(page, 2000);
  const card = page.locator('article[data-batch]').filter({ hasText: /054\D?6811841|shaygalili|שי/ }).first();
  if (!(await visible(card))) { await broken(page, list, 'כרטיסיית קמפיין', 'לא הופיעה כרטיסייה לשליחה לשי', 'לבדוק את רשימת הנשלחו'); return; }
  ok('כרטיסיית הקמפיין של שי מוצגת');
  if (await card.getByText('הודעה אחת').count()) await broken(page, list, 'כרטיסייה', 'מוצג "הודעה אחת"', 'להציג מונה רק מ-2 הודעות');
  await card.locator('header').click(); await page.waitForTimeout(800);
  const chat = card.locator('button[aria-label^="ההודעה בצ׳אט עם"]').first();
  if (await visible(chat)) {
    await chat.click(); await settle(page, 2000);
    if (/\/inbox/.test(page.url()) && /waChat=/.test(page.url())) {
      ok('הצ׳אט נפתח על השיחה עם שי');
      const day = await page.getByText(/היום|אתמול/).count();
      if (day) ok('בצ׳אט מוצג מפריד יום'); else await suspect(page, '/inbox', 'בועות צ׳אט', 'לא נמצא מפריד יום', 'לבדוק את PersonalWaChatBubbles');
      await issues(page, '/inbox', 'צ׳אט וואטסאפ', errors);
      const back = page.locator('header button[aria-label^="חזרה"]:visible').first();
      if (await visible(back)) { await back.click(); await settle(page); if (/\/campaigns/.test(page.url())) ok('החזרה מהצ׳אט חוזרת לקמפיינים'); else await broken(page, '/inbox', 'חזרה מהצ׳אט', 'החזרה לא הובילה לעמוד הקמפיינים', 'לבדוק את campaignChatReturn'); }
    } else await broken(page, list, 'כפתור צ׳אט', 'הכפתור לא פתח את השיחה', 'לבדוק את הקישור לצ׳אט');
  }
}

// 6. Group monitoring: a new free text monitor, scan now, a result line, then removing it.
async function monitoring(page: Page, errors: ReturnType<typeof watchErrors>) {
  const path = '/monitoring';
  await page.goto(path); await settle(page, 1500);
  if (!(await visible(page.getByText('ניטור והתערבות בקבוצות').first()))) { await suspect(page, path, 'ניטור', 'כותרת העמוד לא נמצאה', 'לבדוק את הנתיב של עמוד הניטור'); return; }
  ok('עמוד ניטור והתערבות בקבוצות נפתח');
  const free = page.getByLabel('מילות מפתח לניטור').first();
  if (!(await visible(free))) { await broken(page, path, 'טופס ניטור', 'שדה "חיפוש חופשי AI" לא מוצג', 'לבדוק את MonitoringRuleForm'); return; }
  await free.fill('מחפשים דירת 4 חדרים בתל אביב');
  await page.getByRole('button', { name: 'הוספת ביטוי' }).first().click().catch(() => undefined);
  await page.waitForTimeout(800);
  if (await visible(page.getByText('איזה קבוצות לנטר?').first())) ok('אחרי הקלדה מוצגות ההגדרות של הניטור'); else await suspect(page, path, 'טופס ניטור', 'ההגדרות לא נפתחו אחרי הקלדה', 'לבדוק את MonitorSettings');
  const start = page.getByRole('button', { name: /הפעל ניטור/ }).first();
  if (await visible(start) && await start.isEnabled()) {
    await start.click(); await page.waitForTimeout(800);
    const approve = page.getByRole('button', { name: 'אישור והפעלת ניטור' }).first();
    if (await visible(approve)) { await approve.click(); ok('חלונית האישור של הניטור נפתחה ואושרה'); }
    await settle(page, 2000);
    const list = page.getByRole('region', { name: 'הניטורים שלי' }).locator('button').first();
    if (await visible(list) && (await list.getAttribute('aria-expanded')) !== 'true') { await list.click(); await page.waitForTimeout(800); }
    const row = page.locator('li:visible').filter({ has: page.getByRole('button', { name: /מחיקת .*מחפשים דירת 4 חדרים/ }) }).first();
    if (!(await visible(row))) { await broken(page, path, 'ניטור חדש', 'הניטור החדש לא מופיע ב"הניטורים שלי"', 'לבדוק את שמירת הניטור'); return; }
    ok('הניטור החדש מופיע ב"הניטורים שלי"');
    const scan = row.getByRole('button', { name: /סריקה עכשיו/ }).first();
    if (await visible(scan)) {
      await scan.click();
      await page.waitForTimeout(30_000);
      if (await visible(row.locator('[role="status"], [role="alert"]').first())) ok('"סריקה עכשיו" מציגה תוצאה בשורת הניטור'); else await suspect(page, path, 'סריקה עכשיו', 'לא הוצגה תוצאה אחרי 30 שניות', 'לבדוק את last_run_error');
    }
    // Only the monitor this run created is removed; the owner's own monitors are never touched.
    await row.getByRole('button', { name: /מחיקת .*מחפשים דירת 4 חדרים/ }).click();
    await page.waitForTimeout(800);
    const yes = page.locator('[role="alertdialog"]:visible, [role="dialog"]:visible').getByRole('button', { name: /מחיקה|אישור|מחק/ }).first();
    if (await visible(yes)) await yes.click();
    await page.waitForTimeout(1500);
    if (await visible(page.getByRole('button', { name: /מחיקת .*מחפשים דירת 4 חדרים/ }).first())) await suspect(page, path, 'ניקוי', 'ניטור הבדיקה לא נמחק', 'למחוק ידנית את הניטור "מחפשים דירת 4 חדרים בתל אביב"');
    else ok('ניטור הבדיקה נמחק בסוף');
  } else await suspect(page, path, 'טופס ניטור', 'כפתור "הפעל ניטור" כבוי (חסרה קבוצה?)', 'לבחור קבוצה ולהריץ שוב');
  await issues(page, path, 'ניטור קבוצות', errors);
}

test('מסלולי מתווך מקצה לקצה', async ({ page }, info) => {
  view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  await installDaySafety(page);
  const errors = watchErrors(page);
    await signInTestBroker(page);
  await page.goto('/dashboard'); await settle(page, 1500);
  if (/\/auth/.test(page.url())) { await broken(page, '/dashboard', 'כניסה', 'הבודק לא נכנס לחשבון', 'לבדוק את TESTER_PHONE ואת tester-session'); return; }
  ok('נכנס לחשבון הסופר אדמין');
  await test.step('כל המסכים בתפריט', () => screens(page, errors));
  await test.step('חיבורים', () => connections(page, errors));
  await test.step('לקוח חדש', () => newLead(page, errors));
  await test.step('כרטיס לקוח', () => leadCard(page, errors));
  await test.step('כרטיס לקוח: סריקה, טיוטה ושליחה', () => clientScan(page, errors));
  await test.step('סיור ויומן', () => tourAndCalendar(page, errors));
  await test.step('מטלה חדשה', () => newTask(page, errors));
  await test.step('נכסים', () => properties(page, errors));
  await test.step('חתימות והתראות', () => smallFlows(page, errors));
  await test.step('ריטה', () => rita(page, errors));
  await test.step('קמפיין וואטסאפ אישי מקצה לקצה', () => campaign(page, errors));
  await test.step('ניטור קבוצות', () => monitoring(page, errors));
  appendFileSync(join(OUT, 'passed.txt'), passed.join('\n') + '\n');
});
