import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://10.200.10.41:5173',
    viewport: { width: 1440, height: 960 },
    locale: 'zh-CN',
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://10.200.10.41:5173',
    reuseExistingServer: !process.env.CI,
  },
});
