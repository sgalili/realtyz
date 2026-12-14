import { defineConfig } from '@playwright/test';

// Tutorial clips: phone screen only, no sound. Run: npx playwright test -c tester/clips
// Each clip lands in tester/clips/out/<name>.webm (the newest recording of that clip).
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.clip.ts',
  timeout: 10 * 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  outputDir: './out/raw',
  use: {
    baseURL: process.env.TESTER_BASE_URL ?? 'https://toraff.co.il',
    locale: 'he-IL', timezoneId: 'Asia/Jerusalem',
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    video: { mode: 'on', size: { width: 390, height: 844 } },
    trace: 'off', screenshot: 'off', actionTimeout: 15_000,
    ...(process.env.TESTER_CHANNEL ? { channel: process.env.TESTER_CHANNEL } : {}),
    ...(process.env.TESTER_HEADED ? { headless: false } : {}),
  },
});
