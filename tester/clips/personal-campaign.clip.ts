import { test } from '@playwright/test';
import { hideTitle, point, ready, tap, typeInto } from './clipKit';
import { saveClip, startClip } from './clipSession';

// Clip: a personal WhatsApp campaign from the first tap to the result card, on a phone.
// The only recipient is Shay's own number (054-6811841), so the real send is safe.
test('קמפיין וואטסאפ אישי', async ({ page }, info) => {
  await startClip(page, 'קמפיין מהוואטסאפ האישי שלך');
  await page.goto('/campaigns?tab=broadcast&channel=whatsapp&wa=personal');
  await ready(page);
  await hideTitle(page);
  await point(page, page.getByLabel('שלבי יצירת הקמפיין'), 600);
  await tap(page, page.getByRole('button', { name: 'אנשי קשר', exact: true }).first(), 1500);
  const searchButton = page.locator('button[aria-label*="חיפוש"]:visible').first();
  if (await searchButton.isVisible().catch(() => false)) await tap(page, searchButton, 500);
  await typeInto(page, page.locator('input[type="search"]:visible, input[placeholder*="חיפוש"]:visible').first(), '0546811841');
  await page.waitForTimeout(1200);
  await tap(page, page.locator('label:visible, li:visible, [role="option"]:visible, div[role="button"]:visible').filter({ hasText: /054\D?6811841/ }).last(), 700);
  await tap(page, page.getByRole('button', { name: /נבחרו \d+ והמשך/ }).first(), 1500);
  await tap(page, page.getByRole('button', { name: /הודעה חופשית/ }).first(), 1200);
  await typeInto(page, page.locator('textarea:visible').first(), 'היי, יש לי נכס חדש שמתאים בדיוק למה שחיפשת. מתי נוח לדבר?');
  const semi = page.locator('[data-mode]:visible').filter({ hasText: 'חצי אוטומט' }).first();
  if (await semi.isVisible().catch(() => false)) await tap(page, semi, 900);
  await tap(page, page.getByRole('button', { name: /שליחה מיידית|הוספה לתור|שליחה/ }).last(), 1200);
  const confirm = page.locator('[role="alertdialog"]:visible, [role="dialog"]:visible').getByRole('button', { name: /שליחה|אישור|המשך/ }).first();
  if (await confirm.isVisible().catch(() => false)) await tap(page, confirm, 2500);
  await page.goto('/campaigns?channel=whatsapp&wa=personal&view=campaigns');
  await ready(page);
  const card = page.locator('article[data-batch]').first();
  await point(page, card, 1500);
  await tap(page, card.locator('header'), 2000);
  await saveClip(page, info, 'personal-campaign');
});
