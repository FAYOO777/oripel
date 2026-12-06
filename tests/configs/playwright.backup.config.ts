import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '..',
  testMatch: 'backup.spec.ts',
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  reporter: 'list',
  outputDir: '../../.output/backup/test-results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5186',
    browserName:
      process.env.BACKUP_BROWSER === 'firefox' ? 'firefox' : 'chromium',
    viewport: { width: 2560, height: 1440 },
  },
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5186 --strictPort',
    url: 'http://127.0.0.1:5186',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
