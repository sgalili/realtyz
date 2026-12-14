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
  // First-time explainer popups: always "אל תציג לי את זה יותר", like the owner asked.
  for (let i = 0; i < 4; i++) {
    const dialog = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').filter({ hasText: 'אל תציג לי את זה יותר' }).first();
    if (!(await visible(dialog))) break;
    await dialog.getByText('אל תציג לי את זה יותר').first().click().catch(() => page.keyboard.press('Escape'));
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

// 1. Public site and SEO: one H1, crawler text hidden for people, machine endpoints.
async function publicSite(page: Page, errors: ReturnType<typeof watchErrors>) {
  for (const path of ['/', '/what-is-toraff', '/landing', '/faq', '/pricing', '/contact', '/terms', '/privacy-policy']) {
    await page.goto(path); await settle(page);
    const facts = await page.evaluate(() => {
      const h1 = [...document.querySelectorAll('h1')].filter((h) => (h as HTMLElement).offsetParent !== null || getComputedStyle(h).position === 'absolute').filter((h) => !h.closest('#site-text')).length;
      const staticText = document.getElementById('site-text');
      return { h1, staticShown: staticText ? getComputedStyle(staticText).display !== 'none' : false, canon: document.querySelectorAll('link[rel=canonical]').length, ld: document.querySelectorAll('script[type="application/ld+json"]').length };
    });
    if (facts.staticShown) await broken(page, path, 'טקסט לסורקים', 'הטקסט הסטטי לסורקים מוצג לאנשים', 'לבדוק את ה-class "js" ב-html');
    if (facts.h1 !== 1) await suspect(page, path, 'כותרות', `${facts.h1} כותרות H1 גלויות`, 'להשאיר כותרת H1 אחת');
    if (facts.canon !== 1) await broken(page, path, 'canonical', `${facts.canon} תגיות canonical`, 'להשאיר תגית אחת');
    if (!facts.ld) await suspect(page, path, 'schema.org', 'אין JSON-LD', 'לבדוק את publicPageHead');
    await issues(page, path, `עמוד ציבורי ${path}`, errors);
  }
  for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt', '/rss.xml', '/humans.txt', '/api/public/content.md', '/api/public/content.json']) {
    const response = await page.request.get(path);
    if (response.status() !== 200) await suspect(page, path, 'קבצי SEO', `החזיר ${response.status()}`, 'לבדוק את הנתיב בשרת');
    else ok(`${path} מחזיר 200`);
  }
  const html = await (await page.request.get('/faq')).text();
  if (!/id="site-text"/.test(html) || !html.includes('שאלות ותשובות')) await broken(page, '/faq', 'טקסט לסורקים', 'ה-HTML מהשרת בלי הטקסט הסטטי', 'לפרסם מחדש ולבדוק את StaticSiteText');
  else ok('ה-HTML מהשרת כולל טקסט מלא לסורקים בלי JavaScript');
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
  const search = page.locator('input[type="search"]:visible, input[placeholder*="חיפוש"]:visible').first();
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
  const text = page.getByRole('button', { name: /^טקסט$|הודעת טקסט/ }).first();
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
    await start.click(); await settle(page, 2000);
    const scan = page.getByRole('button', { name: /סריקה עכשיו/ }).first();
    if (await visible(scan)) {
      await scan.click();
      await page.waitForTimeout(30_000);
      if (await visible(page.getByText(/נמצאו|לא נמצאו|הניטור ממשיך/).first())) ok('"סריקה עכשיו" מציגה תוצאה קבועה'); else await suspect(page, path, 'סריקה עכשיו', 'לא הוצגה תוצאה אחרי 30 שניות', 'לבדוק את last_run_error');
    }
    // Only the monitor this run created is removed; the owner's own monitors are never touched.
    const mine = page.locator('li:visible, article:visible, [data-monitor-id]:visible').filter({ hasText: 'מחפשים דירת 4 חדרים בתל אביב' }).last();
    const remove = mine.locator('button[aria-label*="מחיקה"], button[aria-label*="מחיקת"]').first();
    if (await visible(remove)) { await remove.click(); const yes = page.locator('[role="alertdialog"]:visible').getByRole('button', { name: /מחיקה|אישור/ }).first(); if (await visible(yes)) { await yes.click(); ok('ניטור הבדיקה נמחק בסוף'); } }
    else await suspect(page, path, 'ניקוי', 'לא נמצא כפתור מחיקה לניטור הבדיקה', 'למחוק ידנית את הניטור "מחפשים דירת 4 חדרים בתל אביב"');
  } else await suspect(page, path, 'טופס ניטור', 'כפתור "הפעל ניטור" כבוי (חסרה קבוצה?)', 'לבחור קבוצה ולהריץ שוב');
  await issues(page, path, 'ניטור קבוצות', errors);
}

test('בדיקת יממה מלאה', async ({ page }, info) => {
  view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  await installDaySafety(page);
  const errors = watchErrors(page);
  await test.step('אתר ציבורי ו-SEO', () => publicSite(page, errors));
  await signInTestBroker(page);
  await page.goto('/dashboard'); await settle(page, 1500);
  if (/\/auth/.test(page.url())) { await broken(page, '/dashboard', 'כניסה', 'הבודק לא נכנס לחשבון', 'לבדוק את TESTER_PHONE ואת tester-session'); return; }
  ok('נכנס לחשבון הסופר אדמין');
  await test.step('חיבורים', () => connections(page, errors));
  await test.step('כרטיס לקוח: סריקה, טיוטה ושליחה', () => clientScan(page, errors));
  await test.step('ריטה', () => rita(page, errors));
  await test.step('קמפיין וואטסאפ אישי מקצה לקצה', () => campaign(page, errors));
  await test.step('ניטור קבוצות', () => monitoring(page, errors));
  appendFileSync(join(OUT, 'passed.txt'), passed.join('\n') + '\n');
});
