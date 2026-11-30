import { test as base } from '@playwright/test';
import {
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';

export { expect, type Locator, type Page, type Route } from '@playwright/test';

// Existing UI contracts start with a returning user. First-run and migration
// specs use Playwright directly so their storage is exactly what they arrange.
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    if (baseURL)
      await context.addInitScript(
        ({ origin, key, legacyKey }) => {
          if (location.origin !== origin || location.pathname !== '/') return;
          // Test-specific init scripts run first. Seed after parsing starts the
          // returning-user fixture before the deferred app entry evaluates.
          document.addEventListener('readystatechange', function seed() {
            if (document.readyState !== 'interactive') return;
            document.removeEventListener('readystatechange', seed);
            if (
              localStorage.getItem(key) === null &&
              localStorage.getItem(legacyKey) === null
            ) {
              localStorage.setItem(
                key,
                JSON.stringify({
                  schemaVersion: 2,
                  onboardingCompleted: true,
                }),
              );
            }
          });
        },
        {
          origin: new URL(baseURL).origin,
          key: PREFERENCES_KEY,
          legacyKey: LEGACY_PREFERENCES_KEY,
        },
      );
    await use(context);
  },
});
