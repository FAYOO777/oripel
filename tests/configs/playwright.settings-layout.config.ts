import { defineConfig } from '@playwright/test';
import base from './playwright.search-settings.config';
export default defineConfig({
  ...base,
  testMatch: [
    'appearance-preview.spec.ts',
    'settings-preview-handoff.spec.ts',
    'management-local-motion.spec.ts',
    'layout-settings.spec.ts',
  ],
  outputDir: '../../.output/settings-wide/test-results',
});
