import type { Page, Request } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export type Severity = 'שבור' | 'חשוד';
export type Finding = { view: string; page: string; area: string; severity: Severity; issue: string; action: string; screenshot?: string };
export const OUT = join(import.meta.dirname, 'report');
mkdirSync(join(OUT, 'shots'), { recursive: true });

/** Each finding is appended as one JSON line; report.ts turns them into the Hebrew report. */
export async function record(page: Page, finding: Omit<Finding, 'view' | 'screenshot'>, view: string, shot = true) {
  let screenshot: string | undefined;
  if (shot) {
    screenshot = `shots/${view}-${Date.now()}.png`;
    await page.screenshot({ path: join(OUT, screenshot) }).catch(() => { screenshot = undefined; });
  }
  appendFileSync(join(OUT, 'findings.jsonl'), JSON.stringify({ ...finding, view, screenshot }) + '\n');
}

// Never let the tester message real people, charge money or publish: these calls are answered locally.
const BLOCKED = /(send|launch|enqueue|publish|charge|payment|grow-|dial|call-|sms|whatsapp-auth|broadcast|blast|post-to|invite)/i;
export const blocked: string[] = [];
export async function installSafety(page: Page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = request.url();
    const outbound = request.method() !== 'GET' && (/\/functions\/v1\//.test(url) || /\/_serverFn\//.test(url)) && BLOCKED.test(url);
    if (!outbound) return route.continue();
    blocked.push(url.replace(/\?.*$/, '').split('/').slice(-1)[0]!.slice(0, 80));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ blocked_by_tester: true }) });
  });
}

/** Collects console errors and failed server responses while a page is exercised. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`שגיאת קוד: ${error.message.slice(0, 160)}`));
  page.on('response', (response) => {
    const status = response.status();
    if (status >= 500) errors.push(`שרת החזיר ${status}: ${new URL(response.url()).pathname.slice(0, 80)}`);
  });
  page.on('requestfailed', (request: Request) => {
    const failure = request.failure()?.errorText ?? '';
    if (!/aborted|cancel/i.test(failure) && /supabase|toraff/.test(request.url())) errors.push(`בקשה נכשלה: ${new URL(request.url()).pathname.slice(0, 80)}`);
  });
  return { take: () => errors.splice(0) };
}

// Latin words allowed on screen: brands and units that are legitimately written in English.
const LATIN_OK = /^(TORAFF|WhatsApp|Facebook|Instagram|Google|Meta|Grow|Make|Bit|Apple|Pay|PDF|Excel|CSV|AI|API|SMS|QR|OK|iOS|Android|Yad2|ElevenLabs|Green|Rita|VAT|ILS|PNG|JPG|MP3|MP4|URL|www|com|co|il|https?)$/i;

/** Visible text problems: forbidden dashes, English words, horizontal overflow, an error screen. */
export async function inspectText(page: Page) {
  return page.evaluate((latinOk) => {
    const allow = new RegExp(latinOk, 'i');
    const text = document.body.innerText;
    const issues: string[] = [];
    if (/משהו השתבש/.test(text)) issues.push('מסך שגיאה כללי מוצג');
    const dashes = text.match(/.{0,20}(—|–|--).{0,20}/g);
    if (dashes) issues.push(`מקף אסור: "${dashes[0]!.trim()}"`);
    const latin = [...new Set((text.match(/\b[A-Za-z]{3,}\b/g) ?? []).filter((word) => !allow.test(word)))];
    if (latin.length) issues.push(`טקסט באנגלית: ${latin.slice(0, 6).join(', ')}`);
    if (document.documentElement.scrollWidth > window.innerWidth + 2) issues.push(`המסך גולש לרוחב (${document.documentElement.scrollWidth} מתוך ${window.innerWidth})`);
    const unnamed = [...document.querySelectorAll('button')].filter((b) => (b as HTMLElement).offsetParent && !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('title'))).length;
    if (unnamed) issues.push(`${unnamed} כפתורים בלי שם (לא נגישים)`);
    return issues;
  }, LATIN_OK.source);
}
