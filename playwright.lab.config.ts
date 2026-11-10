import { defineConfig } from '@playwright/test';

const run = process.env.LAB_RUN ?? 'local';

export default defineConfig({
  testDir: './tests',
  testMatch: 'component-lab.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  outputDir: `.output/component-lab-20261110/${run}/test-results`,
  reporter: [
    ['list'],
    [
      'json',
      { outputFile: `.output/component-lab-20261110/${run}/results.json` },
    ],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5187',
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
