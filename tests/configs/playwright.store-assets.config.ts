import { defineConfig } from '@playwright/test';

const port = 5522;
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '../../tooling',
  testMatch: 'store-assets.spec.ts',
  workers: 1,
  reporter: 'list',
  outputDir: '../../.output/store-prep/assets-results',
  use: {
    locale: 'zh-CN',
    baseURL: url,
    browserName: 'chromium',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `pnpm --filter @oripel/web dev --host 127.0.0.1 --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
  },
});
