import { defineConfig } from '@playwright/test';

const run = process.env.LAB_RUN ?? 'local';
const evidence =
  process.env.LAB_EVIDENCE ?? `../../.output/component-lab-20261110/${run}`;

export default defineConfig({
  testDir: '..',
  testMatch: /component-(lab|styles)\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  outputDir: `${evidence}/test-results`,
  reporter: [['list'], ['json', { outputFile: `${evidence}/results.json` }]],
  use: {
    locale: 'zh-CN',
    baseURL: process.env.LAB_URL ?? 'http://127.0.0.1:5187',
    actionTimeout: 10_000,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
});
