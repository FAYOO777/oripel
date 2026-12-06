import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '..',
  testMatch: ['settings-preview-handoff.spec.ts', 'management-island.spec.ts'],
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  reporter: 'list',
  outputDir: '../../.output/settings-preview-20261108/test-results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5189',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5189 --strictPort',
    url: 'http://127.0.0.1:5189',
    reuseExistingServer: false,
  },
});
