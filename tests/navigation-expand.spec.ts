import { expect, test, type Page } from './app-test';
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
          const animations = document
            .getAnimations()
            .filter(
              (item) =>
                item instanceof CSSTransition &&
                item.transitionProperty === 'width' &&
                (item.effect as KeyframeEffect).target?.matches(
                  '.resource-layout :is([data-slot=sidebar-gap], [data-slot=sidebar-container])',
                ),
            );
          if (animations.length) {
            for (const animation of animations) {
              animation.pause();
              animation.currentTime = 300;
            }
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
      const timing = await sidebar(page).evaluate((nav) => {
        const animation = nav
          .getAnimations()
          .find(
            (item) =>
              item instanceof CSSTransition &&
              item.transitionProperty === 'width',
          )!;
        return animation.effect!.getTiming().duration;
      });
      expect(timing).toBe(600);
      const middle = await geometry(page);
      expect(middle.width).toBeCloseTo((start + target) / 2, 0);
      const middleLayout = await page.evaluate(() => ({
        gap: document
          .querySelector('.resource-layout [data-slot=sidebar-gap]')!
          .getBoundingClientRect().width,
        rootTransitions: getComputedStyle(
          document.documentElement,
        ).transitionProperty.split(', '),
      }));
      expect(middleLayout.gap).toBe(middle.width);
      expect(middleLayout.rootTransitions).not.toContain('--navigation-width');
      expect(side === 'left' ? middle.left : middle.right).toBe(
        side === 'left' ? 0 : 1440,
      );
      expectCentered(middle);
      await page.evaluate(() => {
        const boxes = document.querySelectorAll(
          '.resource-layout :is([data-slot=sidebar-gap], [data-slot=sidebar-container])',
        );
        for (const box of boxes) {
          for (const animation of box.getAnimations()) animation.finish();
        }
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
    const resize = await page.evaluateHandle(() => {
      const boxes = document.querySelectorAll(
        '.resource-layout :is([data-slot=sidebar-gap], [data-slot=sidebar-container])',
      );
      const result = new Promise((resolve) => {
        window.addEventListener(
          'resize',
          () => {
            resolve(
              Array.from(boxes, (box) => ({
                width: box.getBoundingClientRect().width,
                animating: box
                  .getAnimations()
                  .some(
                    (animation) =>
                      animation instanceof CSSTransition &&
                      animation.transitionProperty === 'width',
                  ),
              })),
            );
          },
          { once: true },
        );
      });
      return { result };
    });
    await page.setViewportSize({ width: 1360, height: 900 });
    expect(await resize.evaluate(({ result }) => result)).toEqual([
      { width: 680, animating: false },
      { width: 680, animating: false },
    ]);
    await page.setViewportSize({ width: 1440, height: 900 });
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
    await sidebar(page).evaluate((nav) =>
      nav
        .getAnimations()
        .some(
          (animation) =>
            animation instanceof CSSTransition &&
            animation.transitionProperty === 'width',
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
  await expect(sidebar(page).locator('[data-board-exit]')).toHaveCount(0);
  await expect(sidebar(page).locator('[data-category-indicator]')).toHaveCSS(
    'opacity',
    '1',
  );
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
      const nav = trigger.closest('[data-slot=sidebar-container]')!;
      const gap = document.querySelector(
        '.resource-layout [data-slot=sidebar-gap]',
      )!;
      const point = (el: Element) => {
        const { left, top } = el.getBoundingClientRect();
        return [left, top] as const;
      };
      const read = () => {
        const label = home.querySelector<HTMLElement>(
          home.dataset.halfWidth === 'true'
            ? '[data-board-layer][data-active="true"] [data-nav-title="work"]'
            : '[data-narrow-layer][data-active="true"] [data-nav-title="work"]',
        )!;
        const sites = home.querySelector<HTMLElement>(
          home.dataset.halfWidth === 'true'
            ? '[data-board-layer] [data-board-selected="true"] > div'
            : '[data-narrow-layer] [data-state="active"] > div',
        )!;
        return {
          label: point(label),
          sites: point(sites),
          width: nav.getBoundingClientRect().width,
          reserved: gap.getBoundingClientRect().width,
          nonSelectedOpacities: [
            ...home.querySelectorAll<HTMLElement>('[data-board-sites]'),
          ]
            .slice(1, 3)
            .map((el) => Number(getComputedStyle(el).opacity)),
          activeOpacity: Number(getComputedStyle(sites).opacity),
          widthDuration: nav
            .getAnimations()
            .find(
              (animation) =>
                animation instanceof CSSTransition &&
                animation.transitionProperty === 'width',
            )
            ?.effect?.getTiming().duration,
        };
      };
      // Sample the inversion before a slow headless paint advances the clock.
      const documentRoot = document.documentElement;
      async function toggle() {
        const committed = new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(documentRoot, {
            attributes: true,
            attributeFilter: ['data-navigation-expanded'],
          });
        });
        trigger.click();
        await committed;
        const animations = [
          ...home.getAnimations({ subtree: true }),
          ...[nav, gap]
            .flatMap((box) => box.getAnimations())
            .filter(
              (animation) =>
                animation instanceof CSSTransition &&
                animation.transitionProperty === 'width',
            ),
        ];
        for (const animation of animations) animation.pause();
        return (time: number) => {
          for (const animation of animations) animation.currentTime = time;
          return read();
        };
      }

      const before = read();
      const expand = await toggle();
      const start = expand(0);
      const mid = expand(320);

      const collapse = await toggle();
      const reversal = collapse(0);
      const closing = collapse(120);

      const expandAgain = await toggle();
      const reopen = expandAgain(0);
      for (const animation of document.getAnimations()) {
        if (animation.playState === 'paused' || animation.pending)
          animation.play();
      }

      return { before, start, mid, reversal, closing, reopen };
    },
  );

  for (const frame of Object.values(trajectory))
    expect(Math.abs(frame.width - frame.reserved)).toBeLessThan(0.05);
  expect(
    Math.abs(trajectory.reversal.width - trajectory.mid.width),
  ).toBeLessThan(0.05);
  expect(
    Math.abs(trajectory.reopen.width - trajectory.closing.width),
  ).toBeLessThan(0.05);

  for (const key of ['label', 'sites'] as const) {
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
  expect(trajectory.reversal.widthDuration).toBe(600);
  expect(trajectory.reopen.widthDuration).toBe(600);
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

for (const rate of [1, 0.25, 0.1]) {
  test(`native navigation motion stays on the width clock at ${rate}×`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await useNavigationFixture(page, overflowNavigation);
    await mockSuggestions(page);
    await page.goto('/');
    const button = sidebar(page).getByRole('button', { name: toggleName });

    const result = await button.evaluate(
      async (trigger: HTMLButtonElement, rate) => {
        const nav = trigger.closest('[data-slot="sidebar-container"]')!;
        const frame = () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
        const time = (animation: Animation) => Number(animation.currentTime);
        const widthTransition = () =>
          nav
            .getAnimations()
            .find(
              (item) =>
                item instanceof CSSTransition &&
                item.transitionProperty === 'width',
            )!;
        const get = (selector: string) =>
          nav.querySelector<HTMLElement>(selector)!;
        const animationFor = (node: HTMLElement, property: string) =>
          node
            .getAnimations()
            .find((item) =>
              (item.effect as KeyframeEffect)
                .getKeyframes()
                .some((key) => property in key),
            )!;
        async function setRate(animations: Animation[]) {
          for (const animation of document.getAnimations())
            animation.updatePlaybackRate(rate);
          await Promise.all(animations.map((animation) => animation.ready));
        }
        async function reach(animation: Animation, target: number) {
          while (time(animation) < target) await frame();
        }
        const summary = (animation: Animation, width: Animation) => ({
          native: animation.constructor === Animation,
          documentTimeline: animation.timeline === document.timeline,
          duration: animation.effect!.getTiming().duration,
          delay: animation.effect!.getTiming().delay,
          drift: Math.abs(time(animation) - time(width)),
        });

        function toggle() {
          return new Promise<void>((resolve) => {
            const observer = new MutationObserver(() => {
              observer.disconnect();
              resolve();
            });
            observer.observe(document.documentElement, {
              attributes: true,
              attributeFilter: ['data-navigation-expanded'],
            });
            trigger.click();
          });
        }
        await toggle();
        const opening = widthTransition();
        const title = animationFor(
          get('[data-board-layer] [data-board-scroll]'),
          'transform',
        );
        const book = animationFor(
          get('.navigation-bookmark-grid > li:nth-child(2)'),
          'transform',
        );
        const other = animationFor(
          get('[data-board-selected="false"]'),
          'opacity',
        );
        const heading = animationFor(
          get('[data-flying-title="design"]'),
          'transform',
        );
        const outgoingPill = get('[data-category-indicator-exit]');
        const pillExit = animationFor(outgoingPill, 'opacity');
        const pillExitTiming = summary(pillExit, opening);
        await setRate([opening, title, book, other, heading]);
        const beginning = time(opening);
        const timelineStart = Number(document.timeline.currentTime);
        await reach(opening, beginning + 50);
        const elapsedRatio =
          (time(opening) - beginning) /
          (Number(document.timeline.currentTime) - timelineStart);
        await reach(opening, 280);
        const openingSamples = [title, book, other, heading].map((motion) =>
          summary(motion, opening),
        );
        const widthDuration = opening.effect!.getTiming().duration;
        const bookKeyframe = (book.effect as KeyframeEffect).getKeyframes()[0]!
          .transform;
        const openingMiddleWidth = nav.getBoundingClientRect().width;
        for (const animation of document.getAnimations()) animation.finish();
        await frame();

        const board = get('[data-board-layer] [data-board-scroll]');
        board.scrollLeft = 220;
        const beforeScroll = board.scrollLeft;
        const exitSelector = '[data-board-exit] [data-board-selected="false"]';
        await toggle();
        const closing = widthTransition();
        const exitList = get(exitSelector);
        const exit = animationFor(exitList, 'opacity');
        const pill = get('[data-category-indicator]');
        const fade = animationFor(pill, 'opacity');
        const closingBook = animationFor(
          get('.navigation-bookmark-grid > li:nth-child(2)'),
          'transform',
        );
        const closingTitle = animationFor(
          get('[data-flying-title]'),
          'transform',
        );
        // Seek the closing timeline so the early exit is sampled even if
        // the next browser paint takes longer than the full 200ms exit.
        const closingAnimations = [
          closing,
          ...nav.getAnimations({ subtree: true }),
        ];
        for (const animation of closingAnimations) {
          animation.pause();
          animation.currentTime = 50;
        }
        await setRate(closingAnimations);
        const closingSamples = [exit, fade, closingBook, closingTitle].map(
          (motion) => ({
            ...summary(motion, closing),
            rate: motion.playbackRate,
          }),
        );
        const exitScroll = get(
          '[data-board-exit] [data-board-scroll]',
        ).scrollLeft;
        const exitRect = exitList.getBoundingClientRect();
        const navRect = nav.getBoundingClientRect();
        const early = {
          time: time(exit),
          opacity: Number(getComputedStyle(exitList).opacity),
          pill: Number(getComputedStyle(pill).opacity),
          visibleWidth:
            Math.min(exitRect.right, navRect.right) -
            Math.max(exitRect.left, navRect.left),
        };
        fade.currentTime = 450;
        const middlePill = Number(getComputedStyle(pill).opacity);
        fade.currentTime = 50;
        for (const animation of closingAnimations) animation.play();
        await exit.finished;
        await frame();
        const exitRemoved = !nav.querySelector('[data-board-exit]');
        await fade.finished;
        return {
          openingSamples,
          pillExitTiming,
          widthDuration,
          elapsedRatio,
          bookKeyframe,
          openingMiddleWidth,
          closingSamples,
          early,
          exitRemoved,
          beforeScroll,
          exitScroll,
          middlePill,
          pillSettled: getComputedStyle(pill).opacity,
          inlineOpacity: pill.style.opacity,
        };
      },
      rate,
    );

    const native = { native: true, documentTimeline: true };
    expect(result.widthDuration).toBe(600);
    expect(result.pillExitTiming).toMatchObject({
      ...native,
      duration: 180,
      delay: 0,
    });
    expect(result.elapsedRatio).toBeCloseTo(rate, 1);
    expect(result.openingMiddleWidth).toBeGreaterThan(420);
    expect(result.openingMiddleWidth).toBeLessThan(600);
    expect(result.openingSamples).toMatchObject([
      { ...native, duration: 600, delay: 0 },
      { ...native, duration: 200, delay: 260 },
      { ...native, duration: 225, delay: 260 },
      { ...native, duration: 600, delay: 0 },
    ]);
    expect(result.closingSamples).toMatchObject([
      { ...native, rate, duration: 160, delay: 0 },
      { ...native, rate, duration: 200, delay: 360 },
      { ...native, rate, duration: 200, delay: 320 },
      { ...native, rate, duration: 600, delay: 0 },
    ]);
    for (const sample of [...result.openingSamples, ...result.closingSamples])
      expect(sample.drift).toBeLessThan(2);
    expect(result.bookKeyframe).toBe('translateY(6px)');
    expect(result.beforeScroll).toBeGreaterThan(0);
    expect(result.exitScroll).toBe(result.beforeScroll);
    expect(result.early.time).toBe(50);
    expect(result.early.opacity).toBeGreaterThan(0.7);
    expect(result.early.visibleWidth).toBeGreaterThan(0);
    expect(result.early.opacity).toBeLessThan(1);
    expect(result.early.pill).toBe(0);
    expect(result.exitRemoved).toBe(true);
    expect(result.middlePill).toBeGreaterThan(0);
    expect(result.middlePill).toBeLessThan(1);
    expect(result.pillSettled).toBe('1');
    expect(result.inlineOpacity).toBe('');
  });
}

for (const side of ['left', 'right'] as const) {
  test(`fixes vertical jump, title sync, horizontal scroll lock, collapsed capsule, and bookmark layout (${side})`, async ({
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

    // Record mid-transition frames while expanding to verify title alignment and bookmark layout.
    await nav.evaluate((root) => {
      const titleTops: number[] = [];
      let active = true;
      const sample = () => {
        if (!active) return;
        for (const el of root.querySelectorAll<HTMLElement>(
          '[data-board-layer] [data-nav-title]',
        )) {
          titleTops.push(el.getBoundingClientRect().top);
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      Object.assign(window, {
        __stopExpandSample: () => {
          active = false;
          return { titleTops };
        },
      });
    });

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toHaveCSS('width', '720px');

    // Wait for the FLIPs and staggered reveals to settle.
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

    // 5. Bookmarks settle side by side with clean styles.
    expect(expandedMetrics.books[1]!.left).toBeGreaterThan(
      expandedMetrics.books[0]!.left + 100,
    );
    expect(
      Math.abs(expandedMetrics.books[1]!.top - expandedMetrics.books[0]!.top),
    ).toBeLessThan(2);
    for (const t of expandedMetrics.bookTransforms) expect(t).toBe('none');
    // 1. Horizontal scroll keeps each column's h2 locked with its own website list.
    const board = nav.getByRole('region', { name: '常用网站看板' });
    const headerSiteOffsetBefore = await board.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('[data-navigation-column]')].flatMap(
        (col) => {
          const title = col
            .querySelector('h2 [data-nav-title]')!
            .getBoundingClientRect();
          const site = col
            .querySelector('[data-board-sites] [data-sidebar="menu-item"]')
            ?.getBoundingClientRect();
          if (!site) return [];
          return [title.left - site.left];
        },
      ),
    );

    await board.evaluate((el) => {
      el.scrollTo({ left: 220, behavior: 'auto' });
    });
    await expect
      .poll(() => board.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(150);
    await expect(board.locator('[data-board-sites="extra-3"]')).toHaveCount(1);

    const headerSiteOffsetAfter = await board.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>('[data-navigation-column]')].flatMap(
        (col) => {
          const title = col
            .querySelector('h2 [data-nav-title]')!
            .getBoundingClientRect();
          const site = col
            .querySelector('[data-board-sites] [data-sidebar="menu-item"]')
            ?.getBoundingClientRect();
          return site ? [title.left - site.left] : [];
        },
      ),
    );
    expect(headerSiteOffsetBefore.length).toBeGreaterThan(3);
    expect(headerSiteOffsetAfter.length).toBeGreaterThan(3);
    for (const delta of [...headerSiteOffsetBefore, ...headerSiteOffsetAfter])
      expect(Math.abs(delta - headerSiteOffsetBefore[0]!)).toBeLessThan(0.5);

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

for (const side of ['left', 'right'] as const) {
  test(`first column title and site icon match on both axes and the outgoing pill holds its position (${side})`, async ({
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
            layout: { navigationSide: side },
          }),
        );
      },
      { key: PREFERENCES_KEY, side },
    );
    await page.goto('/');
    const nav = sidebar(page);
    const toggle = nav.getByRole('button', { name: toggleName });
    const results = await toggle.evaluate(async (button: HTMLButtonElement) => {
      const root = button.closest('[data-slot="sidebar-container"]')!;
      const bounds = (selector: string) =>
        root.querySelector(selector)!.getBoundingClientRect().toJSON();
      const positions = (expanded: boolean) => {
        const scope = expanded
          ? '[data-board-layer] section:first-child'
          : '[data-narrow-layer]';
        const localPosition = (selector: string) => {
          const { left, top } = bounds(scope + selector);
          return {
            left: left - bounds('[data-slot="sidebar-inner"]').left,
            top,
          };
        };
        return {
          title: localPosition(' [data-nav-title="work"]'),
          icon: localPosition(' [data-sidebar="menu-button"] > :first-child'),
        };
      };
      function switchMode() {
        return new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(button, { attributeFilter: ['aria-expanded'] });
          button.click();
        });
      }
      const before = positions(false);
      const pillBefore = bounds('[data-category-indicator]');
      const gap =
        bounds('[data-slot="sidebar-inner"]').right -
        button.getBoundingClientRect().right;
      await switchMode();
      const animations = document.getAnimations();
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = 0;
      }
      const pill = root.querySelector<HTMLElement>(
        '[data-category-indicator-exit]',
      )!;
      const pillStart = pill.getBoundingClientRect().toJSON();
      const pillOpacity = () => Number(getComputedStyle(pill).opacity);
      // Hit-test both painted surfaces at t=0, where the opaque capsule
      // covered the first title in the recorded regression.
      const overlay = pill.parentElement!;
      const title = root.querySelector<HTMLElement>(
        '[data-board-layer] [data-nav-title]',
      )!;
      const rect = title.getBoundingClientRect();
      overlay.inert = false;
      pill.style.pointerEvents = 'auto';
      const stack = document.elementsFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      const titleOnTop =
        stack.includes(title) && stack.indexOf(pill) > stack.indexOf(title);
      overlay.inert = true;
      pill.style.removeProperty('pointer-events');
      const startOpacity = pillOpacity();
      const start = positions(true);
      for (const animation of animations) animation.currentTime = 90;
      const middleOpacity = pillOpacity();
      const pillMid = pill.getBoundingClientRect().toJSON();
      const middle = positions(true);
      for (const animation of animations) animation.finish();
      await Promise.resolve();
      const expanded = positions(true);
      await switchMode();
      const closing = document.getAnimations();
      for (const animation of closing) {
        animation.pause();
        animation.currentTime = 90;
      }
      const closingMiddle = positions(false);
      for (const animation of closing) animation.finish();
      return {
        before,
        start,
        middle,
        expanded,
        closingMiddle,
        after: positions(false),
        gap,
        pillBefore,
        pillStart,
        pillMid,
        titleOnTop,
        startOpacity,
        middleOpacity,
      };
    });
    expect(Math.abs(results.gap - 13)).toBeLessThan(1.5);
    for (const frame of [
      results.start,
      results.middle,
      results.expanded,
      results.closingMiddle,
      results.after,
    ])
      for (const element of ['title', 'icon'] as const)
        for (const axis of ['left', 'top'] as const)
          expect(
            Math.abs(frame[element][axis] - results.before[element][axis]),
          ).toBeLessThan(0.5);
    for (const frame of [results.pillStart, results.pillMid])
      for (const axis of ['left', 'top'] as const)
        expect(Math.abs(frame[axis] - results.pillBefore[axis])).toBeLessThan(
          0.5,
        );
    expect(results.titleOnTop).toBe(true);
    expect(results.startOpacity).toBe(1);
    expect(results.middleOpacity).toBeGreaterThan(0);
    expect(results.middleOpacity).toBeLessThan(1);
    await expect(nav.locator('[data-category-indicator-exit]')).toHaveCount(0);
  });
}

test('third group swaps in place and the collapsed pill lights only its selected tab', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useNavigationFixture(page, {
    ...overflowNavigation,
    categories: overflowNavigation.categories.map((category) =>
      category.id === 'daily' ? { ...category, name: '开发' } : category,
    ),
  });
  await mockSuggestions(page);
  await page.goto('/');
  const nav = sidebar(page);
  await nav.getByRole('tab', { name: '开发', exact: true }).click();
  await expect(nav.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  const frames = await nav
    .getByRole('button', { name: toggleName })
    .evaluate(async (button: HTMLButtonElement) => {
      const root = button.closest('[data-slot="sidebar-container"]')!;
      const get = (selector: string) =>
        root.querySelector<HTMLElement>(selector)!;
      const opacity = (el: HTMLElement) => Number(getComputedStyle(el).opacity);
      const read = (el: HTMLElement) => ({
        x: el.getBoundingClientRect().left,
        opacity: opacity(el),
      });
      const columns = (layer: string) =>
        [...root.querySelectorAll(`${layer} [data-navigation-column]`)].flatMap(
          (column) => {
            const title = column.querySelector<HTMLElement>(
              'h2 [data-nav-title]',
            )!;
            const sites =
              column.querySelector<HTMLElement>('[data-board-sites]');
            return sites
              ? [
                  {
                    title: title.getBoundingClientRect().left,
                    sites: read(sites),
                  },
                ]
              : [];
          },
        );
      async function switchMode() {
        const updated = new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(button, { attributeFilter: ['aria-expanded'] });
        });
        button.click();
        await updated;
        const motions = document.getAnimations();
        for (const motion of motions) motion.pause();
        return {
          seek(time: number) {
            for (const motion of motions) motion.currentTime = time;
          },
          finish() {
            for (const motion of motions) motion.finish();
          },
        };
      }
      const narrow = '[data-narrow-layer] [data-state="active"].nav-scroll';
      const oldX = get(narrow).getBoundingClientRect().left;
      const tabX = get('[data-nav-title="daily"]').getBoundingClientRect().left;
      const flightX = () =>
        get('[data-flying-title="daily"]').getBoundingClientRect().left;
      const opening = await switchMode();
      opening.seek(0);
      const firstX = flightX();
      const start = columns('[data-board-layer]');
      opening.seek(90);
      const outgoing = read(
        get('[data-narrow-exit] [data-state="active"].nav-scroll'),
      );
      opening.seek(400);
      const middleX = flightX();
      const middle = columns('[data-board-layer]');
      opening.finish();
      await Promise.resolve();

      const closing = await switchMode();
      closing.seek(0);
      const returnStart = flightX();
      closing.seek(200);
      const returnMiddle = flightX();
      closing.seek(80);
      const exit = columns('[data-board-exit]');
      const stillHidden = opacity(get(narrow));
      const pill = get('[data-category-indicator]');
      closing.seek(359);
      const earlyPill = opacity(pill);
      const returningSites = opacity(get(narrow));
      closing.seek(450);
      const pillRect = pill.getBoundingClientRect();
      const activeRect = get(
        '[role="tab"][aria-selected="true"]',
      ).getBoundingClientRect();
      const centeredPill = opacity(pill);
      closing.finish();
      return {
        oldX,
        outgoing,
        tabX,
        firstX,
        middleX,
        returnStart,
        returnMiddle,
        start,
        middle,
        exit,
        stillHidden,
        earlyPill,
        returningSites,
        pillDelta: pillRect.left - activeRect.left,
        centeredPill,
      };
    });

  expect(Math.abs(frames.oldX - frames.outgoing.x)).toBeLessThan(0.5);
  expect(frames.outgoing.opacity).toBeGreaterThan(0);
  expect(frames.outgoing.opacity).toBeLessThan(1);
  expect(Math.abs(frames.firstX - frames.tabX)).toBeLessThan(0.5);
  expect(frames.middleX).toBeGreaterThan(frames.tabX + 1);
  expect(frames.middleX).toBeLessThan(frames.start[2]!.title - 1);
  expect(Math.abs(frames.returnStart - frames.start[2]!.title)).toBeLessThan(
    0.5,
  );
  expect(Math.abs(frames.returnMiddle - frames.middleX)).toBeLessThan(0.5);
  expect(frames.middle[2]!.sites.opacity).toBeGreaterThan(0);
  expect(frames.exit[2]!.sites.opacity).toBeGreaterThan(0);
  expect(frames.exit[2]!.sites.opacity).toBeLessThan(1);
  expect(frames.start.length).toBeGreaterThan(3);
  expect(frames.middle).toHaveLength(frames.start.length);
  expect(frames.exit).toHaveLength(frames.start.length);
  for (const [index, initial] of frames.start.entries()) {
    expect(initial.sites.opacity).toBe(0);
    for (const column of [frames.middle[index]!, frames.exit[index]!]) {
      expect(Math.abs(column.sites.x - initial.sites.x)).toBeLessThan(0.5);
      expect(Math.abs(column.title - initial.title)).toBeLessThan(0.5);
    }
  }
  expect(frames.stillHidden).toBe(0);
  expect(frames.earlyPill).toBe(0);
  expect(frames.returningSites).toBeGreaterThan(0);
  expect(Math.abs(frames.pillDelta)).toBeLessThan(0.5);
  expect(frames.centeredPill).toBeGreaterThan(0);
  await expect(
    nav.locator('[data-board-exit], [data-narrow-exit]'),
  ).toHaveCount(0);
  await expect(nav.locator('[data-category-indicator]')).toHaveCSS(
    'opacity',
    '1',
  );
});

test('selected category title color transitions in sync with capsule fade across expand, collapse, reversal, and reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useNavigationFixture(page, overflowNavigation);
  await mockSuggestions(page);
  await page.goto('/');

  const nav = sidebar(page);
  const button = nav.getByRole('button', { name: toggleName });

  // 1. Default first tab ("work"): keepFirst path (no flying copy)
  const firstResult = await button.evaluate(
    async (trigger: HTMLButtonElement) => {
      const home = document.querySelector<HTMLElement>(
        '.resource-layout .navigation-home',
      )!;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgb = (css: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return `${d[0]},${d[1]},${d[2]},${d[3]}`;
      };
      const findColorAnim = (el: Element | null) =>
        el
          ?.getAnimations()
          .find((a) =>
            (a.effect as KeyframeEffect)
              .getKeyframes()
              .some((frame) => 'color' in frame),
          );
      const toggle = () =>
        new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-navigation-expanded'],
          });
          trigger.click();
        });

      const activeTabTitle = home.querySelector<HTMLElement>(
        '[data-narrow-layer] [data-nav-title="work"]',
      )!;
      const activeColor = getComputedStyle(activeTabTitle).color;

      await toggle();
      const boardTitle = home.querySelector<HTMLElement>(
        '[data-board-layer] [data-nav-title="work"]',
      )!;
      const pillExit = home.querySelector<HTMLElement>(
        '[data-category-indicator-exit]',
      )!;
      const expandColorAnim = findColorAnim(boardTitle)!;
      const expandPillAnim = pillExit.getAnimations()[0]!;
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 90;
      }
      const midExpandColor = getComputedStyle(boardTitle).color;
      const midExpandPillOpacity = Number(getComputedStyle(pillExit).opacity);
      const expandTiming = {
        duration: expandColorAnim.effect!.getTiming().duration,
        delay: expandColorAnim.effect!.getTiming().delay,
        pillDuration: expandPillAnim.effect!.getTiming().duration,
        pillDelay: expandPillAnim.effect!.getTiming().delay,
      };
      for (const a of document.getAnimations()) a.finish();
      await Promise.all(document.getAnimations().map((a) => a.finished));
      await new Promise(requestAnimationFrame);
      const mutedColor = getComputedStyle(boardTitle).color;
      const inlineAfterExpand = boardTitle.style.color;

      // Collapse: 0 -> 360ms stays muted, 360 -> 560ms lights up in sync with pill
      await toggle();
      const collapsedTitle = home.querySelector<HTMLElement>(
        '[data-narrow-layer] [data-nav-title="work"]',
      )!;
      const pillEnter = home.querySelector<HTMLElement>(
        '[data-category-indicator]',
      )!;
      const collapseColorAnim = findColorAnim(collapsedTitle)!;
      const collapsePillAnim = pillEnter.getAnimations()[0]!;
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 200;
      }
      const earlyCollapseColor = getComputedStyle(collapsedTitle).color;
      const earlyCollapsePillOpacity = Number(
        getComputedStyle(pillEnter).opacity,
      );
      for (const a of document.getAnimations()) a.currentTime = 460;
      const midCollapseColor = getComputedStyle(collapsedTitle).color;
      const midCollapsePillOpacity = Number(
        getComputedStyle(pillEnter).opacity,
      );
      const collapseTiming = {
        duration: collapseColorAnim.effect!.getTiming().duration,
        delay: collapseColorAnim.effect!.getTiming().delay,
        pillDuration: collapsePillAnim.effect!.getTiming().duration,
        pillDelay: collapsePillAnim.effect!.getTiming().delay,
      };
      for (const a of document.getAnimations()) a.finish();
      await Promise.all(document.getAnimations().map((a) => a.finished));
      await new Promise(requestAnimationFrame);
      const settledColor = getComputedStyle(collapsedTitle).color;
      const inlineAfterCollapse = collapsedTitle.style.color;

      return {
        activeColor: rgb(activeColor),
        mutedColor: rgb(mutedColor),
        settledColor: rgb(settledColor),
        midExpandColor: rgb(midExpandColor),
        midExpandPillOpacity,
        expandTiming,
        inlineAfterExpand,
        earlyCollapseColor: rgb(earlyCollapseColor),
        earlyCollapsePillOpacity,
        midCollapseColor: rgb(midCollapseColor),
        midCollapsePillOpacity,
        collapseTiming,
        inlineAfterCollapse,
      };
    },
  );

  expect(firstResult.activeColor).not.toBe(firstResult.mutedColor);
  expect(firstResult.expandTiming).toEqual({
    duration: 180,
    delay: 0,
    pillDuration: 180,
    pillDelay: 0,
  });
  expect(firstResult.midExpandColor).not.toBe(firstResult.activeColor);
  expect(firstResult.midExpandColor).not.toBe(firstResult.mutedColor);
  expect(firstResult.midExpandPillOpacity).toBeGreaterThan(0);
  expect(firstResult.midExpandPillOpacity).toBeLessThan(1);
  expect(firstResult.inlineAfterExpand).toBe('');

  expect(firstResult.collapseTiming).toEqual({
    duration: 200,
    delay: 360,
    pillDuration: 200,
    pillDelay: 360,
  });
  expect(firstResult.earlyCollapseColor).toBe(firstResult.mutedColor);
  expect(firstResult.earlyCollapsePillOpacity).toBe(0);
  expect(firstResult.midCollapseColor).not.toBe(firstResult.mutedColor);
  expect(firstResult.midCollapseColor).not.toBe(firstResult.activeColor);
  expect(firstResult.midCollapsePillOpacity).toBeGreaterThan(0);
  expect(firstResult.midCollapsePillOpacity).toBeLessThan(1);
  expect(firstResult.settledColor).toBe(firstResult.activeColor);
  expect(firstResult.inlineAfterCollapse).toBe('');

  // 2. Second tab ("design"): flying copy path + mid-flight reversal
  await nav.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(nav.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  const flyingResult = await button.evaluate(
    async (trigger: HTMLButtonElement) => {
      const home = document.querySelector<HTMLElement>(
        '.resource-layout .navigation-home',
      )!;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgb = (css: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return `${d[0]},${d[1]},${d[2]},${d[3]}`;
      };
      const findColorAnim = (el: Element | null) =>
        el
          ?.getAnimations()
          .find((a) =>
            (a.effect as KeyframeEffect)
              .getKeyframes()
              .some((frame) => 'color' in frame),
          );
      const toggle = () =>
        new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-navigation-expanded'],
          });
          trigger.click();
        });

      await toggle();
      const flyingExpand = home.querySelector<HTMLElement>(
        '[data-flying-title="design"]',
      )!;
      const expandAnim = findColorAnim(flyingExpand)!;
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 90;
      }
      const midColor = getComputedStyle(flyingExpand).color;
      // Rapidly reverse mid-flight from current interpolated color
      for (const a of document.getAnimations()) a.play();
      await toggle();
      const flyingCollapse = home.querySelector<HTMLElement>(
        '[data-flying-title="design"]',
      )!;
      const reverseAnim = findColorAnim(flyingCollapse)!;
      const reverseKeyframes = (
        reverseAnim.effect as KeyframeEffect
      ).getKeyframes();
      for (const a of document.getAnimations()) a.finish();
      await Promise.all(document.getAnimations().map((a) => a.finished));
      await new Promise(requestAnimationFrame);
      const finalTab = home.querySelector<HTMLElement>(
        '[data-narrow-layer] [data-nav-title="design"]',
      )!;
      return {
        hasExpandAnim: Boolean(expandAnim),
        midColor: rgb(midColor),
        reverseFromColor: rgb(String(reverseKeyframes[0]!.color)),
        reverseDelay: reverseAnim.effect!.getTiming().delay,
        finalInlineColor: finalTab.style.color,
        finalColorAnimCount: finalTab
          .getAnimations()
          .filter((a) =>
            (a.effect as KeyframeEffect)
              .getKeyframes()
              .some((frame) => 'color' in frame),
          ).length,
      };
    },
  );
  expect(flyingResult.hasExpandAnim).toBe(true);
  expect(flyingResult.reverseFromColor).toBe(flyingResult.midColor);
  expect(flyingResult.reverseDelay).toBe(360);
  expect(flyingResult.finalInlineColor).toBe('');
  expect(flyingResult.finalColorAnimCount).toBe(0);

  // 3. Reduced motion: instant color switch with zero color animations
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const reducedExpand = await nav.evaluate((root) => {
    const label = root.querySelector<HTMLElement>('[data-nav-title="design"]')!;
    return {
      animations: label.getAnimations().length,
      inlineColor: label.style.color,
    };
  });
  expect(reducedExpand).toEqual({ animations: 0, inlineColor: '' });
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  const reducedCollapse = await nav.evaluate((root) => {
    const label = root.querySelector<HTMLElement>('[data-nav-title="design"]')!;
    return {
      animations: label.getAnimations().length,
      inlineColor: label.style.color,
    };
  });
  expect(reducedCollapse).toEqual({ animations: 0, inlineColor: '' });
});

for (const side of ['left', 'right'] as const) {
  test(`root bookmarks never collide during expansion or collapse (${side})`, async ({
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
            layout: { navigationSide: side, navigationWidth: 'spacious' },
          }),
        );
      },
      { key: PREFERENCES_KEY, side },
    );
    await page.goto('/');
    const trigger = sidebar(page).getByRole('button', { name: toggleName });
    await trigger.evaluate(async (button: HTMLButtonElement) => {
      const root = button.closest('[data-slot="sidebar-container"]')!;
      const grid = root.querySelector<HTMLElement>(
        '.navigation-bookmark-grid',
      )!;
      const first = grid.firstElementChild!;
      const second = grid.children[1]!;
      const header = (item: Element) =>
        item.querySelector(':scope > button')!.getBoundingClientRect();
      for (const delay of [260, 320]) {
        const before = header(first);
        const beforeSecond = header(second);
        const committed = new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve();
          });
          observer.observe(button, { attributeFilter: ['aria-expanded'] });
        });
        button.click();
        await committed;
        const animations = document.getAnimations();
        for (const animation of animations) animation.pause();
        const outgoing = grid.querySelector('[data-bookmark-exit="0"]')!;
        for (let time = 0; time <= 600; time += 5) {
          for (const animation of animations) animation.currentTime = time;
          const front = header(first);
          if (
            Math.abs(front.top - before.top) >= 0.5 ||
            getComputedStyle(first).opacity !== '1'
          )
            throw new Error(
              `First bookmark moved vertically or faded at ${time}ms`,
            );
          if (time === 0) {
            const start = header(outgoing);
            if (
              Math.abs(start.left - beforeSecond.left) >= 0.5 ||
              Math.abs(start.top - beforeSecond.top) >= 0.5 ||
              Math.abs(front.right - before.right) >= 0.5
            )
              throw new Error(
                'Bookmark exit or first arrow jumped on the first frame',
              );
          }
          const opacity = (node: Element) =>
            Number(getComputedStyle(node).opacity);
          if (time < 160 && opacity(outgoing) <= 0)
            throw new Error(`Missing outgoing bookmark at ${time}ms`);
          if (time <= delay && opacity(second) !== 0)
            throw new Error(`Incoming bookmark visible too early at ${time}ms`);
          for (const item of [outgoing, second]) {
            if (!opacity(item)) continue;
            const back = header(item);
            if (
              front.left < back.right &&
              front.right > back.left &&
              front.top < back.bottom &&
              front.bottom > back.top
            )
              throw new Error(`Visible bookmark rows collided at ${time}ms`);
          }
        }
        for (const animation of animations) animation.finish();
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        if (grid.querySelector('[data-bookmark-exit]'))
          throw new Error('Exit snapshot survived');
        for (const item of [grid, first, second]) {
          const style = getComputedStyle(item);
          if (
            style.transform !== 'none' ||
            style.opacity !== '1' ||
            style.filter !== 'none'
          )
            throw new Error('Bookmark animation styles survived');
        }
      }
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await trigger.click();
    const grid = sidebar(page).locator('.navigation-bookmark-grid');
    await expect(grid).toHaveCSS('transform', 'none');
    await expect(grid.locator('[data-bookmark-exit]')).toHaveCount(0);
    const [first, second] = await grid
      .locator(':scope > li')
      .evaluateAll((items) =>
        items.slice(0, 2).map((item) => item.getBoundingClientRect().toJSON()),
      );
    expect(second.left).toBeGreaterThanOrEqual(first.right);
    expect(second.top).toBe(first.top);
  });
}

test('board and narrow layers stay mounted and preserve scroll across expand/collapse', async ({
  page,
}) => {
  await useNavigationFixture(page, overflowNavigation);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const home = page.locator('.navigation-home');
  const board = home.locator('[data-board-layer]');
  const narrow = home.locator('[data-narrow-layer]');
  await expect(board).toHaveCount(1);
  await expect(narrow).toHaveCount(1);
  await expect(board).toHaveAttribute('data-active', 'false');
  await expect(narrow).toHaveAttribute('data-active', 'true');
  await expect(board).toHaveCSS('content-visibility', 'hidden');
  await expect(board).toHaveAttribute('aria-hidden', 'true');
  await expect(board).toHaveJSProperty('inert', true);
  await expect(narrow).not.toHaveJSProperty('inert', true);

  const button = sidebar(page).getByRole('button', { name: toggleName });
  await button.click();
  await expect(board).toHaveAttribute('data-active', 'true');
  await expect(narrow).toHaveAttribute('data-active', 'false');
  await expect(narrow).toHaveCSS('content-visibility', 'hidden');
  await expect(narrow).toHaveAttribute('aria-hidden', 'true');
  await expect(narrow).toHaveJSProperty('inert', true);
  await expect(board).not.toHaveJSProperty('inert', true);

  const boardScroll = board.locator('[data-board-scroll]');
  await boardScroll.evaluate((node) => {
    node.scrollLeft = 220;
  });
  const before = await boardScroll.evaluate((node) => node.scrollLeft);
  expect(before).toBeGreaterThan(100);

  await button.click();
  await expect(board).toHaveAttribute('data-active', 'false');
  await expect(board).toHaveCSS('content-visibility', 'hidden');
  await button.click();
  await expect(board).toHaveAttribute('data-active', 'true');
  await expect
    .poll(() => boardScroll.evaluate((node) => node.scrollLeft))
    .toBe(before);
});

const denseBoardCategories = Array.from({ length: 10 }, (_, order) => ({
  id: `dense-${order}`,
  name: `密集分类 ${order + 1}`,
  order,
}));

async function startDenseBoard(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await useNavigationFixture(page, {
    categories: denseBoardCategories,
    sites: denseBoardCategories.flatMap(({ id, order: column }) =>
      Array.from({ length: 25 }, (_, order) => ({
        id: `${id}-${order}`,
        name: `站点 ${column + 1}-${order + 1}`,
        url: `https://example.com/${column + 1}/${order + 1}`,
        category: id,
        order,
        mark: 'W',
        tone: 'neutral' as const,
      })),
    ),
  });
  await mockSuggestions(page);
  await page.goto('/');
}

test('board reveals the selected column and restores its virtual rows before the first expanded frame', async ({
  page,
}) => {
  await startDenseBoard(page);
  await page.addStyleTag({ content: 'html { font-size: 18px }' });
  const nav = sidebar(page);
  await nav.getByRole('tab', { name: '密集分类 8', exact: true }).click();
  await expect(nav.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  const narrow = nav.locator('[data-narrow-layer] .nav-scroll[data-axis="y"]');
  const before = await narrow.evaluate((node) => {
    node.scrollTop = 448;
    return { offset: node.scrollTop, height: node.scrollHeight };
  });
  expect(before.offset).toBeGreaterThan(300);
  const frame = await nav
    .getByRole('button', { name: toggleName })
    .evaluate(async (button: HTMLButtonElement) => {
      button.click();
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const board = button
        .closest('[data-slot="sidebar-container"]')!
        .querySelector<HTMLElement>('[data-board-scroll]')!;
      const selected = board.querySelector<HTMLElement>(
        '[data-board-selected="true"]',
      )!;
      const col = selected.parentElement!;
      const boardRect = board.getBoundingClientRect();
      const rect = col.getBoundingClientRect();
      const offset = selected.scrollTop;
      const rows = [
        ...selected.querySelectorAll<HTMLElement>('[aria-posinset]'),
      ];
      const rowStep = rows[1]!.offsetTop - rows[0]!.offsetTop;
      const firstVisible = Math.floor(offset / rowStep) + 1;
      return {
        offset,
        height: selected.scrollHeight,
        leftGap: rect.left - boardRect.left,
        rightGap: boardRect.right - rect.right,
        colWidth: rect.width,
        firstVisibleRendered: rows.some(
          (node) => Number(node.getAttribute('aria-posinset')) === firstVisible,
        ),
        firstRow: Number(rows[0]!.getAttribute('aria-posinset')),
        visibleLists: [...board.children]
          .filter((column) => {
            const r = column.getBoundingClientRect();
            return r.right > boardRect.left && r.left < boardRect.right;
          })
          .every((column) => column.querySelector('[data-board-sites] a')),
      };
    });
  expect(frame.colWidth).toBe(180);
  expect(frame.leftGap).toBeGreaterThanOrEqual(-1);
  expect(frame.rightGap).toBeGreaterThanOrEqual(-1);
  expect(frame.height).toBeCloseTo(before.height - 9, 0); // Narrow list includes 0.5rem bottom padding.
  expect(frame.offset).toBeCloseTo(before.offset, 0);
  expect(frame.firstVisibleRendered).toBe(true);
  expect(frame.firstRow).toBeGreaterThan(1);
  expect(frame.visibleLists).toBe(true);
});

test('board windows both axes, preserves keyboard focus and clones only mounted rows', async ({
  page,
}) => {
  await startDenseBoard(page);
  const nav = sidebar(page);
  const button = nav.getByRole('button', { name: toggleName });
  await button.click();
  await expect(nav).toHaveCSS('width', '720px');
  const board = nav.getByRole('region', { name: '常用网站看板' });
  await expect(board.getByRole('heading')).toHaveCount(10);
  const selected = board.getByRole('region', {
    name: '密集分类 1',
    exact: true,
  });
  const scroll = selected.locator('[data-board-sites]');
  const first = selected.getByRole('link', { name: '站点 1-1', exact: true });
  await expect(first).toHaveAttribute('href', 'https://example.com/1/1');
  await expect(first.locator('..')).toHaveAttribute('aria-setsize', '25');
  await expect(board.locator('[data-board-sites="dense-9"]')).toHaveCount(0);
  const initial = await board.evaluate((node) => ({
    width: node.scrollWidth,
    height: node.querySelector<HTMLElement>('[data-board-selected="true"]')!
      .scrollHeight,
  }));
  const last = selected.getByRole('link', { name: '站点 1-25', exact: true });
  await expect(last).toHaveCount(0);
  await first.focus();
  await scroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(last).toHaveCount(1);
  await expect(first).toBeFocused();
  expect(await scroll.evaluate((node) => node.scrollHeight)).toBe(
    initial.height,
  );
  await page.keyboard.press('Tab');
  await expect(
    selected.getByRole('link', { name: '站点 1-2', exact: true }),
  ).toBeFocused();
  await expect(last).toHaveCount(0);

  const second = board.getByRole('link', { name: '站点 2-1', exact: true });
  await second.focus();
  const far = board.getByRole('region', { name: '密集分类 10', exact: true });
  await board.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  await expect(
    far.getByRole('link', { name: '站点 10-1', exact: true }),
  ).toBeVisible();
  await expect(second).toBeFocused();
  await board.focus();
  await expect(selected.locator('[data-board-sites]')).toHaveCount(1);
  await expect(board.locator('[data-board-sites="dense-1"]')).toHaveCount(0);
  expect(await board.evaluate((node) => node.scrollWidth)).toBe(initial.width);

  const farScroll = far.locator('[data-board-sites]');
  const farOffset = await farScroll.evaluate((node) => {
    node.scrollTop = 333;
    return node.scrollTop;
  });
  await board.evaluate((node) => {
    node.scrollLeft = 0;
  });
  await expect(farScroll).toHaveCount(0);
  await board.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  await expect(farScroll).toHaveJSProperty('scrollTop', farOffset);

  const collapse = await button.evaluate(async (element: HTMLButtonElement) => {
    const nav = element.closest('[data-slot="sidebar-container"]')!;
    const live = nav.querySelector('[data-board-layer]')!;
    const count = (node: Element) =>
      node.querySelectorAll('[data-sidebar="menu-item"]').length;
    const rows = count(live);
    const nodes = live.querySelectorAll('*').length;
    const row = live.querySelector('[data-sidebar="menu-item"]')!;
    const fullBoardNodeEstimate =
      nodes + (250 - rows) * (1 + row.querySelectorAll('*').length);
    const exit = new Promise<{ rows: number; nodes: number; inert: boolean }>(
      (resolve) => {
        const observer = new MutationObserver(() => {
          const clone = nav.querySelector('[data-board-exit]');
          if (!clone) return;
          observer.disconnect();
          resolve({
            rows: count(clone),
            nodes: clone.querySelectorAll('*').length,
            inert: Boolean(clone.closest('[inert][aria-hidden="true"]')),
          });
        });
        observer.observe(nav, { childList: true, subtree: true });
      },
    );
    element.click();
    return { rows, nodes, fullBoardNodeEstimate, exit: await exit };
  });
  expect(collapse.rows).toBeLessThan(120);
  expect(collapse.exit.rows).toBe(collapse.rows);
  expect(collapse.exit.nodes).toBe(collapse.nodes);
  expect(collapse.exit.nodes).toBeLessThan(collapse.fullBoardNodeEstimate / 2);
  expect(collapse.exit.inert).toBe(true);
  await expect(nav.locator('[data-board-exit]')).toHaveCount(0);
  await expect(board).toHaveCount(0);
});
