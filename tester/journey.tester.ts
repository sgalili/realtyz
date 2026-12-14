import { test, type Page, type Locator } from '@playwright/test';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signInTestBroker } from './session';
import { inspectText, OUT, record, watchErrors } from './checks';

// A broker going through whole personal WhatsApp campaigns, screen by screen, the way a person would.
// Real sends go ONLY to the owner's own number and the group "שי גלילי"; every other send is blocked.
// Run (visible): npx playwright test -c tester journey --project=desktop

const OWN_PHONE = '0546811841';
const OWN_INTL = '972546811841';
const OWN_GROUP = 'שי גלילי';
const CAMPAIGN = '/campaigns?tab=broadcast&channel=whatsapp&wa=personal';
const LIST = '/campaigns?channel=whatsapp&wa=personal&view=campaigns';

type Ctx = { page: Page; view: string; errors: ReturnType<typeof watchErrors>; journey: string };
const passed: string[] = [];
const ux: string[] = [];
let groupSendAllowed = false;
// Explainer popups the tester dismissed ("אל תציג לי את זה יותר") stay dismissed in later runs.
const TUTORIALS_STATE = join(import.meta.dirname, '.tutorials-state.json');

const visible = (l: Locator) => l.isVisible().catch(() => false);
function ok(c: Ctx, text: string) { passed.push(`${c.view} · ${c.journey}: ${text}`); }
function note(c: Ctx, text: string) { ux.push(`${c.view} · ${c.journey}: ${text}`); }
async function fail(c: Ctx, area: string, issue: string, action: string, severity: 'שבור' | 'חשוד' = 'שבור') {
  await record(c.page, { page: new URL(c.page.url()).pathname + new URL(c.page.url()).search, area: `${c.journey} · ${area}`, severity, issue, action }, c.view);
}

/** A banner on top of the page that tells the person watching what the tester is doing now. */
async function banner(c: Ctx, text: string) {
  await c.page.evaluate((t) => {
    let el = document.getElementById('toraff-tester-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toraff-tester-banner';
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#0b1f3a;color:#fff;padding:8px 14px;border-radius:999px;font:600 14px system-ui;direction:rtl;box-shadow:0 4px 16px #0004;pointer-events:none;max-width:92vw;text-align:center';
      document.body.appendChild(el);
    }
    el.textContent = `בודק: ${t}`;
  }, `${c.journey} · ${text}`).catch(() => undefined);
  await c.page.waitForTimeout(400);
}

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
  for (let i = 0; i < 3; i++) {
    const dialog = page.locator('[role="dialog"][data-site-dialog="true"]:visible').first();
    if (!(await visible(dialog))) break;
    const skip = dialog.getByText('אל תציג לי את זה יותר');
    if (await visible(skip)) await skip.click(); else await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
}

/** Blocks every outgoing send, except one whose recipients are only the owner's number or group. */
async function guardSends(page: Page) {
  const OUTBOUND = /(send|launch|enqueue|publish|charge|payment|grow-|dial|call-|sms|whatsapp-auth|broadcast|blast|post-to|invite|status)/i;
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (req.method() === 'GET' || !(/\/functions\/v1\//.test(url) || /\/_serverFn\//.test(url)) || !OUTBOUND.test(url)) return route.continue();
    const body = req.postData() ?? '';
    const phones = [...body.matchAll(/(?<!\d)(?:972|0)5\d{8}(?!\d)/g)].map((m) => m[0]);
    const chats = [...body.matchAll(/(\d{9,15})@c\.us/g)].map((m) => m[1]);
    const groups = new Set([...body.matchAll(/([\w-]{6,})@g\.us/g)].map((m) => m[1]));
    const foreign = [...phones, ...chats].filter((p) => p !== OWN_PHONE && p !== OWN_INTL);
    const allowed = foreign.length === 0 && (phones.length + chats.length + groups.size) > 0 && (groups.size === 0 || (groups.size === 1 && groupSendAllowed));
    if (allowed) return route.continue();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ blocked_by_tester: true }) });
  });
}

const steps = (c: Ctx) => c.page.locator('[aria-label="שלבי יצירת הקמפיין"]');
async function currentStep(c: Ctx) { return ((await steps(c).locator('[aria-current="step"]').first().getAttribute('aria-label').catch(() => '')) ?? '').replace(' הושלם', ''); }
/** Moves straight to a step by its circle, the way a person taps it. */
async function goStep(c: Ctx, label: string) {
  if ((await currentStep(c)) === label) return;
  await steps(c).locator(`button[aria-label^="${label}"]`).first().click(); await c.page.waitForTimeout(600);
}

async function openCampaign(c: Ctx) {
  await c.page.goto(CAMPAIGN); await settle(c.page);
  // Start every journey from a clean first step.
  for (let i = 0; i < 4 && (await visible(c.page.getByRole('button', { name: 'לשלב הקודם' }).first())); i++) {
    await c.page.getByRole('button', { name: 'לשלב הקודם' }).first().click(); await c.page.waitForTimeout(400);
  }
}

async function pickDestination(c: Ctx, label: string) {
  await banner(c, `שלב 1: יעד "${label}"`);
  const tile = c.page.getByRole('button', { name: label, exact: true }).first();
  if (!(await visible(tile))) { await fail(c, 'יעד', `האפשרות "${label}" לא מוצגת`, 'לבדוק את מסך היעד'); return false; }
  await tile.click(); await c.page.waitForTimeout(800);
  if (!(await visible(c.page.getByRole('button', { name: 'לשלב הקודם' }).first()))) await fail(c, 'יעד', 'אחרי בחירת יעד לא הופיע "הקודם"', 'לבדוק את המעבר לשלב 2');
  ok(c, `נבחר יעד "${label}"`);
  return true;
}

/** Step 2: search the list and tick exactly one row. */
async function pickOne(c: Ctx, query: string, rowText: RegExp) {
  await banner(c, `שלב 2: חיפוש "${query}"`);
  const region = c.page.getByRole('region', { name: /בחירת נמענים|בחירת קבוצות/ });
  if (!(await visible(region))) { await fail(c, 'נמענים', 'רשימת הבחירה לא נפתחה', 'לבדוק את שלב הנמענים'); return false; }
  const all = region.getByRole('checkbox', { name: /בחירת כל/ });
  if (await all.isChecked().catch(() => false)) { await all.click(); ok(c, 'בוטלה בחירת הכול'); }
  // The search box may already be open; the magnifier toggles it, so press it only when the box is hidden.
  const input = c.page.getByRole('textbox', { name: 'חיפוש לפי שם או מספר' }).first();
  if (!(await visible(input))) await c.page.getByRole('button', { name: 'חיפוש' }).first().click().catch(() => undefined);
  if (!(await visible(input))) { await fail(c, 'חיפוש', 'אין שדה חיפוש ברשימה', 'להוסיף חיפוש לרשימת הנמענים'); return false; }
  await input.fill(query); await c.page.waitForTimeout(1200);
  const row = c.page.locator('main label').filter({ hasText: rowText }).first();
  if (!(await visible(row))) { await fail(c, 'חיפוש', `החיפוש "${query}" לא מצא את ${rowText.source}`, 'לבדוק את החיפוש ברשימה'); return false; }
  const box = row.getByRole('checkbox').first();
  if (!(await box.isChecked().catch(() => false))) { await box.click(); await c.page.waitForTimeout(500); }
  ok(c, `נמצא ונבחר "${query}"`);
  const next = c.page.getByRole('button', { name: /נבחרו 1 והמשך/ });
  if (!(await visible(next))) { await fail(c, 'נמענים', 'אחרי בחירה אחת לא הופיע "נבחרו 1 והמשך"', 'לבדוק את כפתור ההמשך'); return false; }
  await banner(c, 'שלב 2: "נבחרו 1 והמשך"');
  await next.click(); await c.page.waitForTimeout(800);
  return true;
}

/** Step 3: open every content option and come back, then pick one. */
async function tourContent(c: Ctx, options: string[]) {
  for (const label of options) {
    await goStep(c, 'תוכן');
    await banner(c, `שלב 3: בדיקת "${label}"`);
    const tile = c.page.getByRole('button', { name: new RegExp(`^${label}`) }).first();
    if (!(await visible(tile))) { await fail(c, 'תוכן', `האפשרות "${label}" לא מוצגת`, 'לבדוק את מסך מה שולחים', 'חשוד'); continue; }
    await tile.click(); await c.page.waitForTimeout(900);
    const issues = [...c.errors.take(), ...(await inspectText(c.page)).filter((i) => /שגיאה|גולש/.test(i))];
    if (issues.length) await fail(c, `תוכן "${label}"`, issues.join(' | '), 'לתקן את המסך');
    else ok(c, `האפשרות "${label}" נפתחת`);
    if ((await currentStep(c)) !== 'תוכן') await goStep(c, 'תוכן');
  }
}

async function writeFree(c: Ctx, text: string) {
  await goStep(c, 'תוכן');
  await banner(c, 'שלב 3: "הודעה חופשית"');
  const tile = c.page.getByRole('button', { name: /^הודעה חופשית/ }).first();
  if (!(await visible(tile))) { await fail(c, 'תוכן', 'אין "הודעה חופשית"', 'לבדוק את מסך מה שולחים'); return false; }
  await tile.click(); await c.page.waitForTimeout(800);
  const box = c.page.getByRole('textbox', { name: 'תוכן ההודעה' });
  if (!(await visible(box))) { await fail(c, 'תוכן', 'שדה ההודעה לא נפתח', 'לבדוק את ההודעה החופשית'); return false; }
  await box.fill(text); ok(c, 'נכתבה הודעה');
  return true;
}

/** Step 4: every activity mode cube, then the send button state. */
async function finalStep(c: Ctx, mode = 'alert') {
  await banner(c, 'שלב 4: אופן הפעילות');
  const cont = c.page.getByRole('button', { name: /^המשך$/ });
  if (await visible(cont)) { await cont.click(); await c.page.waitForTimeout(700); }
  const groups = await c.page.locator('[role="radiogroup"]:has([data-mode])').all();
  if (!groups.length) note(c, 'לא נמצאו קוביות "אופן הפעילות" בשלב השליחה');
  for (const group of groups) {
    const cubes = await group.locator('[role="radio"]').all();
    for (const cube of cubes) {
      const name = (await cube.getAttribute('aria-label')) ?? (await cube.innerText()).trim();
      await banner(c, `שלב 4: אופן "${name}"`);
      await cube.click(); await c.page.waitForTimeout(500);
      const checked = await group.locator('[role="radio"][aria-checked="true"]').count();
      if (checked !== 1 || (await cube.getAttribute('aria-checked')) !== 'true') await fail(c, 'אופן הפעילות', `אחרי בחירת "${name}" מסומנות ${checked} קוביות`, 'לוודא בחירה אחת');
    }
    const chosen = group.locator(`[data-mode="${mode}"]`);
    if (await visible(chosen)) {
      await banner(c, `שלב 4: נבחר אופן הפעילות לשליחה`);
      await chosen.click(); await c.page.waitForTimeout(400);
      if ((await chosen.getAttribute('aria-checked')) === 'true') ok(c, `נבחר אופן הפעילות "${mode}" לשליחה`);
      else await fail(c, 'אופן הפעילות', `אופן "${mode}" לא נשאר מסומן`, 'לבדוק את בחירת אופן הפעילות');
    }
  }
  const send = c.page.getByRole('button', { name: /שליחה מיידית|הוספה לתור/ }).first();
  if (!(await visible(send))) { await fail(c, 'שליחה', 'כפתור השליחה לא מוצג בשלב האחרון', 'לבדוק מה חסר לשליחה'); return null; }
  const label = (await send.innerText()).trim();
  ok(c, `כפתור השליחה: "${label}"`);
  return send;
}

async function sendAndVerify(c: Ctx, send: Locator) {
  await banner(c, 'שליחה אמיתית לבדיקה');
  await send.click(); await c.page.waitForTimeout(3000);
  if (await visible(c.page.getByText('סיכום השליחה'))) ok(c, 'מוצג "סיכום השליחה"');
  else await fail(c, 'שליחה', 'אחרי השליחה לא הוצג סיכום', 'לבדוק את מסך הסיכום');
}

async function verifyInList(c: Ctx, text: string) {
  await banner(c, 'בדיקה ברשימת הקמפיינים');
  await c.page.goto(LIST); await settle(c.page);
  for (let i = 0; i < 6; i++) {
    const card = c.page.locator('article[data-batch]').filter({ hasText: text }).first();
    if (await visible(card)) {
      ok(c, 'הקמפיין מופיע ברשימה');
      await card.locator('header').click(); await c.page.waitForTimeout(700);
      if ((await card.locator('header').getAttribute('aria-expanded')) === 'true') ok(c, 'הכרטיסייה נפתחת');
      return;
    }
    for (const tab of ['בתור', 'נשלחו']) { const t = c.page.getByRole('tab', { name: new RegExp(tab) }); if (await visible(t)) { await t.click(); await c.page.waitForTimeout(800); if (await visible(c.page.locator('article[data-batch]').filter({ hasText: text }).first())) break; } }
    await c.page.waitForTimeout(5000);
  }
  await fail(c, 'רשימת קמפיינים', 'הקמפיין שנשלח לא הופיע ברשימה אחרי 30 שניות', 'לבדוק את רענון הרשימה');
}

async function journey(c: Ctx, name: string, run: () => Promise<void>) {
  c.journey = name;
  await test.step(name, async () => {
    try { await run(); } catch (e) { await fail(c, 'תקלה', `הבודק נתקע: ${(e as Error).message.split('\n')[0]!.slice(0, 160)}`, 'לבדוק את המסך בצילום'); }
  });
}

test('מתווך: קמפיינים מקצה לקצה', async ({ page }, info) => {
  test.setTimeout(45 * 60_000);
  const view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  const c: Ctx = { page, view, errors: watchErrors(page), journey: 'כניסה' };
  await guardSends(page);
  await signInTestBroker(page);
  if (existsSync(TUTORIALS_STATE)) {
    const saved = JSON.parse(readFileSync(TUTORIALS_STATE, 'utf8')) as [string, string][];
    await page.addInitScript((entries) => { for (const [k, v] of entries) localStorage.setItem(k, v); }, saved);
  }
  await page.goto('/'); await settle(page);
  if (/\/auth/.test(page.url())) { await fail(c, 'כניסה', 'הבודק לא נכנס לחשבון', 'לבדוק את tester-session'); return; }
  const stamp = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const real = process.env.TESTER_REAL_SEND === '1';

  // Each channel runs to the end once per activity mode, with a real send to the owner only.
  const MODES: [string, string][] = [['alert', 'התראה בלבד'], ['self', 'מענה בשמי'], ['copilot', 'חצי אוטומט'], ['autopilot', 'טייס אוטומטי']];
  const channels = [
    { name: 'אנשי קשר', query: OWN_PHONE, row: /6811841|שי/, group: false },
    { name: 'קבוצות', query: OWN_GROUP, row: new RegExp(OWN_GROUP), group: true },
  ];
  for (const channel of channels) {
    await journey(c, `${channel.name}: סיור באפשרויות התוכן`, async () => {
      await openCampaign(c);
      if (!(await pickDestination(c, channel.name))) return;
      if (!(await pickOne(c, channel.query, channel.row))) return;
      await tourContent(c, ['קידום נכס', 'הודעה מוקלטת', 'הזמנה לשיחה עם ריטה', 'טיוטות', 'הודעות שנשלחו']);
    });
    for (const [mode, label] of MODES) {
      await journey(c, `${channel.name}: ${label}`, async () => {
        await openCampaign(c);
        if (!(await pickDestination(c, channel.name))) return;
        if (!(await pickOne(c, channel.query, channel.row))) return;
        const text = `בדיקת בודק ${stamp} ${view} ${channel.name} ${label}`;
        if (!(await writeFree(c, text))) return;
        const send = await finalStep(c, mode);
        if (!send || !real) return;
        groupSendAllowed = channel.group;
        await sendAndVerify(c, send);
        groupSendAllowed = false;
        await verifyInList(c, text);
      });
    }
  }

  await journey(c, 'סטורי (בלי פרסום)', async () => {
    await openCampaign(c);
    if (!(await pickDestination(c, 'סטורי'))) return;
    await banner(c, 'שלב 2: מי יראה את הסטורי');
    if (await visible(c.page.getByRole('region', { name: 'מי יראה את הסטורי' }))) ok(c, 'מסך "מי יראה את הסטורי" נפתח');
    else await fail(c, 'סטורי', 'מסך הצופים לא נפתח', 'לבדוק את שלב הסטורי');
    const next = c.page.getByRole('button', { name: /המשך לתוכן/ });
    if (await visible(next)) { await next.click(); await c.page.waitForTimeout(700); ok(c, 'מעבר לתוכן'); }
    if (await writeFree(c, `סטורי בדיקה ${stamp}`)) await finalStep(c);
  });

  await journey(c, 'לקוחות מה-CRM (בלי שליחה)', async () => {
    await openCampaign(c);
    if (!(await pickDestination(c, 'לקוחות'))) return;
    await banner(c, 'שלב 2: בחירת לקוחות');
    await c.page.waitForTimeout(1500);
    const issues = [...c.errors.take(), ...(await inspectText(c.page)).filter((i) => /שגיאה|גולש/.test(i))];
    if (issues.length) await fail(c, 'לקוחות', issues.join(' | '), 'לתקן את מסך בחירת הלקוחות'); else ok(c, 'מסך בחירת הלקוחות נטען');
  });

  const tutorials = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('realtyz-tutorials'))).catch(() => []);
  if (tutorials.length) writeFileSync(TUTORIALS_STATE, JSON.stringify(tutorials));
  appendFileSync(join(OUT, 'passed.txt'), passed.join('\n') + '\n');
  if (ux.length) appendFileSync(join(OUT, 'ux.txt'), ux.join('\n') + '\n');
  await banner(c, 'הבדיקה הסתיימה. אפשר לסגור את החלון');
  // The window stays open until the person watching closes it (up to 10 minutes).
  await page.waitForEvent('close', { timeout: 10 * 60_000 }).catch(() => undefined);
});
