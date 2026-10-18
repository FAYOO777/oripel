import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig(base, {
  testMatch: ['navigation.spec.ts', 'bookmark-tree.spec.ts'],
  workers: 1,
  use: { browserName: 'firefox' },
});
