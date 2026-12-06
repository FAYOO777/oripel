import { defineConfig } from '@playwright/test';
import base from './playwright.search-settings.config';

export default defineConfig({
  ...base,
  testMatch: [
    'settings-feedback.spec.ts',
    'identity.spec.ts',
    'greeting-settings.spec.ts',
    'wallpaper-management.spec.ts',
    'ai-island.spec.ts',
    'ai.spec.ts',
    'ai-bookmarks.spec.ts',
    'settings-organization.spec.ts',
  ],
  outputDir: '../../.output/settings-feedback/test-results',
});
