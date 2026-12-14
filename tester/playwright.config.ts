import { defineConfig } from '@playwright/test';

// Automated broker tester against the live site. Run: npx playwright test -c tester
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.tester.ts',
  timeout: 15 * 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.TESTER_BASE_URL ?? 'https://toraff.co.il', locale: 'he-IL', timezoneId: 'Asia/Jerusalem', trace: 'off', screenshot: 'off', actionTimeout: 10_000, ...(process.env.TESTER_CHROMIUM ? { launchOptions: { executablePath: process.env.TESTER_CHROMIUM } } : {}) },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 900 } } },
  ],
});
