import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '..',
  testMatch: 'bookmark-labels.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  reporter: 'list',
  outputDir: '../../.output/bookmark-labels/test-results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5187',
    browserName:
      process.env.BOOKMARK_BROWSER === 'firefox' ? 'firefox' : 'chromium',
    viewport: { width: 1920, height: 1200 },
  },
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5187 --strictPort',
    url: 'http://127.0.0.1:5187',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
