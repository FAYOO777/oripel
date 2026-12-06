import { defineConfig } from '@playwright/test';
import base from '../../playwright.config';

export default defineConfig(base, {
  testMatch: [
    'motion.spec.ts',
    'content-motion.spec.ts',
    'category-indicator.spec.ts',
  ],
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../../playwright-report/motion' }],
  ],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
});
