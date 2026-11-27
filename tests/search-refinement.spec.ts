import { mockSuggestions } from './suggestion-fixture';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => mockSuggestions(page));
import { parsePreferences } from '../packages/core/src/preferences';

const inputName = '搜索或输入网址';

test('search focus ring requires keyboard navigation and resets on pointer down or reload', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.getByRole('combobox', { name: inputName });
  const island = page.locator('.primary-home .search-island');
  const root = page.locator('html');
  const ringShadow = /0px 0px 0px 2px/;
  await expect(input).toBeFocused();
  await expect(root).not.toHaveAttribute('data-keyboard-modality');
  await expect(island).not.toHaveCSS('box-shadow', ringShadow);
  await input.press('ArrowLeft');
  await expect(root).not.toHaveAttribute('data-keyboard-modality');

  const navigateBackToSearch = async () => {
    await page.keyboard.press('Tab');
    await expect(input).not.toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(input).toBeFocused();
    await expect(root).toHaveAttribute('data-keyboard-modality', 'true');
    await expect(island).toHaveCSS('box-shadow', ringShadow);
  };

  await navigateBackToSearch();
  await input.click();
  await expect(input).toBeFocused();
  await expect(root).not.toHaveAttribute('data-keyboard-modality');
  await expect(island).not.toHaveCSS('box-shadow', ringShadow);

  await navigateBackToSearch();
  await page.reload();
  await expect(input).toBeFocused();
  await expect(root).not.toHaveAttribute('data-keyboard-modality');
  await expect(island).not.toHaveCSS('box-shadow', ringShadow);
});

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
  const wordmark = page.locator(
    '.resource-layout [data-slot=sidebar-container] .brand-wordmark',
  );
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
      'oripel:preferences:v1',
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
  expect(await choices.allTextContents()).toEqual(['DuckDuckGo', 'Bing']);
  const parsed = parsePreferences(
    JSON.stringify({
      engine: 'google',
      enabledEngineIds: ['bing', 'bing', 'invalid'],
    }),
  );
  expect(parsed.enabledEngineIds).toEqual(['bing']);
  expect(parsed.engine).toBe('bing');
});

test('engine expansion keeps heading anchored, never scrolls a short list, and has equal edge insets', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.addInitScript(() =>
    localStorage.setItem(
      'oripel:preferences:v1',
      JSON.stringify({ engine: 'duckduckgo' }),
    ),
  );
  await page.goto('/');
  const frames = await page
    .getByRole('button', { name: /^切换搜索引擎/ })
    .evaluate(
      (trigger) =>
        new Promise<
          {
            height: number;
            scroll: number;
            outerScroll: number;
            headingOffset: number;
            inputTop: number;
            overflow: string;
            gutter: number;
          }[]
        >((resolve) => {
          const samples: {
            height: number;
            scroll: number;
            outerScroll: number;
            headingOffset: number;
            inputTop: number;
            overflow: string;
            gutter: number;
          }[] = [];
          const start = performance.now();
          (trigger as HTMLButtonElement).click();
          function sample() {
            const list = document.querySelector<HTMLElement>(
              '.search-suggestions',
            )!;
            const heading = list.querySelector<HTMLElement>(
              '[cmdk-group-heading]',
            )!;
            const island =
              document.querySelector<HTMLElement>('.search-island')!;
            samples.push({
              height: list.clientHeight,
              scroll: list.scrollTop,
              outerScroll: island.scrollTop,
              headingOffset:
                heading.getBoundingClientRect().top -
                list.getBoundingClientRect().top,
              inputTop: document
                .querySelector('.search-input-row')!
                .getBoundingClientRect().top,
              overflow: getComputedStyle(list).overflowY,
              gutter: list.offsetWidth - list.clientWidth,
            });
            if (performance.now() - start < 320) requestAnimationFrame(sample);
            else resolve(samples);
          }
          requestAnimationFrame(sample);
        }),
    );
  const finalHeight = frames.at(-1)!.height;
  expect(
    frames.some((frame) => frame.height > 0 && frame.height < finalHeight),
  ).toBe(true);
  for (const frame of frames) {
    expect(frame.scroll).toBe(0);
    expect(frame.outerScroll).toBe(0);
    expect(frame.headingOffset).toBe(9);
    expect(frame.inputTop).toBe(frames[0]!.inputTop);
    expect(frame.overflow).toBe('clip');
    expect(frame.gutter).toBe(0);
  }
  const list = page.getByRole('listbox', { name: '搜索引擎' });
  // Sampling covers the reveal in progress; final insets require its actual
  // completion (the shared reveal duration is 350ms, not the old 320ms window).
  await list.evaluate(async (node) => {
    await Promise.all(
      node.getAnimations().map((animation) => animation.finished),
    );
  });
  const last = list.getByRole('option', { name: 'DuckDuckGo', exact: true });
  await expect(last).toHaveAttribute('aria-selected', 'true');
  const region = (await list.boundingBox())!;
  const item = (await last.boundingBox())!;
  expect(item.x - region.x).toBe(8);
  expect(region.x + region.width - item.x - item.width).toBe(8);
  expect(region.y + region.height - item.y - item.height).toBe(8);
  const icons = list.locator('[data-slot=search-engine-icon]');
  await expect(icons).toHaveCount(3);
  expect(
    await icons.evaluateAll((nodes) =>
      nodes.every(
        (node) =>
          node.tagName.toLowerCase() === 'svg' &&
          node.getAttribute('fill') === 'currentColor',
      ),
    ),
  ).toBe(true);
});
