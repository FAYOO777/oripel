import { expect, test } from '@playwright/test';
import {
  parseLayoutPreferences,
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { enterSettings, returnHome } from './settings-helpers';
import { mockSuggestions } from './suggestion-fixture';

test('layout width presets save independently and share real homepage / preview geometry', async ({
  page,
}) => {
  expect(parseLayoutPreferences(null)).toEqual({
    navigationWidth: 'standard',
    searchWidth: 'standard',
  });
  expect(
    parsePreferences(
      '{"layout":{"navigationWidth":"unknown","searchWidth":"compact","future":true}}',
    ).layout,
  ).toMatchObject({
    navigationWidth: 'standard',
    searchWidth: 'compact',
    future: true,
  });
  await mockSuggestions(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key))
      localStorage.setItem(
        key,
        JSON.stringify({
          schemaVersion: 2,
          onlineSuggestions: false,
          future: 42,
        }),
      );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-navigation-width', 'standard');
  await expect(
    page.locator('.resource-layout [data-slot=sidebar-gap]'),
  ).toHaveCSS('width', '272px');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '540px',
  );
  await enterSettings(page);
  await page.getByRole('tab', { name: '布局', exact: true }).click();
  const navigation = page.getByRole('radiogroup', {
    name: '导航岛宽度',
    exact: true,
  });
  const search = page.getByRole('radiogroup', { name: '搜索岛宽度', exact: true });
  const preview = page.locator('.home-preview-viewport');
  await preview.evaluate((node) => node.setAttribute('data-retained', 'yes'));
  for (const [label, preset, nav, width] of [
    ['紧凑', 'compact', 240, 480],
    ['宽敞', 'spacious', 304, 600],
    ['标准', 'standard', 272, 540],
  ] as const) {
    await navigation.getByRole('radio', { name: label, exact: true }).click();
    await expect(root).toHaveAttribute('data-navigation-width', preset);
    await expect(page.locator('[data-preview-navigation]')).toHaveCSS(
      'width',
      `${nav - 16}px`,
    );
    await expect(page.locator('.settings-destination')).toHaveCSS(
      'left',
      `${nav}px`,
    );
    await expect(page.getByTestId('primary-island')).toHaveCSS(
      'width',
      `${1920 - nav - 8}px`,
    );
    await search.getByRole('radio', { name: label, exact: true }).click();
    await expect(page.locator('.home-preview-main .search-stage')).toHaveCSS(
      'width',
      `${width}px`,
    );
  }
  await navigation.getByRole('radio', { name: '宽敞', exact: true }).click();
  await search.getByRole('radio', { name: '紧凑', exact: true }).click();
  await expect(preview).toHaveAttribute('data-retained', 'yes');
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(saved.layout).toEqual({
    navigationWidth: 'spacious',
    searchWidth: 'compact',
  });
  expect(saved.schemaVersion).toBe(2);
  expect(saved.future).toBe(42);
  await returnHome(page);
  await expect(
    page.locator('.resource-layout [data-slot=sidebar-gap]'),
  ).toHaveCSS('width', '304px');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '480px',
  );
  await page.reload();
  await expect(root).toHaveAttribute('data-navigation-width', 'spacious');
  await expect(root).toHaveAttribute('data-search-width', 'compact');
  await expect(page.locator('#search-canvas > .search-stage')).toHaveCSS(
    'width',
    '480px',
  );
});
