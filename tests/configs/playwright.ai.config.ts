import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '..',
  testMatch: [
    'ai.spec.ts',
    'ai-discussion.spec.ts',
    'ai-plan.spec.ts',
    'ai-bookmarks.spec.ts',
    'ai-island.spec.ts',
    'ai-history.spec.ts',
    'ai-context.spec.ts',
    'ai-multi.spec.ts',
  ],
  workers: 1,
  fullyParallel: false,
  timeout: 35_000,
  reporter: 'list',
  outputDir: '../../.output/ai/results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5192',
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
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5192 --strictPort',
    url: 'http://127.0.0.1:5192',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
