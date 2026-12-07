import { expect, test } from './app-test';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';

test('StartPage error boundary localizes a layout failure and reloads with preferences intact', async ({
  page,
}) => {
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('recover-start-page')) return;
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        language: 'en',
        onboardingCompleted: true,
      }),
    );
    const query = document.querySelector.bind(document);
    document.querySelector = (selector: string) => {
      if (selector === '.primary-island[data-settings-settled]')
        throw new Error('Injected StartPage layout error');
      return query(selector);
    };
  }, PREFERENCES_KEY);
  await page.goto('/');
  const fallback = page.getByRole('alert');
  await expect(fallback.getByRole('heading')).toHaveText(
    'The start page couldn’t load',
  );
  const stored = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  await page.evaluate(() => sessionStorage.setItem('recover-start-page', '1'));
  await fallback.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.locator('input[name=q]')).toBeVisible();
  await expect(fallback).toHaveCount(0);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(stored);
});
