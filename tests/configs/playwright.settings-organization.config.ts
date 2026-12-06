import { defineConfig } from '@playwright/test';
import base from './playwright.search-settings.config';

export default defineConfig({
  ...base,
  testMatch: [
    'settings-organization.spec.ts',
    'greeting-settings.spec.ts',
    'search-settings.spec.ts',
    'settings-preview-handoff.spec.ts',
    'backup.spec.ts',
  ],
  outputDir: '../../.output/settings-organization/test-results',
});
