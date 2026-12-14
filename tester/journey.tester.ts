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
/** Yoram agreed to receive test messages and reply to them, so follow-ups can be checked end to end. */
const REPLIER_PHONE = '0537929952';
const REPLIER_INTL = '972537929952';
const ALLOWED = new Set([OWN_PHONE, OWN_INTL, REPLIER_PHONE, REPLIER_INTL]);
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
    const foreign = [...phones, ...chats].filter((p) => !ALLOWED.has(p));
    const allowed = foreign.length === 0 && (phones.length + chats.length + groups.size) > 0 && (groups.size === 0 || (groups.size === 1 && groupSendAllowed));
    if (allowed) return route.continue();
    appendFileSync(join(OUT, 'blocked.jsonl'), JSON.stringify({ at: new Date().toISOString(), url: url.slice(0, 200), phones: [...new Set(foreign)], groups: groups.size, body: body.slice(0, 600) }) + '\n');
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
  // A broker starting a new campaign: the saved draft is dropped before the app loads, so nothing can save it back.
  await c.page.evaluate(() => sessionStorage.setItem('tester-reset-draft', '1')).catch(() => undefined);
  await c.page.goto(CAMPAIGN);
  await steps(c).waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined);
  await settle(c.page);
  if (await visible(steps(c))) await goStep(c, 'יעד');
  await c.page.getByRole('button', { name: 'אנשי קשר', exact: true }).first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => undefined);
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
  const next = c.page.getByRole('button', { name: /נבחרו \d+ והמשך/ });
  if (!(await visible(next))) { await fail(c, 'נמענים', 'אחרי בחירה אחת לא הופיע "נבחרו 1 והמשך"', 'לבדוק את כפתור ההמשך'); return false; }
  const picked = Number((await next.innerText()).match(/\d+/)?.[0] ?? 0);
  if (picked !== 1) { await fail(c, 'נמענים', `נבחרו ${picked} במקום 1`, 'לבדוק בחירה שנשארה מטיוטה'); return false; }
  await banner(c, 'שלב 2: "נבחרו 1 והמשך"');
  await next.click(); await c.page.waitForTimeout(800);
  return true;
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

/** Step 4: choose the one activity mode of this journey, then check the send button. */
async function finalStep(c: Ctx, mode = 'semi:self', modeLabel = '') {
  await banner(c, `שלב 4: אופן הפעילות "${modeLabel || mode}"`);
  const cont = c.page.getByRole('button', { name: /^המשך$/ });
  if (await visible(cont)) { await cont.click(); await c.page.waitForTimeout(700); }
  const [kind, who] = mode.split(':') as ['semi' | 'auto', 'self' | 'rita'];
  const name = modeLabel || mode;
  const group = c.page.locator('[role="radiogroup"]:has([data-mode])').first();
  if (!(await visible(group))) { await fail(c, 'אופן הפעילות', 'לא נמצאו קוביות "אופן הפעילות"', 'לבדוק את שלב השליחה'); return null; }
  const pick = async (loc: Locator) => { if ((await loc.getAttribute('aria-checked')) !== 'true') { await loc.click(); await c.page.waitForTimeout(500); } return (await loc.getAttribute('aria-checked')) === 'true'; };
  const identityGroup = c.page.locator('[role="radiogroup"]:has([data-identity])').first();
  if (await visible(group.locator('[data-mode="semi"], [data-mode="auto"]').first())) {
    // New layout: the mode cube, then "בשמי / בשם ריטה" which appears only for semi and auto.
    if (!(await pick(group.locator(`[data-mode="${kind}"]`)))) { await fail(c, 'אופן הפעילות', `הקובייה של "${name}" לא נבחרה`, 'לבדוק את הקוביות'); return null; }
    if (!(await visible(identityGroup))) { await fail(c, 'אופן הפעילות', 'בחירת "בשמי / בשם ריטה" לא הופיעה', 'להציג את בחירת השם'); return null; }
    if (!(await pick(identityGroup.locator(`[data-identity="${who}"]`)))) { await fail(c, 'אופן הפעילות', `"${who === 'self' ? 'בשמי' : 'בשם ריטה'}" לא נבחר`, 'לבדוק את בחירת השם'); return null; }
  } else {
    // Current layout: four cubes that mix the mode and the name.
    const legacy = { 'semi:self': 'copilot', 'auto:self': 'self', 'auto:rita': 'autopilot' }[mode];
    if (!legacy) { await fail(c, 'אופן הפעילות', `אין אפשרות "${name}" במסך`, 'להוסיף בחירת שם לחצי אוטומט'); return null; }
    if (!(await pick(group.locator(`[data-mode="${legacy}"]`)))) { await fail(c, 'אופן הפעילות', `"${name}" לא נבחר`, 'לבדוק את הקוביות'); return null; }
  }
  ok(c, `נבחר אופן הפעילות "${name}"`);
  const send = c.page.getByRole('button', { name: /שליחה מיידית|הוספה לתור/ }).first();
  if (!(await visible(send))) { await fail(c, 'שליחה', 'כפתור השליחה לא מוצג בשלב האחרון', 'לבדוק מה חסר לשליחה'); return null; }
  const label = (await send.innerText()).trim();
  ok(c, `כפתור השליחה: "${label}"`);
  return send;
}

async function sendAndVerify(c: Ctx, send: Locator) {
  await banner(c, 'שליחה אמיתית לבדיקה');
  await send.click();
  const summary = c.page.getByText('סיכום השליחה').first();
  await summary.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => undefined);
  if (await visible(summary)) ok(c, 'מוצג "סיכום השליחה"');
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

/** Waits for Yoram to answer in the inbox chat, then checks what the system did by the chosen mode. */
async function verifyFollowup(c: Ctx, sentText: string, mode: string, label: string) {
  if (process.env.TESTER_WAIT_REPLY === '0') { note(c, `שיחת ההמשך במצב "${label}" לא נבדקה (ריצה בלי המתנה לתשובות)`); return; }
  // Open the chat the way a broker does: inbox, then Yoram's conversation.
  await c.page.goto('/inbox?section=leads'); await settle(c.page);
  const thread = c.page.getByText(/יורם|7929952/).first();
  if (!(await visible(thread))) { await fail(c, 'שיחת המשך', 'השיחה עם יורם לא מופיעה בתיבת ההודעות', 'לבדוק את רשימת הצ׳אטים'); return; }
  await thread.click(); await c.page.waitForTimeout(3000); await settle(c.page);
  const rows = c.page.locator('div[data-message-id]');
  const tail = async () => {
    const all = await rows.evaluateAll((els) => els.map((e) => ({ out: e.classList.contains('justify-end'), text: (e.textContent ?? '').trim() })));
    let i = -1; all.forEach((m, n) => { if (m.out && m.text.includes(sentText)) i = n; });
    return i < 0 ? null : all.slice(i + 1);
  };
  await banner(c, `יורם: נא לענות להודעה "${label}" בוואטסאפ`);
  let after: { out: boolean; text: string }[] | null = null;
  for (let t = 0; t < 60; t++) { // up to 10 minutes for Yoram's reply
    after = await tail();
    if (after?.some((m) => !m.out)) break;
    await c.page.waitForTimeout(10_000); // the chat refreshes itself every few seconds
  }
  if (!after) { await fail(c, 'שיחת המשך', 'ההודעה שנשלחה לא מופיעה בצ׳אט עם יורם', 'לבדוק את סנכרון הצ׳אט'); return; }
  if (!after.some((m) => !m.out)) { note(c, `יורם לא ענה בזמן במצב "${label}", שיחת ההמשך לא נבדקה`); return; }
  ok(c, 'התקבלה תשובה מיורם');
  await banner(c, `בודק את תגובת המערכת במצב "${label}"`);
  const expectsReply = mode.startsWith('auto');
  let replied = false;
  for (let t = 0; t < 18; t++) { // up to 3 minutes for an automatic answer
    const rest = await tail() ?? [];
    const firstIn = rest.findIndex((m) => !m.out);
    replied = rest.slice(firstIn + 1).some((m) => m.out);
    if (replied || (!expectsReply && t >= 6)) break;
    await c.page.waitForTimeout(10_000); // the chat refreshes itself every few seconds
  }
  if (expectsReply) { if (replied) ok(c, `נשלח מענה אוטומטי במצב "${label}"`); else await fail(c, 'שיחת המשך', `במצב "${label}" לא נשלח מענה אוטומטי תוך 3 דקות`, 'לבדוק את מנוע ההמשך'); }
  else if (replied) await fail(c, 'שיחת המשך', `במצב "${label}" נשלחה תשובה בלי אישור`, 'לבדוק שהמצב לא עונה לבד');
  else ok(c, `${label}: לא נשלח לבד (ממתין לאישור)`);
}

let skipJourneys = new Set<string>();
async function journey(c: Ctx, name: string, run: () => Promise<void>) {
  if (skipJourneys.has(name)) { note(c, `דולג (הושלם בריצה קודמת): ${name}`); return; }
  c.journey = name;
  await test.step(name, async () => {
    try { await run(); } catch (e) { await fail(c, 'תקלה', `הבודק נתקע: ${(e as Error).message.split('\n')[0]!.slice(0, 160)}`, 'לבדוק את המסך בצילום'); }
  });
}

test('מתווך: קמפיינים מקצה לקצה', async ({ page }, info) => {
  // No time limit: the window stays open after the run until the person closes it.
  test.setTimeout(0);
  const view = info.project.name === 'mobile' ? 'מובייל' : 'דסקטופ';
  const c: Ctx = { page, view, errors: watchErrors(page), journey: 'כניסה' };
  await page.bringToFront();
  await guardSends(page);
  await signInTestBroker(page);
  if (existsSync(TUTORIALS_STATE)) {
    const saved = JSON.parse(readFileSync(TUTORIALS_STATE, 'utf8')) as [string, string][];
    await page.addInitScript((entries) => { for (const [k, v] of entries) localStorage.setItem(k, v); }, saved);
  }
  await page.addInitScript(() => {
    if (sessionStorage.getItem('tester-reset-draft') !== '1') return;
    sessionStorage.removeItem('tester-reset-draft');
    for (const k of Object.keys(localStorage)) if (k.startsWith('toraff:personal-wa-draft:')) localStorage.removeItem(k);
  });
  // TESTER_SKIP: journeys already finished in an earlier run, separated by "|".
  skipJourneys = new Set((process.env.TESTER_SKIP ?? '').split('|').map((v) => v.trim()).filter(Boolean));
  await page.goto('/'); await settle(page);
  if (/\/auth/.test(page.url())) { await fail(c, 'כניסה', 'הבודק לא נכנס לחשבון', 'לבדוק את tester-session'); return; }
  const stamp = new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const real = process.env.TESTER_REAL_SEND === '1';

  // Each channel runs to the end once per activity mode, with a real send to the owner only.
  const MODES: [string, string][] = [['semi:self', 'חצי אוטומט בשמי'], ['semi:rita', 'חצי אוטומט בשם ריטה'], ['auto:self', 'אוטומטי בשמי'], ['auto:rita', 'אוטומטי בשם ריטה']];
  const channels = [
    { name: 'אנשי קשר', query: REPLIER_PHONE, row: /7929952|יורם/, group: false },
    { name: 'קבוצות', query: OWN_GROUP, row: new RegExp(OWN_GROUP), group: true },
  ];
  for (const channel of channels) {
    for (const [mode, label] of MODES) {
      await journey(c, `${channel.name}: ${label}`, async () => {
        await openCampaign(c);
        if (!(await pickDestination(c, channel.name))) return;
        if (!(await pickOne(c, channel.query, channel.row))) return;
        // The unique part comes first: campaign cards show only the start of the message.
        const tag = `${label} ${stamp}`;
        const text = channel.group ? `${tag}: בדיקת בודק ${view}` : `${tag}: שלום יורם, הודעת בדיקה של TORAFF. אפשר לענות כאן כל תשובה`;
        if (!(await writeFree(c, text))) return;
        const send = await finalStep(c, mode, label);
        if (!send || !real) return;
        groupSendAllowed = channel.group;
        await sendAndVerify(c, send);
        groupSendAllowed = false;
        await verifyInList(c, tag);
        if (!channel.group) await verifyFollowup(c, text, mode, label);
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
  // The window never closes by itself: it waits until the person watching closes it.
  await page.waitForEvent('close', { timeout: 0 }).catch(() => undefined);
});
