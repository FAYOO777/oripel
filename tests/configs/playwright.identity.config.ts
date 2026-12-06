import { defineConfig } from '@playwright/test';
const output = process.env.FFF_IDENTITY_OUTPUT ?? '../../.output/identity';
export default defineConfig({
  testDir: '..',
  workers: 1,
  fullyParallel: false,
  reporter: [
    ['list'],
    ['json', { outputFile: `${output}/browser-results.json` }],
  ],
  outputDir: `${output}/browser-artifacts`,
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5188',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command:
      'pnpm --filter @oripel/web exec vite --host 127.0.0.1 --port 5188 --strictPort',
    url: 'http://127.0.0.1:5188',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
