// TORAFF cloud runner — headless Facebook group publisher.
//
// Run this anywhere Node 20+ works (Render, Railway, a VPS, an old laptop).
// It exposes a single HTTP endpoint that the TORAFF cloud dispatcher calls
// (CLOUD_BROWSER_WORKER_URL). Each request carries one group post job plus the
// decrypted Facebook session cookies. The runner posts it with Puppeteer and
// reports the outcome back to the dispatcher.
//
// Env:
//   PORT                        default 8787
//   CLOUD_WORKER_SHARED_SECRET  must match the TORAFF secret
//
// Start:  npm install && npm start

import http from "node:http";
import puppeteer from "puppeteer";
import { membershipOutcome, approvedAnswers } from './groupPolicy.js';
import { collectGroupsInBatches, extractFacebookGroups, facebookPageGroupsUrl, isActingAsFacebookPage, JOINED_GROUPS_URL } from './groupScan.js';
import { reportJobWithRetry } from './callback.js';
import { syncGoLoginSession } from './sessionSync.js';
import { publishGroupPost, postFailure, PostStageError } from './groupPost.js';
import { scanMonitorTargets, verifyOutgoingText, verifyCommittedComment } from './monitorScan.js';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.CLOUD_WORKER_SHARED_SECRET || "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseCookies(raw, userAgent) {
  // Accepts either a JSON cookie array (Chrome export) or "a=b; c=d".
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain || ".facebook.com",
        path: c.path || "/",
        httpOnly: !!c.httpOnly,
        secure: c.secure !== false,
      }));
    }
  } catch {
    /* not JSON – fall through */
  }
  return String(raw)
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf("=");
      return {
        name: p.slice(0, i).trim(),
        value: p.slice(i + 1).trim(),
        domain: ".facebook.com",
        path: "/",
        secure: true,
      };
    })
    .filter((c) => c.name && c.value);
}

// Opens the browser for a post: the linked GoLogin cloud profile (same
// fingerprint, proxy and live Facebook login the user sees) when the
// dispatcher supplied it, otherwise a local headless Chromium with cookies.
async function openPostBrowser(job) {
  if (/^[a-f0-9]{24}$/i.test(String(job.gologin_profile_id || '')) && job.gologin_token) {
    try {
      const endpoint = new URL('https://cloudbrowser.gologin.com/connect');
      endpoint.searchParams.set('token', job.gologin_token);
      endpoint.searchParams.set('profile', job.gologin_profile_id);
      const browser = await puppeteer.connect({ browserWSEndpoint: endpoint.href, protocolTimeout: 90_000 });
      const page = await browser.newPage();
      // Disconnect only our client; never close the user's cloud window.
      return { mode: 'gologin', page, close: async () => { await page.close().catch(() => {}); browser.disconnect(); } };
    } catch (error) {
      console.error('[cloud-post] gologin connect failed, using local browser', { job_id: job.job_id, reason: error instanceof Error ? error.message.slice(0, 200) : 'connect' });
    }
  }
  if (!job.session_cookies) throw new PostStageError('browser', 'missing_session', 'אין חיבור פייסבוק שמור לחשבון');
  let browser;
  try { browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--lang=he-IL"] }); }
  catch (error) { throw new PostStageError('browser', 'browser_launch_failed', error instanceof Error ? error.message : 'launch'); }
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1000 });
  if (job.user_agent) await page.setUserAgent(job.user_agent);
  await page.setCookie(...parseCookies(job.session_cookies, job.user_agent));
  return { mode: 'local', page, close: () => browser.close().catch(() => {}) };
}

async function downloadImages(urls) {
  const dir = await mkdtemp(join(tmpdir(), 'toraff-post-'));
  const files = [];
  for (const [index, src] of urls.entries()) {
    const response = await fetch(src, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`image_http_${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 10 * 1024 * 1024) throw new Error('image_too_large');
    const type = response.headers.get('content-type') || '';
    const file = join(dir, `image-${index}.${type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'}`);
    await writeFile(file, bytes);
    files.push(file);
  }
  return files;
}

async function publish(job) {
  const session = await openPostBrowser(job);
  const { page } = session;
  try {
    page.setDefaultTimeout(20_000);
    const result = await publishGroupPost(page, job, { sleep, loadImages: downloadImages });
    // Optional first comment on the fresh post (best effort, never fails the post).
    if (job.first_comment && !result.pending_approval) {
      const commentBox = await page
        .waitForSelector('div[aria-label*="תגובה"][contenteditable="true"], div[aria-label*="comment"][contenteditable="true"]', { timeout: 15_000 })
        .catch(() => null);
      if (commentBox) {
        await commentBox.click();
        await page.keyboard.sendCharacter(String(job.first_comment));
        await page.keyboard.press("Enter");
        await sleep(4000);
      }
    }
    console.log('[cloud-post] completed', { job_id: job.job_id, mode: session.mode, pending_approval: result.pending_approval });
    return { ...result, browser_mode: session.mode };
  } catch (error) {
    const failure = postFailure(error);
    console.error('[cloud-post] failed', { job_id: job.job_id, mode: session.mode, stage: failure.stage, code: failure.failure_code, url: page.url().split('?')[0], error: failure.error });
    return { ...failure, browser_mode: session.mode };
  } finally {
    await session.close();
  }
}

async function report(job, result) {
  try {
    return await reportJobWithRetry(job, result, { secret: SECRET, origin: process.env.CLOUD_CALLBACK_ORIGIN, monitorOrigin: process.env.CLOUD_MONITOR_CALLBACK_ORIGIN });
  } catch (e) {
    console.error("report failed", e);
    return false;
  }
}

async function joinGroup(job) {
  const target = new URL(job.group_url);
  if (target.protocol !== 'https:' || !['facebook.com','www.facebook.com','m.facebook.com'].includes(target.hostname) || !/^\/groups\/[A-Za-z0-9._-]+/.test(target.pathname)) throw new Error('invalid_group_url');
  const browser = await puppeteer.launch({ headless:true, args:['--no-sandbox','--disable-setuid-sandbox','--lang=he-IL'] });
  try {
    const page = await browser.newPage();
    if(job.user_agent) await page.setUserAgent(job.user_agent);
    await page.setCookie(...parseCookies(job.session_cookies));
    await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:60000});
    await sleep(3000);
    if(/\/login|\/checkpoint/.test(page.url())) return {outcome:'session_expired',error:'נדרש חידוש התחברות לפייסבוק'};
    const readOutcome = async () => membershipOutcome(await page.evaluate(() => Array.from(document.querySelectorAll('[role="button"],button')).map(e => e.getAttribute('aria-label') || e.textContent || '').join('\n')));
    let outcome = await readOutcome();
    if(outcome) return {outcome};
    const clickNamed = async (names, root='') => {
      const elements = await page.$$(`${root} [role="button"],${root} button`);
      for(const el of elements) {
        const text = await el.evaluate(e => (e.getAttribute('aria-label') || e.textContent || '').trim());
        if(names.includes(text)) { await el.click(); return true; }
      }
      return false;
    };
    if(!await clickNamed(['Join group','הצטרף לקבוצה','הצטרפות לקבוצה'])) return {outcome:'failed',error:'לא נמצא כפתור הצטרפות'};
    await sleep(3000);
    const fields = await page.$$('[role="dialog"] textarea, [role="dialog"] input[type="text"]');
    const requirements = [];
    for(const field of fields) {
      const label = await field.evaluate(e => e.getAttribute('aria-label') || e.closest('label')?.textContent || e.parentElement?.textContent || '');
      requirements.push(label.trim().slice(0,2000));
    }
    const rules = await page.$$('[role="dialog"] [role="checkbox"], [role="dialog"] input[type="checkbox"]');
    const unsupported = await page.$('[role="dialog"] [role="radio"], [role="dialog"] select');
    if(unsupported) return {outcome:'needs_answers',requirements,error:'הקבוצה דורשת בחירה אישית; יש להשלים בחיבור הענן'};
    if(fields.length || rules.length) {
      const answers = approvedAnswers(requirements,job.membership_answers,job.rules_accepted);
      if(!answers) return {outcome:'needs_answers',requirements,error:'נדרשות תשובות מאושרות והסכמה לכללי הקבוצה'};
      for(let i=0;i<fields.length;i++) { await fields[i].click(); await fields[i].type(answers[requirements[i]]); }
      for(const box of rules) {
        const checked = await box.evaluate(e => e.getAttribute('aria-checked') === 'true' || e.checked === true);
        if(!checked) await box.click();
      }
      if(!await clickNamed(['Submit','שליחה','שלח'],'[role="dialog"]')) return {outcome:'needs_answers',requirements,error:'נדרשת השלמה בחיבור הענן'};
      await sleep(3000);
    }
    outcome = await readOutcome();
    return outcome ? {outcome} : {outcome:'failed',error:'פייסבוק לא אישר שהבקשה נקלטה'};
  } finally { await browser.close().catch(() => {}); }
}

// ── Inbox, Messenger and comment automation (same saved cloud session) ──────
const isFacebookUrl = (raw) => { try { const u = new URL(raw); return u.protocol === 'https:' && ['facebook.com','www.facebook.com','m.facebook.com'].includes(u.hostname); } catch { return false; } };
async function withSession(job, fn) {
  if (job.job_type==='monitor_scan' || job.verify_delivery) {
    const session=await openPostBrowser(job);
    try { const page=await session.browser.newPage(); await page.setViewport({width:1280,height:1000}); return await fn(page); }
    finally { await session.close(); }
  }
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox','--disable-setuid-sandbox','--lang=he-IL'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 1000 });
    if (job.user_agent) await page.setUserAgent(job.user_agent);
    await page.setCookie(...parseCookies(job.session_cookies));
    return await fn(page);
  } finally { await browser.close().catch(() => {}); }
}
const expired = (page) => /\/login|\/checkpoint/.test(page.url());

// Reads the newest Messenger threads and their latest inbound messages.
async function syncInbox(job) {
  return withSession(job, async (page) => {
    await page.goto('https://www.facebook.com/messages/t/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(5000);
    if (expired(page)) return { status: 'session_expired', error: 'נדרש חידוש התחברות לפייסבוק' };
    const threads = await page.evaluate(() => {
      const out = []; const seen = new Set();
      for (const a of document.querySelectorAll('a[href*="/messages/t/"]')) {
        const m = String(a.href).match(/\/messages\/t\/(\d+)/); if (!m || seen.has(m[1])) continue;
        seen.add(m[1]);
        out.push({ thread_id: m[1], name: String(a.getAttribute('aria-label') || a.textContent || '').trim().split('\n')[0].slice(0, 120) });
      }
      return out.slice(0, 10);
    });
    for(const thread_id of job.monitor_thread_ids||[]) if(/^\d+$/.test(String(thread_id)) && !threads.some(t=>t.thread_id===String(thread_id))) threads.push({thread_id:String(thread_id),name:''});
    const results = [];
    for (const t of threads) {
      await page.goto(`https://www.facebook.com/messages/t/${t.thread_id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(3500);
      const data = await page.evaluate(() => {
        const title = document.querySelector('[role="main"] h2, [role="main"] h1');
        const rows = Array.from(document.querySelectorAll('[role="main"] [role="row"]'));
        const msgs = [];
        for (const r of rows) {
          const label = String(r.querySelector('h4,h5,[data-scope="messages_table"] span')?.textContent || '');
          const text = String(r.querySelector('[dir="auto"]')?.textContent || '').trim();
          if (!text) continue;
          const outbound = /^(You sent|שלחת|את\/ה שלחת|אתה שלחת|את שלחת)/.test(label.trim()) || /^(You sent|שלחת)/.test(String(r.textContent || '').trim());
          msgs.push({ text: text.slice(0, 4000), outbound });
        }
        return { name: String(title?.textContent || '').trim().slice(0, 120), messages: msgs.slice(-12) };
      });
      results.push({ thread_id: t.thread_id, name: data.name || t.name, messages: data.messages });
    }
    return { status: 'completed', threads: results };
  });
}

async function typeAndSend(page, box, text) {
  await box.click();
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    await page.keyboard.type(lines[i], { delay: 10 });
    if (i < lines.length - 1) { await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift'); }
  }
  await page.keyboard.press('Enter');
  await sleep(2500);
}

async function sendMessenger(job) {
  if (!/^\d+$/.test(String(job.thread_id || ''))) return { status: 'failed', error: 'invalid_thread' };
  return withSession(job, async (page) => {
    await page.goto(`https://www.facebook.com/messages/t/${job.thread_id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(4000);
    if (expired(page)) return { status: 'session_expired', error: 'נדרש חידוש התחברות לפייסבוק' };
    const box = await page.waitForSelector('[role="main"] div[role="textbox"][contenteditable="true"]', { timeout: 20000 }).catch(() => null);
    if (!box) return { status: 'failed', error: 'לא נמצאה תיבת הודעה' };
    const before=job.verify_delivery?await page.evaluate(verifyOutgoingText,job.text):0;
    await typeAndSend(page, box, job.text);
    if(job.verify_delivery && (await page.evaluate(verifyOutgoingText,job.text))<=before) return {status:'uncertain',error:'ההודעה נמסרה לתיבת השליחה אך לא נצפתה בשיחה; נדרשת בדיקה לפני ניסיון נוסף'};
    return { status: 'completed' };
  });
}

// Reads comments on posts we published to groups.
async function syncComments(job) {
  const posts = (Array.isArray(job.posts) ? job.posts : []).filter((p) => isFacebookUrl(p.post_url)).slice(0, 10);
  return withSession(job, async (page) => {
    const out = [];
    for (const post of posts) {
      await page.goto(post.post_url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(4000);
      if (expired(page)) return { status: 'session_expired', error: 'נדרש חידוש התחברות לפייסבוק' };
      for (let i = 0; i < 3; i++) { await page.evaluate(() => window.scrollBy(0, 1500)); await sleep(1000); }
      const comments = await page.evaluate(() => {
        const list = []; const seen = new Set();
        for (const art of document.querySelectorAll('div[role="article"]')) {
          const label = String(art.getAttribute('aria-label') || '');
          if (!/comment|תגובה|תגובת/i.test(label)) continue;
          const link = Array.from(art.querySelectorAll('a[href*="comment_id="]')).map((a) => a.href)[0] || '';
          const id = (link.match(/comment_id=(\d+)/) || [])[1]; if (!id || seen.has(id)) continue;
          seen.add(id);
          const author = art.querySelector('a[role="link"] span, a span');
          const authorLink = art.querySelector('a[href*="facebook.com/"]')?.href || '';
          const authorId = (authorLink.match(/[?&]id=(\d+)/) || authorLink.match(/\/user\/(\d+)/) || authorLink.match(/facebook\.com\/([A-Za-z0-9.]+)/) || [])[1] || null;
          const text = String(art.querySelector('[dir="auto"]:not(a [dir="auto"])')?.textContent || '').trim();
          if (text) list.push({ comment_id: id, author_name: String(author?.textContent || '').trim().slice(0, 120), author_id: authorId, text: text.slice(0, 4000) });
        }
        return list.slice(0, 50);
      });
      out.push({ job_id: post.job_id, post_url: post.post_url, comments });
    }
    return { status: 'completed', posts: out };
  });
}

async function replyComment(job) {
  if (!isFacebookUrl(job.post_url) || !/^\d+$/.test(String(job.comment_id || ''))) return { status: 'failed', error: 'invalid_comment' };
  return withSession(job, async (page) => {
    const url = new URL(job.post_url); url.searchParams.set('comment_id', job.comment_id);
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(4500);
    if (expired(page)) return { status: 'session_expired', error: 'נדרש חידוש התחברות לפייסבוק' };
    const clicked = await page.evaluate((cid) => {
      for (const art of document.querySelectorAll('div[role="article"]')) {
        if (!art.querySelector(`a[href*="comment_id=${cid}"]`)) continue;
        const btn = Array.from(art.querySelectorAll('[role="button"]')).find((b) => /^(Reply|הגב|השב)$/.test(String(b.textContent || '').trim()));
        if (btn) { btn.click(); return true; }
      }
      return false;
    }, String(job.comment_id));
    if (!clicked) return { status: 'failed', error: 'לא נמצא כפתור תגובה' };
    await sleep(1500);
    const box = await page.waitForSelector('div[contenteditable="true"][role="textbox"]:focus, div[contenteditable="true"][role="textbox"]', { timeout: 15000 }).catch(() => null);
    if (!box) return { status: 'failed', error: 'לא נמצאה תיבת תגובה' };
    const before=job.verify_delivery?await page.evaluate(verifyCommittedComment,job.text):0;
    await typeAndSend(page, box, job.text);
    if(job.verify_delivery && (await page.evaluate(verifyCommittedComment,job.text))<=before) return {status:'uncertain',error:'התגובה לא נצפתה בפייסבוק; יש לבדוק לפני ניסיון נוסף'};
    return { status: 'completed' };
  });
}
async function monitorScan(job) {
  return withSession(job,page=>scanMonitorTargets(job,page,async result=>{if(!await report(job,result))throw new Error('monitor_callback_not_persisted');},sleep));
}
const SOCIAL_RUNNERS = { monitor_scan: monitorScan, inbox_sync: syncInbox, messenger_send: sendMessenger, comments_sync: syncComments, comment_reply: replyComment };

// One serialized lane per Facebook account/workspace, no concurrent joins.
const lanes = new Map();
function schedule(job) {
  const key = job.workspace_owner_id || 'discovery';
  const previous = lanes.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    const run = SOCIAL_RUNNERS[job.job_type] || (job.job_type === 'group_join' ? joinGroup : job.job_type === 'group_fetch' ? fetchGroups : publish);
    try { await report(job, await run(job)); }
    catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'runner_exception';
      // Posts (and social jobs) report the real stage/reason, never a generic failure.
      const failure = job.job_type === 'group_join' ? { outcome: 'failed', error: `cloud_join_failed: ${message}` }
        : job.job_type ? { status: 'failed', error: message }
        : postFailure(error, 'browser');
      console.error('[cloud-runner] job failed', { job_id: job.job_id, job_type: job.job_type || 'fb_group_post', error: failure.error });
      await report(job, failure);
    }
    if(job.job_type === 'group_join') await sleep(120000);
  });
  lanes.set(key,next);
  void next.finally(() => { if(lanes.get(key)===next) lanes.delete(key); }).catch(() => {});
}

// Cloud-first group discovery: scrape candidate groups for a keyword with the
// saved session, so users never need a local browser extension.
async function fetchGroups(job) {
  const browser = await puppeteer.launch({
    headless: true,
    protocolTimeout: 30_000,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--lang=he-IL"],
  });
  try {
    const browserPage = await browser.newPage();
    browserPage.setDefaultTimeout(10_000);
    await browserPage.setViewport({ width: 1280, height: 1000 });
    if (job.user_agent) await browserPage.setUserAgent(job.user_agent);
    await browserPage.setCookie(...parseCookies(job.session_cookies, job.user_agent));

    const syncing = job.sync_memberships === true;
    const seenPages = new Set();
    const pageTargets = syncing ? (Array.isArray(job.pages) ? job.pages : []).flatMap((page) => {
      const pageId = String(page?.page_id || '');
      if (!/^\d+$/.test(pageId) || seenPages.has(pageId)) return [];
      seenPages.add(pageId);
      return [{ page_id: pageId, url: facebookPageGroupsUrl(pageId) }];
    }) : [];
    const targets = syncing
      ? [{ page_id: null, url: JOINED_GROUPS_URL }, ...pageTargets]
      : [{ page_id: null, url: `https://www.facebook.com/search/groups/?q=${encodeURIComponent(String(job.query || ""))}` }];
    const allGroups = [];
    const errors = [];

    for (const target of targets) {
      try {
        await browserPage.goto(target.url, { waitUntil: "domcontentloaded", timeout: 25_000 });
        await sleep(1500);
        if (expired(browserPage)) throw new Error("החיבור לפייסבוק פג – יש לשמור חיבור חדש בהגדרות");
        if (syncing && !target.page_id) {
          const contextText = await browserPage.evaluate(() => String(document.body?.innerText || '').slice(0, 120_000));
          if (isActingAsFacebookPage(contextText)) throw new Error('החיבור פועל כעת כעמוד עסקי. עברו לפרופיל האישי בחלון פייסבוק ונסו שוב לסרוק קבוצות.');
        }

        const readGroups = async () => {
          const links = await browserPage.evaluate(() => Array.from(document.querySelectorAll('a[href*="/groups/"]')).slice(0, 1200).map((a) => {
            const card = a.closest('div[role="article"]') || a.parentElement;
            const heading = a.closest('h1,h2,h3,h4,[role="heading"]') || a.querySelector('h1,h2,h3,h4,[role="heading"]');
            const image = a.querySelector('img') || (card ? card.querySelector('img') : null);
            return {
              href: a.href,
              label: a.getAttribute('aria-label') || '',
              text: a.innerText || a.textContent || '',
              heading: heading ? heading.innerText || heading.textContent || '' : '',
              image: image ? image.currentSrc || image.src || '' : '',
              cardText: card ? String(card.textContent || '') : '',
            };
          }));
          return extractFacebookGroups(links, syncing);
        };

        const groups = await collectGroupsInBatches({
          readGroups,
          scroll: () => browserPage.evaluate(() => window.scrollBy(0, 1800)),
          pause: sleep,
          maxRounds: syncing ? 16 : 6,
          stableRounds: syncing ? 3 : 2,
          maxDurationMs: 35_000,
          maxGroups: 1000,
          onBatch: syncing ? async (batch, total) => {
            const identified = batch.map((group) => ({ ...group, page_id: target.page_id }));
            const saved = await report(job, { status: 'processing', stage: 'saving_groups', groups: identified, discovered_count: total, page_id: target.page_id });
            if (!saved) throw new Error(`שמירת הקבוצות נכשלה לאחר גילוי ${total} קבוצות`);
            console.log(`group scan saved batch for ${target.page_id || 'personal'}: ${batch.length}, total: ${total}`);
          } : undefined,
        });
        const identified = groups.map((group) => ({ ...group, page_id: target.page_id }));
        allGroups.push(...identified);
        if (!identified.length && !syncing) throw new Error("לא נמצאו קבוצות מתאימות – נסו מילת חיפוש אחרת");
      } catch (error) {
        if (!syncing) throw error;
        errors.push(`${target.page_id || 'personal'}: ${error instanceof Error ? error.message : 'scan_failed'}`);
      }
    }

    if (errors.length) return { status: 'failed', groups: allGroups, error: `לא כל דפי פייסבוק נסרקו (${errors.length} כשלים). ${errors[0]}` };
    return { status: "completed", groups: allGroups };
  } finally {
    await browser.close().catch(() => {});
  }
}

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/capabilities') {
      res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify({monitor_scan:true,monitor_verified_send:true,gologin_session_sync:true,gologin_non_disruptive_sync:true,group_fetch:true,group_page_scan:true,group_scan_version:5,incremental_group_save:true,clean_group_titles:true,group_avatars:true,group_join:true,cloud_posts:true,post_diagnostics:true,gologin_posting:true,inbox_sync:true,messenger_send:true,comments_sync:true,comment_reply:true}));
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(200).end("realtyz cloud runner ok");
      return;
    }
    if (!SECRET || req.headers["x-worker-secret"] !== SECRET) {
      res.writeHead(401).end("unauthorized");
      return;
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      let job;
      try {
        job = JSON.parse(raw);
      } catch {
        res.writeHead(400).end("bad json");
        return;
      }
      if (req.url === '/session-sync') {
        const result = await syncGoLoginSession(job, options => puppeteer.connect(options));
        res.writeHead(result.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(result.body));
        return;
      }
      // Ack immediately, run in the background, then report.
      res.writeHead(202, { "Content-Type": "application/json" }).end(JSON.stringify({ accepted: true }));
      schedule(job);
    });
  })
  .listen(PORT, () => console.log(`TORAFF cloud runner listening on :${PORT}`));
