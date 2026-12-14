import { test, type Page } from '@playwright/test';
import { signInTestBroker } from './session';
import { inspectText, installSafety, record, watchErrors } from './checks';

// Buttons the sweep never presses: anything that sends, pays, deletes, signs out or cancels for real.
const DANGEROUS = /מחיק|מחק|יציאה|התנתק|ניתוק|שליח|שלח|תשלום|חיוב|רכיש|לרכוש|פרסום|פרסם|ביטול|הסר|חסימ|השהי|אישור והפעלה|הפעלת|התקשר|חיוג/;
// Pages every broker has, besides what the side menu offers to this account.
// Payments and finance pages are skipped for now, at the owner's request.
const CORE = ['/', '/clients/all', '/command-center', '/campaigns', '/properties', '/inbox', '/signatures', '/calendar', '/profile', '/referral'];

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

async function menuPages(page: Page) {
  const hrefs = await page.locator('nav a[href^="/"], aside a[href^="/"], [data-sidebar] a[href^="/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
  return [...new Set([...CORE, ...hrefs.map((href) => href.split('#')[0]!).filter((href) => href && !/^\/(auth|logout|super-admin|wallet|pricing|billing|checkout|payment)/.test(href))])];
}

/** Presses the safe visible buttons of the page one by one and reports any that break the screen. */
async function sweepButtons(page: Page, path: string, view: string, errors: ReturnType<typeof watchErrors>) {
  const names = await page.locator('main button:visible').evaluateAll((buttons) => buttons.map((b) => (b.getAttribute('aria-label') || b.textContent || b.getAttribute('title') || '').trim().slice(0, 40)));
  const safe = [...new Set(names)].filter((name) => name && !DANGEROUS.test(name)).slice(0, 20);
  for (const name of safe) {
    const button = page.locator('main button:visible').filter({ hasText: name }).first();
    const target = (await button.count()) ? button : page.getByRole('button', { name, exact: true }).first();
    if (!(await target.isVisible().catch(() => false)) || (await target.isDisabled().catch(() => true))) continue;
    const before = page.url();
    await target.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(500);
    const problems = [...errors.take(), ...(await inspectText(page)).filter((issue) => issue.startsWith('מסך שגיאה'))];
    if (problems.length) await record(page, { page: path, area: `כפתור "${name}"`, severity: 'שבור', issue: problems.join(' | '), action: 'לבדוק את הפעולה של הכפתור ולתקן את השגיאה' }, view);
    await page.keyboard.press('Escape').catch(() => undefined);
    if (page.url() !== before) { await page.goto(before); await settle(page); }
  }
}

/** Personal WhatsApp campaign: stepper, previous and next links, and the activity cubes. */
async function campaignFlow(page: Page, view: string) {
  const path = '/campaigns?tab=broadcast&channel=whatsapp&wa=personal';
  await page.goto(path); await settle(page);
  const stepper = page.getByLabel('שלבי יצירת הקמפיין');
  if (!(await stepper.isVisible().catch(() => false))) { await record(page, { page: path, area: 'שלבי הקמפיין', severity: 'חשוד', issue: 'עיגולי השלבים לא מוצגים (ייתכן שהוואטסאפ האישי לא מחובר בחשבון הבדיקה)', action: 'לחבר וואטסאפ אישי לחשבון הבדיקה או לבדוק את המסך' }, view); return; }
  if (await page.getByRole('button', { name: 'לשלב הקודם' }).isVisible().catch(() => false)) await record(page, { page: path, area: 'שלב ראשון', severity: 'שבור', issue: '"הקודם" מוצג בשלב הראשון', action: 'להסתיר את "הקודם" בשלב הראשון' }, view);
  const tile = page.locator('main [data-feature], main button:has(img)').first();
  if (await tile.isVisible().catch(() => false)) {
    await tile.click(); await page.waitForTimeout(700);
    const prev = page.getByRole('button', { name: 'לשלב הקודם' });
    if (!(await prev.isVisible().catch(() => false))) await record(page, { page: path, area: 'מעבר שלב', severity: 'שבור', issue: 'אחרי בחירת יעד לא מוצג "הקודם"', action: 'לבדוק את המעבר לשלב הנמענים' }, view);
    else { await prev.click(); await page.waitForTimeout(500); if (!(await page.getByRole('button', { name: 'לשלב הבא' }).isVisible().catch(() => false))) await record(page, { page: path, area: 'חזרה שלב', severity: 'חשוד', issue: 'אחרי חזרה לשלב שכבר נבחר בו יעד לא מוצג "הבא"', action: 'לבדוק את הצגת "הבא" לשלב שכבר ביקרו בו' }, view); }
  }
  for (const group of await page.locator('[role="radiogroup"]:has([data-mode])').all()) {
    const checked = await group.locator('[role="radio"][aria-checked="true"]').count();
    if (checked !== 1) await record(page, { page: path, area: 'קוביות אופן הפעילות', severity: 'שבור', issue: `${checked} קוביות מסומנות במקום אחת`, action: 'לוודא שרק קובייה אחת נבחרת' }, view);
  }
}

/** Personal WhatsApp campaign cards: tabs, opening a card and its chat links. */
async function campaignCards(page: Page, view: string) {
  const path = '/campaigns?channel=whatsapp&wa=personal&view=campaigns';
  await page.goto(path); await settle(page);
  if (!(await page.getByRole('tablist', { name: 'מצב הקמפיינים' }).isVisible().catch(() => false))) { await record(page, { page: path, area: 'רשימת קמפיינים', severity: 'שבור', issue: 'לשוניות נשלחו, בתור ומתוזמנים לא מוצגות', action: 'לבדוק את טעינת רשימת הקמפיינים' }, view); return; }
  const card = page.locator('article[data-batch] header').first();
  if (await card.isVisible().catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
    if ((await card.getAttribute('aria-expanded')) !== 'true') await record(page, { page: path, area: 'כרטיסיית קמפיין', severity: 'שבור', issue: 'לחיצה על כרטיסייה לא פותחת אותה', action: 'לבדוק את פתיחת הכרטיסייה' }, view);
  }
}

/** Client list: opening the first client card. */
async function clientCard(page: Page, view: string) {
  const path = '/clients/all';
  await page.goto(path); await settle(page);
  const row = page.locator('main table tbody tr, main [role="row"], main article').first();
  if (!(await row.isVisible().catch(() => false))) { await record(page, { page: path, area: 'רשימת לקוחות', severity: 'חשוד', issue: 'לא מוצגים לקוחות', action: 'להוסיף לקוח בדיקה לחשבון או לבדוק את הטעינה' }, view); return; }
  const before = page.url();
  await row.click(); await settle(page);
  if (page.url() === before && !(await page.getByRole('dialog').isVisible().catch(() => false))) await record(page, { page: path, area: 'כרטיס לקוח', severity: 'חשוד', issue: 'לחיצה על לקוח לא פתחה כרטיס', action: 'לבדוק את פתיחת כרטיס הלקוח' }, view);
}

test('בודק מתווך', async ({ page }, info) => {
  const view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  await installSafety(page);
  await signInTestBroker(page);
  const errors = watchErrors(page);
  await page.goto('/'); await settle(page);
  if (/\/auth/.test(page.url())) { await record(page, { page: '/', area: 'כניסה', severity: 'שבור', issue: 'הבודק לא נכנס לחשבון', action: 'לבדוק את TESTER_PHONE ואת tester-session' }, view); return; }
  for (const path of await menuPages(page)) {
    await test.step(path, async () => {
      await page.goto(path); await settle(page);
      const issues = [...errors.take(), ...(await inspectText(page))];
      if (issues.length) await record(page, { page: path, area: 'עמוד', severity: issues.some((issue) => /שגיאה|שרת|נכשלה/.test(issue)) ? 'שבור' : 'חשוד', issue: issues.join(' | '), action: 'לתקן לפי הפירוט' }, view);
      await sweepButtons(page, path, view, errors);
    });
  }
  await test.step('קמפיין וואטסאפ אישי', () => campaignFlow(page, view));
  await test.step('כרטיסיות קמפיין', () => campaignCards(page, view));
  await test.step('כרטיס לקוח', () => clientCard(page, view));
});
