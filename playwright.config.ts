import { defineConfig, devices } from '@playwright/test';


/** Started by `npm run test:e2e`, which prepares a separate database and both servers. */
const stack = process.env.E2E_STACK ?? 'e2e_1';
export default defineConfig({
  testDir: 'e2e',
  // All specs share one demo studio and one demo clock, so they run one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['json', { outputFile: `.local/test-results/${stack}.json` }]],
  outputDir: `.local/test-results/${stack}`,
  use: { baseURL: process.env.WEB_URL ?? 'http://localhost:3100', actionTimeout: 7_000, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-GB', timezoneId: 'Europe/London' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } }],
});
