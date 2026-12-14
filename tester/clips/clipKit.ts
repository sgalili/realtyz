import type { Locator, Page } from '@playwright/test';

// Tools for short tutorial clips recorded on a phone screen (390x844), no sound:
// a visible mouse arrow that glides to each target, a red hand drawn marker that circles
// the button or field before it is used, and a gentle blur on private details
// (contact names, profile photos, phone numbers and emails).

/** Installs the arrow, the marker layer and the privacy blur on every page of the clip. */
export async function installClipLayer(page: Page, privateNames: string[]) {
  await page.addInitScript((names: string[]) => {
    const PHONE = /(\+?972|0)[\s-]?5\d[\s-]?\d{3}[\s-]?\d{4}|\b05\d[\s-]?\d{7}\b/;
    const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
    const nameList = names.filter((n) => n && n.trim().length > 1);
    const style = () => {
      if (document.getElementById('clip-style')) return;
      const s = document.createElement('style');
      s.id = 'clip-style';
      s.textContent = `
        .clip-private{filter:blur(5px)!important;transition:none!important}
        img.clip-private{filter:blur(7px)!important}
        #clip-cursor{position:fixed;z-index:2147483647;left:0;top:0;width:26px;height:26px;pointer-events:none;transform:translate(-100px,-100px);transition:transform .05s linear}
        #clip-cursor.clip-press svg{transform:scale(.82)}
        #clip-marks{position:fixed;inset:0;z-index:2147483646;pointer-events:none}
        #clip-marks path{fill:none;stroke:#e11d2e;stroke-width:4;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
      `;
      document.head.appendChild(s);
    };
    const layer = () => {
      if (!document.body || document.getElementById('clip-cursor')) return;
      const cursor = document.createElement('div');
      cursor.id = 'clip-cursor';
      cursor.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
      document.body.appendChild(cursor);
      const marks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      marks.id = 'clip-marks';
      document.body.appendChild(marks);
    };
    const isPrivateText = (text: string) => PHONE.test(text) || EMAIL.test(text) || nameList.some((n) => text.includes(n));
    const blur = () => {
      style(); layer();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!el || el.closest('#clip-cursor, #clip-marks, [data-clip-keep]')) continue;
        if (isPrivateText(node.textContent ?? '')) el.classList.add('clip-private');
      }
      document.querySelectorAll('input, textarea').forEach((f) => {
        const field = f as HTMLInputElement;
        if (isPrivateText(field.value ?? '') && !field.closest('[data-clip-keep]')) field.classList.add('clip-private');
      });
      // Profile photos: round avatars and images inside avatar wrappers.
      document.querySelectorAll('img').forEach((img) => {
        const r = img.getBoundingClientRect();
        const round = getComputedStyle(img).borderRadius.includes('50%') || img.className.toString().includes('rounded-full') || !!img.closest('[class*="avatar" i], [class*="rounded-full"]');
        if (round && r.width > 0 && r.width <= 96 && !img.closest('[data-clip-keep]') && !/rita/i.test(img.src)) img.classList.add('clip-private');
      });
    };
    const start = () => { blur(); new MutationObserver(() => blur()).observe(document.body, { subtree: true, childList: true, characterData: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.addEventListener('mousemove', (e) => { const c = document.getElementById('clip-cursor'); if (c) c.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`; }, true);
    window.addEventListener('mousedown', () => document.getElementById('clip-cursor')?.classList.add('clip-press'), true);
    window.addEventListener('mouseup', () => document.getElementById('clip-cursor')?.classList.remove('clip-press'), true);
  }, privateNames);
}

let cursor = { x: 195, y: 760 };

/** Glides the arrow to a point in small steps, like a hand. */
async function glide(page: Page, x: number, y: number) {
  const steps = Math.max(12, Math.round(Math.hypot(x - cursor.x, y - cursor.y) / 14));
  await page.mouse.move(x, y, { steps });
  cursor = { x, y };
}

/** Draws a red marker loop around the target, animated like a pen stroke. */
async function mark(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) return;
  await page.evaluate(({ x, y, w, h }) => {
    const svg = document.getElementById('clip-marks');
    if (!svg) return;
    const cx = x + w / 2, cy = y + h / 2, rx = w / 2 + 12, ry = h / 2 + 10;
    // A loose loop that overshoots its start, so it reads as drawn by hand.
    const pts: string[] = [];
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2.15 - 0.4;
      const wobble = 1 + Math.sin(i * 0.9) * 0.035;
      pts.push(`${(cx + Math.cos(t) * rx * wobble).toFixed(1)},${(cy + Math.sin(t) * ry * wobble).toFixed(1)}`);
    }
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M${pts.join(' L')}`);
    svg.appendChild(path);
    const length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    path.style.strokeDashoffset = `${length}`;
    path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' });
  }, { x: box.x, y: box.y, w: box.width, h: box.height });
  await page.waitForTimeout(800);
}

export async function clearMarks(page: Page) {
  await page.evaluate(() => { const svg = document.getElementById('clip-marks'); if (svg) svg.innerHTML = ''; });
}

/** Points at a target: glide, circle it in red, pause so the viewer reads it. */
export async function point(page: Page, target: Locator, pause = 700) {
  await target.scrollIntoViewIfNeeded().catch(() => undefined);
  const box = await target.boundingBox();
  if (!box) return;
  await glide(page, box.x + box.width / 2, box.y + box.height / 2);
  await mark(page, target);
  await page.waitForTimeout(pause);
}

/** Points at a target, then clicks it and clears the marker. */
export async function tap(page: Page, target: Locator, after = 900) {
  await point(page, target, 350);
  const box = await target.boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 120 });
  await clearMarks(page);
  await page.waitForTimeout(after);
}

/** Types into a field visibly, a little faster than a person. */
export async function typeInto(page: Page, field: Locator, text: string) {
  await tap(page, field, 300);
  await field.pressSequentially(text, { delay: 45 });
  await page.waitForTimeout(500);
}

/** Waits until the page shows real content and closes first time explainers. */
export async function ready(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (document.body.innerText || '').replace(/\s+/g, ' ').length > 120, null, { timeout: 25_000 }).catch(() => undefined);
  for (let i = 0; i < 4; i++) {
    const dismiss = page.getByText('אל תציג לי את זה יותר').first();
    if (!(await dismiss.isVisible().catch(() => false))) break;
    await dismiss.click().catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(600);
}
