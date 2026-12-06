import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '..',
  testMatch: [
    'management-local-motion.spec.ts',
    'settings-preview-handoff.spec.ts',
  ],
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  outputDir: '../../.output/management-local-motion-20261109/results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5190',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5190 --strictPort',
    url: 'http://127.0.0.1:5190',
    reuseExistingServer: false,
  },
});
