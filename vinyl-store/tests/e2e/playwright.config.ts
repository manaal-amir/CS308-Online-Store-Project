import { defineConfig } from '@playwright/test';

// E2E suite for the vinyl store. See README.md in this folder.
// Runs headed with slowMo so a person can watch; set HEADLESS=1 to hide the browser.
export default defineConfig({
  testDir: './specs',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 8_000 },
  reporter: [['line']],
  use: {
    baseURL: process.env.E2E_WEB ?? 'http://localhost:5180',
    channel: 'chrome',
    headless: !!process.env.HEADLESS,
    launchOptions: {
      slowMo: process.env.HEADLESS ? 0 : 300,
      // Keep page loads independent of the external font CDN.
      args: ['--host-resolver-rules=MAP fonts.googleapis.com ~NOTFOUND, MAP fonts.gstatic.com ~NOTFOUND'],
    },
    screenshot: 'only-on-failure',
    trace: 'off',
    video: 'off',
  },
});
