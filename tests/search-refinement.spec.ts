import { mockSuggestions } from './suggestion-fixture';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => mockSuggestions(page));
import { parsePreferences } from '../packages/core/src/preferences';

const inputName = '搜索或输入网址';

test('engine choices share the island, preserve query and restore suggestions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  const frame = page.locator('.search-island');
  const before = await page.locator('.search-input-row').boundingBox();
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  const engines = page.getByRole('listbox', { name: '搜索引擎', exact: true });
  await expect(engines).toBeVisible();
  await expect(engines.getByRole('option')).toHaveCount(3);
  expect(
    await engines.evaluate((node) => Boolean(node.closest('.search-island'))),
  ).toBe(true);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await engines.getByRole('option', { name: 'Bing', exact: true }).click();
  await expect(input).toBeFocused();
  await expect(frame).toHaveCSS('height', '60px');
  await input.fill('react');
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toBeVisible();
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toHaveCount(0);
  await expect(input).toHaveValue('react');
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 DuckDuckGo' }),
  ).toBeVisible();
  await expect(page.getByRole('listbox', { name: '搜索结果' })).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('react');
  expect(await page.locator('.search-input-row').boundingBox()).toEqual(before);
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.mouse.click(2100, 300);
  await expect(frame).toHaveCSS('height', '60px');
  await expect(input).toHaveValue('react');
});

test('brand font is local; greeting fades without moving the island or adding a focus ring', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  const frame = page.locator('.search-island');
  const greeting = page.locator('.search-greeting');
  await page.evaluate(() => document.fonts.ready);
  const wordmark = page.getByRole('link', { name: 'Start', exact: true });
  await expect(wordmark).toHaveCSS('font-family', '"Vampiro One", cursive');
  await expect(wordmark).toHaveCSS('font-weight', '400');
  await expect(wordmark).toHaveCSS('color', 'rgb(169, 63, 63)');
  expect(
    await page.evaluate(() => document.fonts.check('26px "Vampiro One"')),
  ).toBe(true);
  expect(await greeting.evaluate((node) => node.getAnimations().length)).toBe(
    0,
  );
  expect(await frame.evaluate((node) => node.getAnimations().length)).toBe(0);
  const before = await input.boundingBox();
  const focusedShadow = await frame.evaluate(
    (node) => getComputedStyle(node).boxShadow,
  );
  await page.mouse.click(2100, 300);
  expect(await frame.evaluate((node) => getComputedStyle(node).boxShadow)).toBe(
    focusedShadow,
  );
  await input.fill('react');
  await expect(greeting).toHaveCSS('opacity', '0');
  expect(await input.boundingBox()).toEqual(before);
  await input.fill('');
  await expect(greeting).toHaveCSS('opacity', '1');
  expect(await input.boundingBox()).toEqual(before);
});

test('enabled engines retain configured order and exclude disabled choices', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'fff-start:preferences:v1',
      JSON.stringify({
        engine: 'bing',
        enabledEngineIds: ['duckduckgo', 'bing'],
      }),
    ),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  const choices = page
    .getByRole('listbox', { name: '搜索引擎' })
    .getByRole('option');
  expect(await choices.allTextContents()).toEqual(['DDuckDuckGo', 'bBing']);
  const parsed = parsePreferences(
    JSON.stringify({
      engine: 'google',
      enabledEngineIds: ['bing', 'bing', 'invalid'],
    }),
  );
  expect(parsed.enabledEngineIds).toEqual(['bing']);
  expect(parsed.engine).toBe('bing');
});
