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
      await page.evaluate(() => {
        let frames = 0;
        const freezeMid = () => {
          const animation = document.documentElement
            .getAnimations()
            .find(
              (item) =>
                item instanceof CSSTransition &&
                item.transitionProperty === '--navigation-width',
            );
          if (animation) {
            animation.pause();
            animation.currentTime = 300;
            return;
          }
          if (++frames < 10) requestAnimationFrame(freezeMid);
        };
        const observer = new MutationObserver(() => {
          observer.disconnect();
          freezeMid();
        });
        observer.observe(document.documentElement, {
          attributeFilter: ['data-navigation-expanded'],
        });
      });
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
      .evaluate((node) => {
        const nodes = [
          ...node.querySelectorAll<HTMLElement>(
            '[data-nav-title], [data-board-sites], .navigation-bookmark-grid > li',
          ),
        ];
        return {
          animations: nodes.flatMap((item) => item.getAnimations()).length,
          hiddenOrTransformed: nodes.filter((item) => {
            const style = getComputedStyle(item);
            return (
              style.opacity !== '1' ||
              style.transform !== 'none' ||
              style.filter !== 'none'
            );
          }).length,
        };
      }),
  ).toEqual({ animations: 0, hiddenOrTransformed: 0 });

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

test('title, active list and top-level bookmarks keep smooth layout trajectories on rapid reversal', async ({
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

  const trajectory = await button.evaluate(
    async (trigger: HTMLButtonElement) => {
      const home = document.querySelector<HTMLElement>(
        '.resource-layout .navigation-home',
      )!;
      const point = (el: Element) => {
        const { left, top } = el.getBoundingClientRect();
        return [left, top] as const;
      };
      const read = () => {
        const label = home.querySelector<HTMLElement>(
          '[data-nav-title="work"]',
        )!;
        const book = home.querySelectorAll<HTMLElement>(
          '.navigation-bookmark-grid > li',
        )[1]!;
        const sites = home.querySelector<HTMLElement>(
          home.dataset.halfWidth === 'true'
            ? '[data-board-selected="true"] > div'
            : '[data-narrow-layer] [data-state="active"] > div',
        )!;
        return {
          label: point(label),
          book: point(book),
          sites: point(sites),
          nonSelectedOpacities: [
            ...home.querySelectorAll<HTMLElement>('[data-board-sites]'),
          ]
            .slice(1, 3)
            .map((el) => Number(getComputedStyle(el).opacity)),
          activeOpacity: Number(getComputedStyle(sites).opacity),
        };
      };
      const settleFrame = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );

      const before = read();
      trigger.click();
      await settleFrame();
      const start = read();

      await new Promise((r) => setTimeout(r, 240));
      const mid = read();

      trigger.click();
      await settleFrame();
      const reversal = read();

      await new Promise((r) => setTimeout(r, 120));
      const closing = read();

      trigger.click();
      await settleFrame();
      const reopen = read();

      return { before, start, mid, reversal, closing, reopen };
    },
  );

  for (const key of ['label', 'book', 'sites'] as const) {
    for (const i of [0, 1] as const) {
      expect(
        Math.abs(trajectory.start[key][i] - trajectory.before[key][i]!),
      ).toBeLessThan(15);
      expect(
        Math.abs(trajectory.reversal[key][i] - trajectory.mid[key][i]!),
      ).toBeLessThan(15);
      expect(
        Math.abs(trajectory.reopen[key][i] - trajectory.closing[key][i]!),
      ).toBeLessThan(15);
    }
  }
  expect(trajectory.mid.label[0]).toBeLessThan(trajectory.before.label[0] - 40);
  expect(trajectory.mid.book[0]).not.toBeCloseTo(trajectory.before.book[0], 0);
  expect(trajectory.start.activeOpacity).toBe(1);
  expect(trajectory.start.nonSelectedOpacities[0]).toBe(0);
  expect(trajectory.mid.nonSelectedOpacities[0]!).toBeGreaterThan(0);

  await expect(sidebar(page)).toHaveCSS('width', '720px');
  await expect
    .poll(async () =>
      sidebar(page)
        .locator('.navigation-home')
        .evaluate((home) => {
          const targets = [
            ...home.querySelectorAll<HTMLElement>(
              '[data-nav-title], [data-board-sites], [data-board-selected="true"] > div, .navigation-bookmark-grid > li',
            ),
          ];
          return targets.every((el) => {
            const style = getComputedStyle(el);
            return (
              style.opacity === '1' &&
              style.transform === 'none' &&
              (style.filter === 'none' || style.filter === 'blur(0px)')
            );
          });
        }),
    )
    .toBe(true);

  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar(page)).toHaveCSS('width', '272px');
  const panel = sidebar(page).locator('#favorites > div');
  expect(await panel.evaluate((node) => getComputedStyle(node).overflowX)).toBe(
    'clip',
  );
});

for (const side of ['left', 'right'] as const) {
  test(`fixes vertical jump, title sync, horizontal scroll lock, collapsed capsule, and 2D bookmark glide (${side})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await useNavigationFixture(page, overflowNavigation);
    await mockSuggestions(page);
    await page.addInitScript(
      ({ key, side }) => {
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

    const nav = sidebar(page);
    const button = nav.getByRole('button', { name: toggleName });
    const separator = nav.getByRole('separator', {
      name: '调整网站与书签区域高度',
    });

    // Switch to second tab first so both capsule tracking and active column selection are tested.
    await nav.getByRole('tab', { name: '设计', exact: true }).click();
    await expect(nav.locator('[data-category-viewport]')).toHaveAttribute(
      'data-phase',
      'idle',
    );

    const snapshotCollapsed = async () =>
      nav.evaluate((root) => {
        const sep = root
          .querySelector('[data-slot="resizable-handle"]')!
          .getBoundingClientRect();
        const firstSite = root
          .querySelector(
            '[data-narrow-layer] [data-state="active"] [data-sidebar="menu-item"]',
          )!
          .getBoundingClientRect();
        const firstTitle = root
          .querySelector('[data-narrow-layer] [data-nav-title]')!
          .getBoundingClientRect();
        const activeTab = root
          .querySelector('[role="tab"][aria-selected="true"]')!
          .getBoundingClientRect();
        const pillEl = root.querySelector<HTMLElement>(
          '[data-category-indicator]',
        )!;
        const pill = pillEl.getBoundingClientRect();
        const bookItems = [
          ...root.querySelectorAll<HTMLElement>(
            '.navigation-bookmark-grid > li',
          ),
        ].map((el) => el.getBoundingClientRect());
        return {
          sepTop: sep.top,
          firstSiteTop: firstSite.top,
          firstTitleTop: firstTitle.top,
          activeTab: {
            left: activeTab.left,
            width: activeTab.width,
            top: activeTab.top,
            height: activeTab.height,
          },
          pill: {
            left: pill.left,
            width: pill.width,
            top: pill.top,
            height: pill.height,
            opacity: Number(getComputedStyle(pillEl).opacity),
          },
          books: bookItems.slice(0, 2).map((r) => ({
            left: r.left,
            top: r.top,
          })),
        };
      });

    const before = await snapshotCollapsed();
    expect(before.books.length).toBeGreaterThanOrEqual(2);
    expect(before.books[1]!.top).toBeGreaterThan(before.books[0]!.top + 10);

    // Record mid-transition frames while expanding to verify title alignment and 2D bookmark glide.
    await nav.evaluate((root) => {
      const titleTops: number[] = [];
      const secondBookPos: { left: number; top: number }[] = [];
      let active = true;
      const sample = () => {
        if (!active) return;
        for (const el of root.querySelectorAll<HTMLElement>(
          '[data-board-layer] [data-nav-title]',
        )) {
          titleTops.push(el.getBoundingClientRect().top);
        }
        const secondBook = root.querySelectorAll<HTMLElement>(
          '.navigation-bookmark-grid > li',
        )[1];
        if (secondBook) {
          const r = secondBook.getBoundingClientRect();
          secondBookPos.push({ left: r.left, top: r.top });
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      Object.assign(window, {
        __stopExpandSample: () => {
          active = false;
          return { titleTops, secondBookPos };
        },
      });
    });

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toHaveCSS('width', '720px');

    // Wait for all layout projections & staggered reveals to settle.
    await expect
      .poll(async () =>
        nav.evaluate((root) =>
          [
            ...root.querySelectorAll<HTMLElement>(
              '[data-nav-title], [data-board-sites], .navigation-bookmark-grid > li',
            ),
          ].every((el) => {
            const s = getComputedStyle(el);
            return s.opacity === '1' && s.transform === 'none';
          }),
        ),
      )
      .toBe(true);

    const samples = await page.evaluate(() =>
      (
        window as unknown as {
          __stopExpandSample: () => {
            titleTops: number[];
            secondBookPos: { left: number; top: number }[];
          };
        }
      ).__stopExpandSample(),
    );

    // 2. Titles remain aligned on the exact top baseline throughout expansion (no vertical misalignment).
    expect(samples.titleTops.length).toBeGreaterThan(0);
    for (const top of samples.titleTops) {
      expect(Math.abs(top - before.firstTitleTop)).toBeLessThan(1.5);
    }

    // 4. Zero vertical jump (< 1px) for separator, first site row, and category title.
    const expandedMetrics = await nav.evaluate((root) => {
      const sep = root
        .querySelector('[data-slot="resizable-handle"]')!
        .getBoundingClientRect();
      const firstCol = root.querySelector(
        '[data-board-layer] [data-navigation-column]:first-child',
      )!;
      const firstTitle = firstCol
        .querySelector('h2 [data-nav-title]')!
        .getBoundingClientRect();
      const firstSite = firstCol
        .querySelector('[data-board-sites] [data-sidebar="menu-item"]')!
        .getBoundingClientRect();
      const bookItems = [
        ...root.querySelectorAll<HTMLElement>('.navigation-bookmark-grid > li'),
      ].map((el) => el.getBoundingClientRect());
      return {
        sepTop: sep.top,
        firstTitleTop: firstTitle.top,
        firstSiteTop: firstSite.top,
        books: bookItems.slice(0, 2).map((r) => ({ left: r.left, top: r.top })),
        bookTransforms: [
          ...root.querySelectorAll<HTMLElement>(
            '.navigation-bookmark-grid > li',
          ),
        ].map((el) => getComputedStyle(el).transform),
      };
    });

    expect(Math.abs(expandedMetrics.sepTop - before.sepTop)).toBeLessThan(1);
    expect(
      Math.abs(expandedMetrics.firstTitleTop - before.firstTitleTop),
    ).toBeLessThan(1);
    expect(
      Math.abs(expandedMetrics.firstSiteTop - before.firstSiteTop),
    ).toBeLessThan(1);

    // 5. Bookmarks arranged side-by-side without residual transform, with intermediate 2D positions.
    expect(expandedMetrics.books[1]!.left).toBeGreaterThan(
      expandedMetrics.books[0]!.left + 100,
    );
    expect(
      Math.abs(expandedMetrics.books[1]!.top - expandedMetrics.books[0]!.top),
    ).toBeLessThan(2);
    for (const t of expandedMetrics.bookTransforms) expect(t).toBe('none');
    expect(
      samples.secondBookPos.some(
        (pos) =>
          Math.abs(pos.left - expandedMetrics.books[1]!.left) > 5 ||
          Math.abs(pos.top - expandedMetrics.books[1]!.top) > 5,
      ),
    ).toBe(true);

    // 1. Horizontal scroll keeps each column's h2 locked with its own website list.
    const board = nav.getByRole('region', { name: '常用网站看板' });
    const headerSiteOffsetBefore = await board.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('[data-navigation-column]')].map(
        (col) => {
          const title = col
            .querySelector('h2 [data-nav-title]')!
            .getBoundingClientRect();
          const site = col
            .querySelector('[data-board-sites] [data-sidebar="menu-item"]')!
            .getBoundingClientRect();
          return title.left - site.left;
        },
      ),
    );

    await board.evaluate((el) => {
      el.scrollTo({ left: 220, behavior: 'auto' });
    });
    await expect
      .poll(() => board.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(150);

    const headerSiteOffsetAfter = await board.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('[data-navigation-column]')].map(
        (col) => {
          const title = col
            .querySelector('h2 [data-nav-title]')!
            .getBoundingClientRect();
          const site = col
            .querySelector('[data-board-sites] [data-sidebar="menu-item"]')!
            .getBoundingClientRect();
          return { delta: title.left - site.left, titleLeft: title.left };
        },
      ),
    );
    for (let i = 0; i < headerSiteOffsetBefore.length; i++) {
      expect(
        Math.abs(headerSiteOffsetAfter[i]!.delta - headerSiteOffsetBefore[i]!),
      ).toBeLessThan(0.5);
    }

    // 3. Collapsing restores visible, aligned category indicator capsule and single-column zero-jump layout.
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(nav).toHaveCSS('width', '240px');
    await expect
      .poll(async () =>
        nav.evaluate((root) =>
          [
            ...root.querySelectorAll<HTMLElement>(
              '[data-nav-title], .navigation-bookmark-grid > li',
            ),
          ].every((el) => getComputedStyle(el).transform === 'none'),
        ),
      )
      .toBe(true);

    const afterCollapse = await snapshotCollapsed();
    expect(Math.abs(afterCollapse.sepTop - before.sepTop)).toBeLessThan(1);
    expect(
      Math.abs(afterCollapse.firstSiteTop - before.firstSiteTop),
    ).toBeLessThan(1);
    expect(afterCollapse.pill.opacity).toBeGreaterThan(0);
    expect(afterCollapse.pill.width).toBeGreaterThan(0);
    expect(
      Math.abs(afterCollapse.pill.left - afterCollapse.activeTab.left),
    ).toBeLessThan(1);
    expect(
      Math.abs(afterCollapse.pill.width - afterCollapse.activeTab.width),
    ).toBeLessThan(1);
    expect(
      Math.abs(afterCollapse.pill.top - afterCollapse.activeTab.top),
    ).toBeLessThan(1);
    expect(afterCollapse.books[1]!.top).toBeGreaterThan(
      afterCollapse.books[0]!.top + 10,
    );
    await expect(separator).toBeVisible();
  });
}
