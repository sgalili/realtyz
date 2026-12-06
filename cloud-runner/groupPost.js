// Facebook group post execution with explicit stages, so every failure reaches
// TORAFF as "stage · code: reason" instead of a generic cloud_task_failed.
export const POST_STAGES = Object.freeze({
  browser: 'פתיחת דפדפן הענן', navigate: 'פתיחת הקבוצה', session: 'בדיקת התחברות', composer: 'פתיחת תיבת הכתיבה',
  type: 'הקלדת הטקסט', media: 'העלאת תמונות', submit: 'לחיצה על פרסום', confirm: 'אישור הפרסום', unexpected: 'שגיאה לא צפויה',
});
export class PostStageError extends Error {
  constructor(stage, code, message) { super(message); this.stage = stage; this.code = code; }
}
const fail = (stage, code, message) => { throw new PostStageError(stage, code, message); };

// Never forward cookies, tokens or long DOM dumps; only a bounded readable reason.
export function postFailure(error, fallbackStage = 'unexpected') {
  const stage = error instanceof PostStageError ? error.stage : fallbackStage;
  const code = error instanceof PostStageError ? error.code : 'runner_exception';
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const message = raw.replace(/(token|cookie|xs|c_user)=[^\s&;]+/gi, '$1=[redacted]').replace(/\s+/g, ' ').trim().slice(0, 300) || 'unknown';
  return { status: 'failed', stage, failure_code: code, error: `${POST_STAGES[stage] ?? stage} · ${code}: ${message}` };
}

export const COMPOSER_PATTERN = /^(כתוב|כתבי|כתבו|כתיבת|מה חדש|מה עובר|write something|what's on your mind|create a public post|create post|יצירת פוסט|יצירת פוסט ציבורי)(\s|\.|…|\?|$)/i;
/** Normalizes a composer label: trims, collapses spaces, drops trailing ellipsis. */
export const composerLabel = (raw) => String(raw || '').replace(/\s+/g, ' ').trim().replace(/(\.{2,}|…)$/, '').trim();
export const POST_BUTTON_LABELS = ['פרסם', 'פרסום', 'פרסמו', 'פרסמי', 'Post'];
export const PENDING_PATTERN = /(ממתין לאישור|ממתינה לאישור|יפורסם לאחר|נשלח לאישור|pending (admin )?approval|post is pending|submitted for (admin )?approval|admins? will review)/i;

/** Reads the loaded group page and names why posting cannot start. */
export function classifyGroupPage({ url, text, hasLoginForm }) {
  if (/\/checkpoint/.test(url)) return { code: 'facebook_checkpoint', message: 'פייסבוק דורש אימות אבטחה בחשבון. יש להשלים אותו בחלון הענן' };
  if (/\/login/.test(url) || hasLoginForm) return { code: 'facebook_sign_in_required', message: 'פייסבוק מציג מסך התחברות. יש לבצע אימות וסנכרון סשן מ-GoLogin' };
  if (/(This content isn't available|התוכן הזה לא זמין|הדף הזה אינו זמין|This page isn't available)/i.test(text)) return { code: 'group_unavailable', message: 'הקבוצה לא זמינה לחשבון המחובר' };
  return null;
}
export function composerMissingReason(text) {
  if (/(Join group|הצטרפות לקבוצה|הצטרף לקבוצה|הצטרפי לקבוצה)/.test(text)) return { code: 'not_group_member', message: 'החשבון המחובר אינו חבר בקבוצה' };
  if (/(Only admins can post|רק מנהלים יכולים לפרסם|רק מנהלי הקבוצה)/i.test(text)) return { code: 'posting_restricted', message: 'רק מנהלי הקבוצה יכולים לפרסם בה' };
  return { code: 'composer_not_found', message: 'לא נמצאה תיבת "כתבו משהו" בקבוצה' };
}

const pageText = page => page.evaluate(() => String(document.body?.innerText || '').slice(0, 60_000)).catch(() => '');

async function markComposer(page, pattern) {
  return page.evaluate((source) => {
    const re = new RegExp(source, 'i');
    const norm = (raw) => String(raw || '').replace(/\s+/g, ' ').trim().replace(/(\.{2,}|…)$/, '').trim();
    const visible = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.width > 0; };
    const matches = (el) => [el.getAttribute('aria-label'), el.getAttribute('aria-placeholder'), el.getAttribute('placeholder'), el.getAttribute('data-placeholder'), el.textContent]
      .some((value) => { const label = norm(value); return label.length > 0 && label.length <= 80 && re.test(label); });
    // Desktop/mobile group feeds: role=button openers, placeholder editors, or a bare span inside a clickable box.
    const selectors = ['[role="main"] [role="button"]', '[role="feed"] [role="button"]', '[contenteditable="true"]', '[aria-placeholder]', 'textarea[placeholder]', '[data-placeholder]', '[role="button"]', '[role="main"] span', 'span'];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (!visible(el) || !matches(el)) continue;
        const target = el.closest('[role="button"],[contenteditable="true"],textarea,a,[tabindex]') || el;
        target.setAttribute('data-toraff-composer', '1');
        return true;
      }
    }
    return false;
  }, pattern.source);
}
async function markPostButton(page, labels) {
  return page.evaluate((names) => {
    for (const dialog of document.querySelectorAll('div[role="dialog"]')) {
      if (!dialog.querySelector('div[contenteditable="true"]')) continue;
      for (const el of dialog.querySelectorAll('[role="button"],button')) {
        const label = String(el.getAttribute('aria-label') || el.textContent || '').trim();
        if (!names.includes(label)) continue;
        if (el.getAttribute('aria-disabled') === 'true') return 'disabled';
        el.setAttribute('data-toraff-post', '1');
        return 'ready';
      }
    }
    return 'missing';
  }, labels);
}
const DIALOG_BOX = 'div[role="dialog"] div[contenteditable="true"][role="textbox"], div[role="dialog"] div[contenteditable="true"]';

/**
 * Posts job.text to job.group_url on an already authenticated page.
 * loadImages(urls) returns local file paths; it is injected so tests stay offline.
 */
export async function publishGroupPost(page, job, { sleep, loadImages = async () => [] }) {
  let url;
  try { url = new URL(String(job.group_url || '')); } catch { fail('navigate', 'invalid_group_url', 'חסר קישור תקין לקבוצה'); }
  if (url.protocol !== 'https:' || !/(^|\.)facebook\.com$/.test(url.hostname) || !/^\/groups\/[A-Za-z0-9._-]+/.test(url.pathname)) fail('navigate', 'invalid_group_url', 'הקישור אינו קבוצת פייסבוק');
  if (!String(job.text || '').trim()) fail('type', 'empty_text', 'אין טקסט לפרסום');

  try { await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60_000 }); }
  catch (error) { fail('navigate', 'group_navigation_failed', error instanceof Error ? error.message : 'navigation'); }
  await sleep(4000);

  const blocked = classifyGroupPage({ url: page.url(), text: await pageText(page), hasLoginForm: !!await page.$('form[action*="login"] input[name="email"], input[name="pass"]').catch(() => null) });
  if (blocked) fail('session', blocked.code, blocked.message);

  let opened = false;
  for (let attempt = 0; attempt < 4 && !opened; attempt++) {
    if (await markComposer(page, COMPOSER_PATTERN)) {
      await page.click('[data-toraff-composer="1"]').catch(() => {});
      opened = !!await page.waitForSelector(DIALOG_BOX, { timeout: 12_000 }).catch(() => null);
    }
    if (!opened) { await page.evaluate(() => window.scrollBy(0, 600)).catch(() => {}); await sleep(1500); }
  }
  if (!opened) { const reason = composerMissingReason(await pageText(page)); fail('composer', reason.code, reason.message); }

  const box = await page.$(DIALOG_BOX);
  await box.click();
  const lines = String(job.text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    // insertText keeps Hebrew and emoji intact in Facebook's editor.
    if (lines[i]) await page.keyboard.sendCharacter(lines[i]);
    if (i < lines.length - 1) { await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift'); }
  }
  await sleep(1200);
  const typed = await page.evaluate((sel) => String(document.querySelector(sel)?.textContent || '').trim().length, DIALOG_BOX).catch(() => 0);
  if (!typed) fail('type', 'text_not_inserted', 'הטקסט לא נקלט בתיבת הכתיבה');

  const images = Array.isArray(job.images) ? job.images.filter(src => typeof src === 'string' && src.startsWith('https://')).slice(0, 10) : [];
  if (images.length) {
    let files;
    try { files = await loadImages(images); } catch (error) { fail('media', 'image_download_failed', error instanceof Error ? error.message : 'download'); }
    let input = await page.$('div[role="dialog"] input[type="file"]');
    if (!input) {
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('div[role="dialog"] [role="button"]')).find(el => /(תמונה|סרטון|Photo|video)/i.test(String(el.getAttribute('aria-label') || '')));
        btn?.click();
      }).catch(() => {});
      await sleep(1500);
      input = await page.$('div[role="dialog"] input[type="file"]');
    }
    if (!input) fail('media', 'image_input_missing', 'לא נמצא כפתור הוספת תמונה בחלון הפוסט');
    await input.uploadFile(...files);
    await sleep(3000 + files.length * 1500);
  }

  let state = 'missing';
  for (let i = 0; i < 20 && state !== 'ready'; i++) { state = await markPostButton(page, POST_BUTTON_LABELS); if (state !== 'ready') await sleep(750); }
  if (state !== 'ready') fail('submit', state === 'disabled' ? 'post_button_disabled' : 'post_button_missing', state === 'disabled' ? 'כפתור הפרסום נשאר כבוי' : 'לא נמצא כפתור פרסום');
  await page.click('[data-toraff-post="1"]');

  const closed = await page.waitForFunction((sel) => !document.querySelector(sel), { timeout: 45_000 }, DIALOG_BOX).then(() => true).catch(() => false);
  if (!closed) {
    const alert = await page.evaluate(() => String(document.querySelector('div[role="dialog"] [role="alert"], div[role="alertdialog"]')?.textContent || '').trim().slice(0, 200)).catch(() => '');
    fail('confirm', 'post_not_confirmed', alert || 'חלון הפוסט לא נסגר לאחר הלחיצה על פרסום');
  }
  await sleep(2500);
  const pendingApproval = PENDING_PATTERN.test(await pageText(page));
  return { status: 'completed', post_url: url.href, pending_approval: pendingApproval };
}
