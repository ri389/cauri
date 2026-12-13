import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against a running stack: the API (with its database) must
 * be up; the web app is started here unless one already answers.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3580';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // A `next dev` server compiles each page on its first visit.
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, locale: 'fr-FR', timezoneId: 'Africa/Porto-Novo', trace: 'retain-on-failure' },
  projects: [{ name: 'mobile', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: 'pnpm start',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
