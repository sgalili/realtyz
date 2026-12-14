import { test, type Page } from '@playwright/test';
import { signInTestBroker } from './session';
import { inspectText, installSafety, record, watchErrors } from './checks';

// Focused check of the latest changes only (campaign stepper, send button, campaign cards,
// chat return, red X, Grow settings). Run: npx playwright test -c tester recent
test.use({ video: process.env.TESTER_VIDEO === '0' ? 'off' : 'on' });

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => undefined);
  await page.waitForTimeout(700);
  // Onboarding and announcement popups cover the page: close them the way a person would.
  for (let i = 0; i < 3; i++) {
    const dialog = page.locator('[role="dialog"][data-site-dialog="true"]:visible').first();
    if (!(await dialog.isVisible().catch(() => false))) break;
    const skip = dialog.getByText('אל תציג לי את זה יותר');
    if (await skip.isVisible().catch(() => false)) await skip.click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}
const visible = (locator: ReturnType<Page['locator']>) => locator.isVisible().catch(() => false);
const passed: string[] = [];
const ok = (text: string) => passed.push(text);

async function textIssues(page: Page, path: string, area: string, view: string, errors: ReturnType<typeof watchErrors>) {
  const issues = [...errors.take(), ...(await inspectText(page))];
  if (issues.length) await record(page, { page: path, area, severity: issues.some((i) => /שגיאה|שרת|נכשלה/.test(i)) ? 'שבור' : 'חשוד', issue: issues.join(' | '), action: 'לתקן לפי הפירוט' }, view);
}

async function stepper(page: Page, view: string, errors: ReturnType<typeof watchErrors>) {
  const path = '/campaigns?tab=broadcast&channel=whatsapp&wa=personal';
  await page.goto(path); await settle(page);
  const steps = page.getByLabel('שלבי יצירת הקמפיין');
  if (!(await visible(steps))) { await record(page, { page: path, area: 'שלבי הקמפיין', severity: 'חשוד', issue: 'עיגולי השלבים לא מוצגים', action: 'לבדוק שהוואטסאפ האישי מחובר בחשבון' }, view); return; }
  ok('עיגולי השלבים מוצגים');
  if (await visible(page.getByRole('button', { name: 'לשלב הקודם' }))) await record(page, { page: path, area: 'שלב ראשון', severity: 'שבור', issue: '"הקודם" מוצג בשלב הראשון', action: 'להסתיר את "הקודם" בשלב הראשון' }, view);
  else ok('בשלב הראשון אין "הקודם"');
  const tile = page.getByRole('button', { name: 'אנשי קשר', exact: true }).first();
  if (await visible(tile)) {
    await tile.click(); await page.waitForTimeout(800);
    const prev = page.getByRole('button', { name: 'לשלב הקודם' });
    if (!(await visible(prev))) await record(page, { page: path, area: 'מעבר שלב', severity: 'שבור', issue: 'אחרי בחירת יעד לא מוצג "הקודם"', action: 'לבדוק את המעבר לשלב הנמענים' }, view);
    else {
      ok('"הקודם" מופיע אחרי בחירת יעד');
      await prev.click(); await page.waitForTimeout(600);
      if (await visible(page.getByRole('button', { name: 'לשלב הבא' }))) ok('"הבא" מופיע בחזרה לשלב שכבר נבחר');
      else await record(page, { page: path, area: 'חזרה שלב', severity: 'חשוד', issue: 'אחרי חזרה לא מוצג "הבא"', action: 'לבדוק את הצגת "הבא"' }, view);
    }
  }
  await textIssues(page, path, 'יצירת קמפיין', view, errors);
}

async function cards(page: Page, view: string, errors: ReturnType<typeof watchErrors>) {
  const path = '/campaigns?channel=whatsapp&wa=personal&view=campaigns';
  await page.goto(path); await settle(page);
  if (!(await visible(page.getByRole('tablist', { name: 'מצב הקמפיינים' })))) { await record(page, { page: path, area: 'רשימת קמפיינים', severity: 'שבור', issue: 'לשוניות הקמפיינים לא מוצגות', action: 'לבדוק את טעינת הרשימה' }, view); return; }
  ok('לשוניות נשלחו, בתור ומתוזמנים מוצגות');
  if (await page.getByText('הודעה אחת').count()) await record(page, { page: path, area: 'כרטיסייה', severity: 'שבור', issue: 'מוצג "הודעה אחת"', action: 'להציג מונה רק מ-2 הודעות' }, view);
  else ok('אין "הודעה אחת" בכרטיסיות');
  const collapsedX = await page.locator('article[data-batch] header [aria-label="הסרה מהרשימה"]').count();
  if (collapsedX) await record(page, { page: path, area: 'כרטיסייה סגורה', severity: 'שבור', issue: 'מוצג X בכרטיסייה סגורה', action: 'להסיר את ה-X מהכרטיסייה הסגורה' }, view);
  else ok('אין X בכרטיסיות סגורות');
  const header = page.locator('article[data-batch] header').first();
  if (!(await visible(header))) { await record(page, { page: path, area: 'כרטיסיות', severity: 'חשוד', issue: 'אין כרטיסיות שנשלחו לבדיקה', action: 'לשלוח הודעת בדיקה לאיש קשר פנימי ולהריץ שוב' }, view); return; }
  await header.click(); await page.waitForTimeout(700);
  if ((await header.getAttribute('aria-expanded')) === 'true') ok('לחיצה פותחת כרטיסייה');
  else await record(page, { page: path, area: 'כרטיסייה', severity: 'שבור', issue: 'הכרטיסייה לא נפתחת', action: 'לבדוק את פתיחת הכרטיסייה' }, view);
  const redX = page.locator('article[data-batch] [aria-label="הסרה מהרשימה"]:visible').first();
  if (await visible(redX)) {
    const red = await redX.evaluate((el) => el.className.includes('destructive'));
    if (red) ok('ה-X בכרטיסייה הפתוחה אדום'); else await record(page, { page: path, area: 'X הסרה', severity: 'חשוד', issue: 'ה-X אינו אדום', action: 'לצבוע את ה-X באדום' }, view);
    await redX.click(); await page.waitForTimeout(500);
    const dialog = page.getByRole('alertdialog');
    if (await visible(dialog)) { ok('ה-X פותח חלונית אישור'); await dialog.getByRole('button', { name: /חזרה|ביטול/ }).first().click({ timeout: 3000 }).catch(() => page.keyboard.press('Escape')); }
    else await record(page, { page: path, area: 'X הסרה', severity: 'שבור', issue: 'ה-X לא פתח חלונית אישור', action: 'לבדוק את חלונית ההסרה' }, view);
  }
  const chat = page.locator('article[data-batch] button[aria-label^="ההודעה בצ׳אט עם"]:visible').first();
  if (await visible(chat)) {
    const color = await chat.evaluate((el) => getComputedStyle(el).color);
    ok(`כפתור הצ׳אט מוצג (צבע ${color})`);
    const scrollBefore = await page.evaluate(() => (document.querySelector('main') as HTMLElement | null)?.scrollTop ?? window.scrollY);
    await chat.click(); await settle(page);
    if (/\/inbox/.test(page.url()) && /waChat=/.test(page.url())) {
      ok('הצ׳אט נפתח על השיחה הנכונה');
      if (/message=/.test(page.url())) {
        const highlighted = await page.locator('[data-message-id]').count();
        if (highlighted) ok('ההודעה מסומנת בצ׳אט'); else await record(page, { page: '/inbox', area: 'הודעה בצ׳אט', severity: 'חשוד', issue: 'ההודעה לא נמצאה בצ׳אט', action: 'לבדוק את הגלילה להודעה' }, view);
      }
      const back = page.locator('header button[aria-label^="חזרה"]:visible').first();
      if (await visible(back)) {
        await back.click(); await settle(page);
        if (/\/campaigns/.test(page.url())) {
          const scrollAfter = await page.evaluate(() => (document.querySelector('main') as HTMLElement | null)?.scrollTop ?? window.scrollY);
          ok(`החזרה מהצ׳אט חוזרת לעמוד הקמפיינים (גלילה ${Math.round(scrollBefore)} ← ${Math.round(scrollAfter)})`);
        } else await record(page, { page: '/inbox', area: 'חזרה מהצ׳אט', severity: 'שבור', issue: `החזרה הובילה ל-${new URL(page.url()).pathname}`, action: 'לבדוק את החזרה לעמוד הקמפיינים' }, view);
      }
    } else await record(page, { page: path, area: 'כפתור צ׳אט', severity: 'שבור', issue: 'הכפתור לא פתח את השיחה', action: 'לבדוק את הקישור לצ׳אט' }, view);
  }
  await textIssues(page, path, 'כרטיסיות קמפיין', view, errors);
}

async function grow(page: Page, view: string, errors: ReturnType<typeof watchErrors>) {
  const path = '/super-admin?section=finance';
  await page.goto(path); await settle(page);
  const title = page.getByText('הגדרות תשלום · Grow דרך Make');
  if (!(await visible(title))) { await record(page, { page: path, area: 'הגדרות Grow', severity: 'שבור', issue: 'הגדרות התשלום לא מוצגות (ייתכן שהחשבון אינו סופר אדמין)', action: 'לבדוק הרשאת סופר אדמין לחשבון הבדיקה' }, view); return; }
  ok('הגדרות Grow מוצגות בפיננסי');
  if (!(await visible(page.getByRole('radiogroup', { name: 'סביבת Grow' })))) await title.click().catch(() => undefined);
  const live = await page.getByRole('radio', { name: /Grow Live/ }).getAttribute('aria-checked').catch(() => null);
  ok(`סביבה מסומנת: ${live === 'true' ? 'Live' : 'Sandbox'}`);
  const badge = await page.getByText(/Make מחובר|Make טרם חובר|מצב החיבור אינו זמין/).first().textContent().catch(() => '');
  ok(`מצב Make: ${badge}`);
  if (await visible(page.getByText('בדיקת מסלול מלא, בדיקות וחי'))) ok('בדיקת המסלול המלא מוצגת');
  else await record(page, { page: path, area: 'בדיקת מסלול', severity: 'שבור', issue: 'רכיב בדיקת המסלול המלא חסר', action: 'לוודא שהפריסה של Lovable עדכנית' }, view);
  await textIssues(page, path, 'הגדרות Grow', view, errors);
}

test('בדיקת השינויים האחרונים', async ({ page }, info) => {
  const view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  await installSafety(page);
  await signInTestBroker(page);
  const errors = watchErrors(page);
  await page.goto('/'); await settle(page);
  if (/\/auth/.test(page.url())) { await record(page, { page: '/', area: 'כניסה', severity: 'שבור', issue: 'הבודק לא נכנס לחשבון', action: 'לבדוק את TESTER_PHONE ואת tester-session' }, view); return; }
  await test.step('שלבי יצירת קמפיין', () => stepper(page, view, errors));
  await test.step('כרטיסיות קמפיין, X אדום וחזרה מהצ׳אט', () => cards(page, view, errors));
  await test.step('הגדרות Grow', () => grow(page, view, errors));
  await info.attach('passed', { body: passed.map((p) => `${view}: ${p}`).join('\n') });
  const { appendFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  appendFileSync(join(import.meta.dirname, 'report', 'passed.txt'), passed.map((p) => `${view}: ${p}`).join('\n') + '\n');
});
