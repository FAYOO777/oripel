import { defineConfig } from '@playwright/test';
import base from '../../playwright.config';

export default defineConfig(base, {
  testMatch: [
    'navigation.spec.ts',
    'motion.spec.ts',
    'content-motion.spec.ts',
    'theme.spec.ts',
    'wallpaper-management.spec.ts',
    'search-actions.spec.ts',
    'bookmark-tree.spec.ts',
    'settings.spec.ts',
    'settings-morph.spec.ts',
    'settings-startup.spec.ts',
    'favorite-catalog.spec.ts',
    'website-management.spec.ts',
    'preferences-storage.spec.ts',
    'preferences-feedback.spec.ts',
    'referrer-policy.spec.ts',
    'appearance-preview.spec.ts',
  ],
  workers: 1,
  use: { browserName: 'firefox' },
});
