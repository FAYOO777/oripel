import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '..',
  testMatch: [
    'navigation-modes.spec.ts',
    'ai-island.spec.ts',
    'settings.spec.ts',
    'ai-bookmarks.spec.ts',
    'appearance-preview.spec.ts',
    'motion.spec.ts',
  ],
  workers: 1,
  fullyParallel: false,
  timeout: 45_000,
  reporter: 'list',
  outputDir: '../../.output/navigation-modes-20261114/results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5196',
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
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5196 --strictPort',
    url: 'http://127.0.0.1:5196',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
