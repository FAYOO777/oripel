import { expect, test, type Page } from '@playwright/test';
import { visibleCategories } from '../packages/core/src/navigation';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { overflowNavigation, useNavigationFixture } from './navigation-fixture';
import { waitForSettings } from './settings-helpers';
import { mockSuggestions } from './suggestion-fixture';

const toggleName = /^(展开|收起)导航$/;
const sidebar = (page: Page) =>
  page.locator('.resource-layout [data-slot=sidebar-container]');
const footer = (page: Page) => sidebar(page).locator('[data-mode-switch]');

async function geometry(page: Page) {
  return page.evaluate(() => {
    const rect = (selector: string) =>
      document.querySelector(selector)!.getBoundingClientRect();
    const nav = rect('.resource-layout [data-slot=sidebar-container]');
    const canvas = rect('#search-canvas');
    const search = rect('#search-canvas .search-stage');
    const greeting = rect('#search-canvas .search-greeting');
    const center = (bounds: DOMRect) => (bounds.left + bounds.right) / 2;
    return {
      width: nav.width,
      left: nav.left,
      right: nav.right,
      canvas: center(canvas),
      search: center(search),
      greeting: center(greeting),
    };
  });
}

function expectCentered(frame: Awaited<ReturnType<typeof geometry>>) {
  expect(frame.search).toBeCloseTo(frame.canvas, 0);
  expect(frame.greeting).toBeCloseTo(frame.canvas, 0);
}

for (const side of ['left', 'right'] as const) {
  test(`half-width navigation and home stay aligned throughout the 600ms motion on the ${side}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockSuggestions(page);
    await page.addInitScript(
      ({ key, side }) => {
        if (!localStorage.getItem(key))
          localStorage.setItem(
            key,
            JSON.stringify({
              schemaVersion: 2,
              layout: { navigationSide: side, navigationWidth: 'compact' },
            }),
          );
      },
      { key: PREFERENCES_KEY, side },
    );
    await page.goto('/');
    const button = sidebar(page).getByRole('button', { name: toggleName });
    const brand = sidebar(page).locator('.brand-wordmark');
    await expect(brand).toHaveJSProperty('tagName', 'SPAN');
    const url = page.url();
    const navigation = await page.evaluate(() => performance.timeOrigin);
    await brand.click();
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(navigation);
    const before = await geometry(page);
    expect(before.width).toBe(240);

    for (const [start, target] of [
      [240, 720],
      [720, 240],
    ] as const) {
      await button.click();
      const timing = await page.evaluate(() => {
        const animation = document.documentElement
          .getAnimations()
          .find(
            (animation) =>
              animation instanceof CSSTransition &&
              animation.transitionProperty === '--navigation-width',
          )!;
        animation.pause();
        animation.currentTime = 300;
        return animation.effect!.getTiming().duration;
      });
      expect(timing).toBe(600);
      const middle = await geometry(page);
      expect(middle.width).toBeCloseTo((start + target) / 2, 0);
      expect(side === 'left' ? middle.left : middle.right).toBe(
        side === 'left' ? 0 : 1440,
      );
      expectCentered(middle);
      await page.evaluate(() => {
        document.documentElement
          .getAnimations()
          .find(
            (animation) =>
              animation instanceof CSSTransition &&
              animation.transitionProperty === '--navigation-width',
          )!
          .finish();
      });
      await expect(sidebar(page)).toHaveCSS('width', `${target}px`);
      expectCentered(await geometry(page));
    }

    await button.click();
    await expect(sidebar(page)).toHaveCSS('width', '720px');
    // Settings must already have the saved-width destination while navigation is wide.
    const target = page.locator('.settings-destination');
    await expect(target).toHaveCSS('width', '1192px');
    await footer(page)
      .getByRole('button', { name: '设置', exact: true })
      .click();
    await expect(page.locator('html')).not.toHaveAttribute(
      'data-navigation-expanded',
      'true',
    );
    await waitForSettings(page, true);
    await expect(sidebar(page)).toHaveCSS('width', '240px');
    await expect(page.locator('[data-preview-navigation]')).toHaveCSS(
      'width',
      '224px',
    );
    await expect(page.getByTestId('primary-island')).toHaveCSS(
      'width',
      '1192px',
    );
    await expect(
      sidebar(page).getByRole('button', { name: toggleName }),
    ).toHaveCount(0);

    await footer(page)
      .getByRole('button', { name: '搜索', exact: true })
      .click();
    await waitForSettings(page, false);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.click();
    await expect(sidebar(page)).toHaveCSS('width', '720px');
    await footer(page)
      .getByRole('button', { name: 'Pel', exact: true })
      .click();
    await expect(page.getByTestId('primary-island')).toHaveAttribute(
      'data-ai-settled',
      '',
    );
    await expect(sidebar(page)).toHaveCSS('width', '240px');
    await expect(page.locator('html')).not.toHaveAttribute(
      'data-navigation-expanded',
      'true',
    );
  });
}

test('half-width board routes wheel input and keeps the split and bookmark disclosures', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useNavigationFixture(page, overflowNavigation);
  await mockSuggestions(page);
  await page.goto('/');
  const button = sidebar(page).getByRole('button', { name: toggleName });
  const saved = () =>
    page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY);
  const before = await saved();
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  expect((await geometry(page)).width).toBe(720);
  expect(
    await page.evaluate(() =>
      document.documentElement
        .getAnimations()
        .some(
          (animation) =>
            animation instanceof CSSTransition &&
            animation.transitionProperty === '--navigation-width',
        ),
    ),
  ).toBe(false);
  expect(await saved()).toBe(before);

  const board = page.getByRole('region', { name: '常用网站看板' });
  const visible = visibleCategories(
    [],
    overflowNavigation.categories,
    overflowNavigation.sites,
  );
  expect(await board.getByRole('heading').allTextContents()).toEqual(
    visible.map(({ name }) => name),
  );
  await expect(page.getByRole('tablist', { name: '常用网站分类' })).toHaveCount(
    0,
  );
  await expect(board).toHaveAttribute('data-after', 'true');

  const first = board.getByRole('region', { name: visible[0]!.name });
  const column = first.locator('[data-axis=y]');
  await column.hover();
  await page.mouse.wheel(0, 140);
  await expect
    .poll(() => column.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  expect(await board.evaluate((node) => node.scrollLeft)).toBe(0);
  await first.getByRole('heading').hover();
  await page.mouse.wheel(0, 160);
  await expect
    .poll(() => board.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await expect(board).toHaveAttribute('data-before', 'true');

  const books = sidebar(page).getByRole('region', { name: '书签文件夹' });
  const grid = books.locator('.navigation-bookmark-grid');
  const firstFolder = grid.locator(':scope > [data-folder]').first();
  const folder = firstFolder.locator(':scope > button');
  await expect(grid).toHaveCSS('display', 'grid');
  expect(
    (
      await grid.evaluate((node) => getComputedStyle(node).gridTemplateColumns)
    ).split(' ').length,
  ).toBeGreaterThan(1);
  const wasOpen = await folder.getAttribute('aria-expanded');
  await folder.click();
  await expect(folder).toHaveAttribute(
    'aria-expanded',
    wasOpen === 'true' ? 'false' : 'true',
  );

  const separator = sidebar(page).getByRole('separator', {
    name: '调整网站与书签区域高度',
  });
  const split = await separator.getAttribute('aria-valuenow');
  await separator.press('ArrowUp');
  await expect(separator).not.toHaveAttribute('aria-valuenow', split!);
  await expect
    .poll(async () => JSON.parse((await saved())!).navigation.favoritesPercent)
    .not.toBeNull();
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(board).toHaveCount(0);
  await expect(
    page.getByRole('tablist', { name: '常用网站分类' }),
  ).toBeVisible();
  await expect(folder).toHaveAttribute(
    'aria-expanded',
    wasOpen === 'true' ? 'false' : 'true',
  );

  await button.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-navigation-expanded',
    'true',
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await page.reload();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});
