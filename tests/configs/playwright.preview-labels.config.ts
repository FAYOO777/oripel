import { defineConfig } from '@playwright/test';
import base from './playwright.bookmark-labels.config';
export default defineConfig(base, {
  testMatch: 'preview-labels.spec.ts',
  outputDir: '../../.output/preview-labels/test-results',
  use: { browserName: 'chromium', locale: 'zh-CN' },
});
