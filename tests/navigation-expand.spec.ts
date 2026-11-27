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
    const rightChevron = button.locator('svg.lucide-chevron-right');
    const leftChevron = button.locator('svg.lucide-chevron-left');
    await expect(side === 'left' ? rightChevron : leftChevron).toHaveCount(1);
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
      const pointsRight = (side === 'left') !== (target === 720);
      await expect(pointsRight ? rightChevron : leftChevron).toHaveCount(1);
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
      const widths = await sidebar(page)
        .locator('#favorites > div')
        .evaluate((panel, opened) => {
          const layer = panel.querySelector<HTMLElement>(
            opened ? '[data-board-layer]' : '[data-narrow-layer]',
          )!;
          return [panel.clientWidth, layer.clientWidth];
        }, target === 720);
      expect(widths[1]).toBe(widths[0]);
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
  await expect(board.locator('[data-navigation-column]').first()).toHaveCSS(
    'width',
    '160px',
  );
  expect(
    await sidebar(page)
      .locator('.navigation-home')
      .evaluate(
        (node) =>
          node.querySelector('[data-nav-flight]')!.children.length +
          Array.from(
            node.querySelectorAll(
              '[data-board-sites], .navigation-bookmark-grid > li',
            ),
          ).flatMap((item) => item.getAnimations()).length,
      ),
  ).toBe(0);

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

test('title, active list and top-level bookmarks keep their visual origin on a rapid reversal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useNavigationFixture(page, overflowNavigation);
  await mockSuggestions(page);
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ schemaVersion: 2, layout: { navigationSide: 'right' } }),
    );
  }, PREFERENCES_KEY);
  await page.goto('/');
  const button = sidebar(page).getByRole('button', { name: toggleName });
  const result = await button.evaluate(async (trigger) => {
    const home = document.querySelector<HTMLElement>(
      '.resource-layout .navigation-home',
    )!;
    const flight = home.querySelector('[data-nav-flight]')!;
    const book = home.querySelectorAll('.navigation-bookmark-grid > li')[1]!;
    const label = () =>
      flight.querySelector('[data-nav-title="work"]') ??
      home.querySelector('.navigation-category-strip [data-nav-title="work"]')!;
    const sites = () =>
      home.querySelector(
        home.dataset.halfWidth === 'true'
          ? '[data-board-selected=true]'
          : '[data-narrow-layer] .nav-scroll',
      )!;
    const point = (el: Element) => {
      const { left, top } = el.getBoundingClientRect();
      return [left, top];
    };
    const read = () => ({
      label: point(label()),
      book: point(book),
      sites: point(sites()),
    });
    const animations = () => [
      ...document.documentElement.getAnimations(),
      ...home.getAnimations({ subtree: true }),
    ];
    const freeze = (time: number) => {
      for (const animation of animations()) {
        animation.pause();
        animation.currentTime = time;
      }
    };
    const toggle = () =>
      new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          observer.disconnect();
          freeze(0);
          resolve();
        });
        observer.observe(home, { attributeFilter: ['data-half-width'] });
        (trigger as HTMLButtonElement).click();
      });
    const before = read();
    await toggle();
    const first = read();
    const secondList = home.querySelectorAll('[data-board-sites]')[1]!;
    const thirdList = home.querySelectorAll('[data-board-sites]')[2]!;
    const readTiming = (el: Element) =>
      el.getAnimations()[0]!.effect!.getTiming();
    const heading = readTiming(label());
    const bookmark = readTiming(book);
    const reveal = readTiming(secondList);
    const nextReveal = readTiming(thirdList);
    const hidden = getComputedStyle(secondList).opacity;
    const activeOpacity = getComputedStyle(sites()).opacity;

    freeze(270);
    const middle = read();
    const partial = Number(getComputedStyle(secondList).opacity);
    await toggle();
    const reversal = read();
    const exit = readTiming(secondList);
    const exitStart = Number(getComputedStyle(secondList).opacity);
    freeze(90);
    const closing = read();
    const closingOpacity = Number(getComputedStyle(secondList).opacity);
    await toggle();
    const reopening = read();
    const reopenOpacity = Number(getComputedStyle(secondList).opacity);
    const remaining = animations();
    remaining.forEach((animation) => animation.finish());
    await Promise.all(remaining.map((animation) => animation.finished));
    return {
      before,
      first,
      middle,
      reversal,
      heading,
      bookmark,
      reveal,
      nextReveal,
      hidden,
      activeOpacity,
      partial,
      exit,
      exitStart,
      closing,
      reopening,
      closingOpacity,
      reopenOpacity,
      flying: flight.childElementCount,
      residual: [book, sites(), secondList].map((element) => {
        const style = (element as HTMLElement).style;
        return [
          style.transform,
          style.opacity,
          style.filter,
          element.getAnimations().length,
        ];
      }),
    };
  });
  for (const key of ['label', 'book', 'sites'] as const) {
    for (const i of [0, 1] as const) {
      expect(result.first[key][i]).toBeCloseTo(result.before[key][i]!, 0);
      expect(result.reversal[key][i]).toBeCloseTo(result.middle[key][i]!, 0);
      expect(result.reopening[key][i]).toBeCloseTo(result.closing[key][i]!, 0);
    }
  }
  expect(result.middle.book[0]).not.toBeCloseTo(result.before.book[0]!, 0);
  expect(result.middle.book[1]).not.toBeCloseTo(result.before.book[1]!, 0);
  expect(result.heading.duration).toBe(600);
  expect(result.bookmark.duration).toBe(600);
  expect(result.reveal).toMatchObject({ duration: 225, delay: 180 });
  expect(result.nextReveal.delay).toBe(215);
  expect(result.hidden).toBe('0');
  expect(result.activeOpacity).toBe('1');
  expect(result.partial).toBeGreaterThan(0);
  expect(result.partial).toBeLessThan(1);
  expect(result.exit.duration).toBe(180);
  expect(result.exitStart).toBeCloseTo(result.partial);
  expect(result.reopenOpacity).toBeCloseTo(result.closingOpacity);
  expect(result.closingOpacity).toBeLessThan(result.exitStart);
  expect(result.flying).toBe(0);
  expect(result.residual).toEqual([
    ['', '', '', 0],
    ['', '', '', 0],
    ['', '', '', 0],
  ]);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar(page)).toHaveCSS('width', '272px');
  const panel = sidebar(page).locator('#favorites > div');
  expect(await panel.evaluate((node) => getComputedStyle(node).overflowX)).toBe(
    'clip',
  );
});
