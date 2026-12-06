import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '..',
  testMatch: [
    'search-settings.spec.ts',
    'search-privacy.spec.ts',
    'search-actions.spec.ts',
    'preferences-storage.spec.ts',
    'settings-preview-handoff.spec.ts',
    'search-island.spec.ts',
    'search-refinement.spec.ts',
    'backup.spec.ts',
    'motion.spec.ts',
  ],
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  reporter: 'list',
  outputDir: '../../.output/search-settings/test-results',
  use: {
    locale: 'zh-CN',
    baseURL: 'http://127.0.0.1:5193',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command:
      'pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5193 --strictPort',
    url: 'http://127.0.0.1:5193',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
