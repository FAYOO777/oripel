import { defineConfig } from '@playwright/test';

const browser = process.env.FFF_REGRESSION_BROWSER ?? 'chromium';
if (browser !== 'chromium' && browser !== 'firefox')
  throw new Error('FFF_REGRESSION_BROWSER must be chromium or firefox');

export default defineConfig({
  testDir: '..',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 45_000,
  globalTimeout: 45 * 60_000,
  outputDir: `../../.output/functional-audit-2026-10-26/${browser}/results`,
  reporter: [
    ['list'],
    [
      'json',
      {
        outputFile: `../../.output/functional-audit-2026-10-26/${browser}/report.json`,
      },
    ],
    [
      'html',
      {
        open: 'never',
        outputFolder: `../../.output/functional-audit-2026-10-26/${browser}/html`,
      },
    ],
  ],
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5199',
    viewport: { width: 1440, height: 960 },
    browserName: browser,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: browser, use: { browserName: browser } }],
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5199 --strictPort',
    url: 'http://127.0.0.1:5199',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
