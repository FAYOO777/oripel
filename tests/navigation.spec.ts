import { test as base, expect, type Page } from './app-test';
import {
  FAVORITE_CATEGORIES,
  FAVORITES,
  BOOKMARK_FOLDERS,
  categorySites,
  visibleCategories,
  mergeCategoryOrder,
} from '../packages/core/src/navigation';
import {
  PREFERENCES_KEY,
  parsePreferences,
} from '../packages/core/src/preferences';
import {
  compactNavigation,
  prototypeNavigation,
  useNavigationFixture,
} from './navigation-fixture';
import {
  openWallpaperSettings,
  selectBackgroundMode,
  returnHome,
  waitForSettings,
} from './settings-helpers';

// Full Chromium handles native background tabs; Firefox uses its own engine.
const test = base.extend({
  browser: [
    async ({ playwright, browserName }, use) => {
      const browser = await playwright[browserName].launch(
        browserName === 'chromium' ? { channel: 'chromium' } : {},
      );
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: 'worker' },
  ],
});

test.beforeEach(async ({ page }) =>
  useNavigationFixture(page, compactNavigation),
);

const tabs = (page: Page) =>
  page.getByRole('tablist', { name: '常用网站分类' });
const grip = (page: Page) =>
  page.getByRole('separator', { name: '调整网站与书签区域高度' });
const bookmarks = (page: Page) =>
  page.getByRole('region', { name: '书签文件夹' });
const selected = (page: Page) => page.getByRole('tab', { selected: true });
const pill = (page: Page) => page.locator('[data-category-indicator]');
const panes = (page: Page) => page.locator('[data-category-pane]');
async function beginCategoryChange(page: Page, name: string) {
  await page.getByRole('tab', { name, exact: true }).evaluate(async (node) => {
    (node as HTMLButtonElement).click();
    await new Promise(requestAnimationFrame);
    for (const el of document.querySelectorAll(
      '[data-category-indicator], [data-category-pane]',
    )) {
      for (const animation of el.getAnimations()) {
        animation.pause();
        animation.currentTime = 0;
      }
    }
  });
}
async function sampleCategoryMotion(page: Page, time: number) {
  return page.evaluate((time) => {
    for (const el of document.querySelectorAll(
      '[data-category-indicator], [data-category-pane]',
    ))
      for (const animation of el.getAnimations()) animation.currentTime = time;
    return [
      ...document.querySelectorAll<HTMLElement>('[data-category-pane]'),
    ].map((node) => {
      const style = getComputedStyle(node);
      return {
        id: node.dataset.categoryPane,
        exiting: node.dataset.exiting === 'true',
        opacity: Number(style.opacity),
        scale:
          style.transform === 'none'
            ? 1
            : new DOMMatrixReadOnly(style.transform).a,
        blur: Number(style.filter.match(/blur\(([\d.e+-]+)px\)/)?.[1] ?? 0),
        x:
          style.transform === 'none'
            ? 0
            : new DOMMatrixReadOnly(style.transform).m41,
      };
    });
  }, time);
}
async function finishCategoryMotion(page: Page) {
  await expect
    .poll(async () => {
      return page.evaluate(() => {
        for (const el of document.querySelectorAll(
          '[data-category-indicator], [data-category-pane]',
        ))
          for (const animation of el.getAnimations()) animation.finish();
        return document.querySelector<HTMLElement>('[data-category-viewport]')
          ?.dataset.phase;
      });
    })
    .toBe('idle');
  await expect(panes(page)).toHaveCount(1);
}
async function beginCategoryEntry(page: Page) {
  await panes(page).evaluateAll((nodes) => {
    for (const node of nodes)
      for (const animation of node.getAnimations()) animation.finish();
  });
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'entering',
  );
  await panes(page).evaluateAll((nodes) => {
    for (const node of nodes)
      for (const animation of node.getAnimations()) {
        animation.pause();
        animation.currentTime = 0;
      }
  });
}
async function expectPillAligned(page: Page) {
  await expect(pill(page)).toHaveCount(1);
  await expect
    .poll(async () => {
      const p = (await pill(page).boundingBox())!;
      const t = (await selected(page).boundingBox())!;
      return Math.max(
        Math.abs(p.x - t.x),
        Math.abs(p.y - t.y),
        Math.abs(p.width - t.width),
        Math.abs(p.height - t.height),
      );
    })
    .toBeLessThan(0.75);
}

test('category motion starts without entrance animation and moves/resizes one shared capsule', async ({
  page,
}) => {
  await useNavigationFixture(page, {
    ...compactNavigation,
    categories: compactNavigation.categories.map((c) =>
      c.id === 'work' ? { ...c, name: '工作空间' } : c,
    ),
  });
  await page.goto('/');
  await expectPillAligned(page);
  expect(await pill(page).evaluate((node) => node.getAnimations().length)).toBe(
    0,
  );
  expect(
    await panes(page).evaluateAll(
      (nodes) => nodes.flatMap((n) => n.getAnimations()).length,
    ),
  ).toBe(0);
  const initial = (await pill(page).boundingBox())!;
  const scrollWidth = await tabs(page).evaluate((n) => n.scrollWidth);
  await beginCategoryChange(page, '设计');
  expect(await pill(page).evaluate((n) => n.getAnimations().length)).toBe(1);
  await sampleCategoryMotion(page, 140);
  const middle = (await pill(page).boundingBox())!;
  const target = (await selected(page).boundingBox())!;
  expect(middle.x).toBeGreaterThan(initial.x);
  expect(middle.x).toBeLessThan(target.x);
  expect(middle.width).toBeLessThan(initial.width);
  expect(middle.width).toBeGreaterThan(target.width);
  await expect(selected(page)).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await finishCategoryMotion(page);
  await expectPillAligned(page);
  expect(await tabs(page).evaluate((n) => n.scrollWidth)).toBe(scrollWidth);
});

test('category motion slides entire lists in both directions without moving bookmarks or the divider', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto('/');
  const divider = await grip(page).boundingBox();
  const tree = bookmarks(page);
  await tree.evaluate((n) => {
    n.scrollTop = 150;
  });
  const bookmarkScroll = await tree.evaluate((n) => n.scrollTop);
  await page
    .getByRole('tabpanel', { name: '工作', exact: true })
    .evaluate((n) => {
      n.scrollTop = 100;
    });
  for (const [name, direction] of [
    ['设计', 1],
    ['工作', -1],
  ] as const) {
    await beginCategoryChange(page, name);
    const exiting = await sampleCategoryMotion(page, 80);
    expect(exiting).toHaveLength(1);
    expect(exiting[0]!.exiting).toBe(true);
    expect(exiting[0]!.x * direction).toBeLessThan(0);
    await expect(
      page.locator('[data-category-pane][data-exiting=true]'),
    ).toHaveAttribute('inert', '');
    await beginCategoryEntry(page);
    const entering = await sampleCategoryMotion(page, 100);
    expect(entering).toHaveLength(1);
    expect(entering[0]!.exiting).toBe(false);
    expect(entering[0]!.x * direction).toBeGreaterThan(0);
    await expect(page.locator('[data-category-viewport]')).toHaveCSS(
      'overflow',
      'hidden',
    );
    expect(await grip(page).boundingBox()).toEqual(divider);
    expect(await tree.evaluate((n) => n.scrollTop)).toBe(bookmarkScroll);
    await finishCategoryMotion(page);
    expect(
      await page
        .getByRole('tabpanel', { name, exact: true })
        .evaluate((n) => n.scrollTop),
    ).toBe(0);
    await expectPillAligned(page);
  }
});

test('category motion exits before entry, keeps text unscaled and restores sharp content', async ({
  page,
}) => {
  await page.goto('/');
  await beginCategoryChange(page, '设计');
  expect((await sampleCategoryMotion(page, 0))[0]!).toMatchObject({
    id: 'work',
    x: 0,
    scale: 1,
    blur: 0,
    opacity: 1,
    exiting: true,
  });
  const leaving = (await sampleCategoryMotion(page, 80))[0]!;
  expect(leaving.x).toBeLessThan(0);
  expect(leaving.blur).toBeGreaterThan(0);
  expect(leaving.opacity).toBeLessThan(1);
  expect(leaving.scale).toBe(1);
  await beginCategoryEntry(page);
  expect((await sampleCategoryMotion(page, 0))[0]!).toMatchObject({
    id: 'design',
    x: 10,
    scale: 1,
    blur: 2,
    opacity: 0,
    exiting: false,
  });
  const entering = (await sampleCategoryMotion(page, 100))[0]!;
  expect(entering.x).toBeGreaterThan(0);
  expect(entering.x).toBeLessThan(10);
  expect(entering.blur).toBeGreaterThan(0);
  expect(entering.blur).toBeLessThan(2);
  expect(entering.opacity).toBeGreaterThan(0);
  expect(entering.scale).toBe(1);
  await finishCategoryMotion(page);
  await expect(panes(page)).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await expect(panes(page)).toHaveCSS('filter', 'blur(0px)');
});

test('category motion queues the latest selection and reverses without overlapping text layers', async ({
  page,
}) => {
  await page.goto('/');
  for (const name of ['设计', '日常', '工作', '日常', '设计']) {
    const previous = (await sampleCategoryMotion(page, 85))[0]!;
    const before = (await pill(page).boundingBox())!;
    await beginCategoryChange(page, name);
    const start = (await pill(page).boundingBox())!;
    expect(Math.abs(start.x - before.x)).toBeLessThan(1);
    const layers = await sampleCategoryMotion(page, 0);
    expect(layers).toHaveLength(1);
    expect(layers[0]!.id).toBe(previous.id);
    expect(layers[0]!.x).toBeCloseTo(previous.x, 3);
    expect(layers[0]!.opacity).toBeCloseTo(previous.opacity, 3);
    expect(layers[0]!.blur).toBeCloseTo(previous.blur, 3);
    await sampleCategoryMotion(page, 85);
  }
  await beginCategoryEntry(page);
  expect((await sampleCategoryMotion(page, 80))[0]!.id).toBe('design');
  // Interrupt an incoming panel too; only the final requested category may enter.
  await beginCategoryChange(page, '日常');
  await beginCategoryChange(page, '工作');
  await finishCategoryMotion(page);
  await expect(selected(page)).toHaveText('工作');
  await expect(panes(page)).toHaveAttribute('data-category-pane', 'work');
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Figma', exact: true }),
  ).toHaveCount(0);
  await expectPillAligned(page);
});

test('category motion follows reordered directions and stays aligned through drag and keyboard changes', async ({
  page,
}) => {
  await page.goto('/');
  await beginCategoryChange(page, '设计');
  await finishCategoryMotion(page);
  await dragTab(page, '日常', '工作');
  await expect(selected(page)).toHaveText('设计');
  await expect(panes(page)).toHaveCount(1);
  await expectPillAligned(page);
  await beginCategoryChange(page, '日常');
  await beginCategoryEntry(page);
  expect((await sampleCategoryMotion(page, 100))[0]!.x).toBeLessThan(0);
  await finishCategoryMotion(page);
  await selected(page).press('ArrowRight');
  await expect(selected(page)).toHaveText('工作');
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-direction',
    '1',
  );
  await expect(panes(page)).toHaveCount(1);
  await expectPillAligned(page);
});

test('category motion and horizontal wheel scrolling run independently with correct capsule coordinates', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.goto('/');
  await beginCategoryChange(page, '分类 10');
  await sampleCategoryMotion(page, 100);
  await expect
    .poll(() =>
      tabs(page).evaluate((n) => n.scrollWidth - n.clientWidth - n.scrollLeft),
    )
    .toBeLessThan(1);
  const before = await tabs(page).evaluate((n) => n.scrollLeft);
  await tabs(page).hover();
  await page.mouse.wheel(0, -117);
  await expect
    .poll(() => tabs(page).evaluate((n) => n.scrollLeft))
    .toBeLessThan(before - 80);
  await finishCategoryMotion(page);
  await expectPillAligned(page);
  await expect(tabs(page)).toHaveCSS('scrollbar-width', 'none');
});

test('category motion respects reduced motion initially and when enabled during a transition', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await beginCategoryChange(page, '设计');
  await expect(panes(page)).toHaveCount(1);
  await expectPillAligned(page);
  expect(await pill(page).evaluate((n) => n.getAnimations().length)).toBe(0);
  expect(
    await panes(page).evaluateAll(
      (nodes) => nodes.flatMap((n) => n.getAnimations()).length,
    ),
  ).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await beginCategoryChange(page, '日常');
  await sampleCategoryMotion(page, 120);
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'exiting',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-category-viewport]')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  await expect(panes(page)).toHaveCSS('filter', 'blur(0px)');
  await expect(panes(page)).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await expect(panes(page)).toHaveCount(1);
  await expectPillAligned(page);
  expect(await pill(page).evaluate((n) => n.getAnimations().length)).toBe(0);
});
async function saved(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}'),
    PREFERENCES_KEY,
  );
}
async function seed(page: Page, navigation: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, navigation }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ navigation }));
    },
    { key: PREFERENCES_KEY, navigation },
  );
}
async function dragTab(page: Page, fromName: string, toName: string) {
  const from = (await page
    .getByRole('tab', { name: fromName, exact: true })
    .boundingBox())!;
  const to = (await page
    .getByRole('tab', { name: toName, exact: true })
    .boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

test('navigation parsing preserves configuration and website order without an all view', () => {
  const original = JSON.stringify({
    FAVORITE_CATEGORIES,
    FAVORITES,
    BOOKMARK_FOLDERS,
  });
  const preferences = parsePreferences(
    JSON.stringify({
      engine: 'bing',
      background: 'slate',
      navigation: {
        categoryOrder: ['all', 'empty', 'daily', 'daily', 42, 'work'],
        siteOrder: {
          work: ['vercel', 'github', 'notion'],
          empty: ['future-site'],
        },
        favoritesPercent: 35,
        openFolderIds: ['reading', 'missing', 'reading'],
      },
    }),
  );
  expect(preferences.engine).toBe('bing');
  expect(preferences.navigation.categoryOrder).toEqual([
    'empty',
    'daily',
    'work',
  ]);
  expect(preferences.navigation.siteOrder.empty).toEqual(['future-site']);
  expect(preferences.navigation.openFolderIds).toEqual(['reading', 'missing']);
  expect(
    visibleCategories(
      preferences.navigation.categoryOrder,
      compactNavigation.categories,
      compactNavigation.sites,
    ).map(({ id }) => id),
  ).toEqual(['daily', 'work', 'design']);
  expect(
    categorySites(
      'work',
      preferences.navigation.siteOrder.work,
      compactNavigation.sites,
    ).map((site) => site.name),
  ).toEqual(['Vercel', 'GitHub', 'Notion']);
  expect(
    categorySites('work', [FAVORITES[1]!.url], compactNavigation.sites).map(
      (site) => site.name,
    ),
  ).toEqual(['Notion', 'GitHub', 'Vercel']);
  expect(
    mergeCategoryOrder(
      ['empty', 'work', 'design', 'daily'],
      ['daily', 'work', 'design'],
      prototypeNavigation.categories,
    ),
  ).toEqual([
    'daily',
    'work',
    'design',
    ...prototypeNavigation.categories.slice(3).map(({ id }) => id),
    'empty',
  ]);
  expect(
    parsePreferences(
      JSON.stringify({
        navigation: { favoritesPercent: -10, openFolderIds: [] },
      }),
    ).navigation,
  ).toMatchObject({ favoritesPercent: null, openFolderIds: [] });
  expect(parsePreferences(null).navigation.favoritesPercent).toBeNull();
  expect(
    JSON.stringify({ FAVORITE_CATEGORIES, FAVORITES, BOOKMARK_FOLDERS }),
  ).toBe(original);
});

test('expanded prototype content exercises real category and website overflow', async ({
  page,
}) => {
  await useNavigationFixture(page, prototypeNavigation);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  const list = tabs(page);
  await expect(list).toHaveAttribute('data-after', 'true');
  const sites = page.getByRole('tabpanel', { name: '工作', exact: true });
  await expect(sites).toHaveAttribute('data-after', 'true');
  await sites.hover();
  await page.mouse.wheel(0, 300);
  await expect(sites).toHaveAttribute('data-before', 'true');
  await list.hover();
  await page.mouse.wheel(0, 300);
  await expect(list).toHaveAttribute('data-before', 'true');
  await page.getByRole('tab', { name: 'Linux', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'ArchWiki', exact: true }),
  ).toHaveAttribute('href', 'https://wiki.archlinux.org/');
});

test('only nonempty categories appear; a reload and new page select the first visible category, not the last viewed', async ({
  page,
  context,
}) => {
  await useNavigationFixture(page);
  await seed(page, {
    categoryOrder: ['empty', 'daily', 'work', 'design'],
    siteOrder: { work: ['vercel', 'github', 'notion'] },
  });
  await page.goto('/');
  await expect(
    page.getByRole('tab', { name: '全部', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('tab', { name: '空分类', exact: true }),
  ).toHaveCount(0);
  await expect(selected(page)).toHaveText('日常');
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page.getByRole('tabpanel', { name: '工作', exact: true }),
  ).toBeVisible();
  expect(
    (
      await page
        .getByRole('tabpanel', { name: '工作', exact: true })
        .getByRole('link')
        .locator('> span:last-child')
        .allTextContents()
    ).slice(0, 3),
  ).toEqual(['Vercel', 'GitHub', 'Notion']);
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  expect((await saved(page)).navigation.categoryOrder).toContain('empty');
  await page.reload();
  await expect(selected(page)).toHaveText('日常');
  const next = await context.newPage();
  await useNavigationFixture(next);
  await next.goto('/');
  await expect(selected(next)).toHaveText('日常');
  await next.close();
});

test('all-empty categories show an honest empty state and the existing settings entry', async ({
  page,
}) => {
  await useNavigationFixture(page, { sites: [] });
  await page.goto('/');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByText('暂无常用网站')).toBeVisible();
  await expect(
    bookmarks(page).getByRole('button', { name: '工作空间', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '前往设置', exact: true }).click();
  await waitForSettings(page, true);
  await expect(page.getByRole('region', { name: '设置中心' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '网站与分类', exact: true }),
  ).toBeVisible();
});

test('drag reorders and saves categories without changing the viewed category or site order', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await dragTab(page, '日常', '工作');
  expect(await tabs(page).getByRole('tab').allTextContents()).toEqual([
    '日常',
    '工作',
    '设计',
  ]);
  await expect(selected(page)).toHaveText('设计');
  expect((await saved(page)).navigation.categoryOrder).toEqual([
    'daily',
    'work',
    'design',
  ]);
  await page.reload();
  await expect(selected(page)).toHaveText('日常');
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page.getByRole('tabpanel', { name: '工作', exact: true }),
  ).toBeVisible();
  expect(
    await page
      .getByRole('tabpanel', { name: '工作', exact: true })
      .getByRole('link')
      .locator('> span:last-child')
      .allTextContents(),
  ).toEqual(['GitHub', 'Notion', 'Vercel']);
  const next = await context.newPage();
  await useNavigationFixture(next, compactNavigation);
  await next.goto('/');
  await expect(selected(next)).toHaveText('日常');
  await next.close();
});

test('small click movement switches tabs without saving a reorder', async ({
  page,
}) => {
  await page.goto('/');
  const box = (await page
    .getByRole('tab', { name: '设计', exact: true })
    .boundingBox())!;
  await page.mouse.move(box.x + 15, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 18, box.y + 15);
  await page.mouse.up();
  await expect(selected(page)).toHaveText('设计');
  expect(await tabs(page).getByRole('tab').allTextContents()).toEqual([
    '工作',
    '设计',
    '日常',
  ]);
  expect((await saved(page)).navigation?.categoryOrder ?? []).toEqual([]);
});

test('category wheel cannot move tabs vertically when there is no horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1115, height: 1136 });
  await page.goto('/');
  const list = tabs(page);
  const initial = await list.getByRole('tab').first().boundingBox();
  expect(
    await list.evaluate((node) => node.scrollHeight - node.clientHeight),
  ).toBe(0);
  await list.hover();
  for (const delta of [120, -120]) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(200);
    expect(await list.evaluate((node) => node.scrollTop)).toBe(0);
    expect(await list.evaluate((node) => node.scrollLeft)).toBe(0);
    expect(await list.getByRole('tab').first().boundingBox()).toEqual(initial);
  }
  expect(
    await list.evaluate((node) => {
      const event = new WheelEvent('wheel', {
        deltaY: 120,
        bubbles: true,
        cancelable: true,
      });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    }),
  ).toBe(false);
  await expect(list).toHaveAttribute('data-before', 'false');
  await expect(list).toHaveAttribute('data-after', 'false');
});

test('dragged categories stay inside both ends without creating extra scroll range', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1115, height: 1136 });
  await page.goto('/');
  const list = tabs(page);
  const region = (await list.boundingBox())!;
  const originalWidth = await list.evaluate((node) => node.scrollWidth);
  const tab = page.getByRole('tab', { name: '设计', exact: true });
  const from = (await tab.boundingBox())!;
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, y, { steps: 5 });
  await expect(list).toHaveAttribute('data-reordering', 'true');
  for (const x of [900, 1, 900]) {
    await page.mouse.move(x, y, { steps: 12 });
    // Let edge auto-scroll run: it must not invent overflow on a short strip.
    await page.waitForTimeout(200);
    const dragged = (await tab.boundingBox())!;
    expect(dragged.x).toBeGreaterThanOrEqual(region.x - 1);
    expect(dragged.x + dragged.width).toBeLessThanOrEqual(
      region.x + region.width + 1,
    );
    expect(await list.evaluate((node) => node.scrollLeft)).toBe(0);
    expect(await list.evaluate((node) => node.scrollWidth)).toBe(originalWidth);
  }
  await page.mouse.up();
  expect(await list.getByRole('tab').allTextContents()).toEqual([
    '工作',
    '日常',
    '设计',
  ]);
  await expect(selected(page)).toHaveText('工作');
  await page.reload();
  expect(await tabs(page).getByRole('tab').allTextContents()).toEqual([
    '工作',
    '日常',
    '设计',
  ]);
});

async function prepareWheelAnimation(page: Page) {
  await useNavigationFixture(page);
  await page.goto('/');
  await expect(tabs(page)).toHaveAttribute('data-after', 'true');
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
}

async function wheelInput(
  page: Page,
  input: Pick<WheelEventInit, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey'>,
) {
  return tabs(page).evaluate((node, input) => {
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ...input,
    });
    node.dispatchEvent(event);
    return { prevented: event.defaultPrevented, left: node.scrollLeft };
  }, input);
}

test('wheel motion decelerates, accumulates continuous input and reverses without snapping', async ({
  page,
}) => {
  await prepareWheelAnimation(page);
  const left = () => tabs(page).evaluate((node) => node.scrollLeft);
  expect(await wheelInput(page, { deltaY: 117 })).toEqual({
    prevented: true,
    left: 0,
  });
  const samples: number[] = [];
  for (let i = 0; i < 3; i++) {
    await page.clock.runFor(16);
    samples.push(await left());
  }
  expect(samples[0]!).toBeGreaterThan(0);
  expect(samples[2]!).toBeLessThan(117);
  expect(samples[1]! - samples[0]!).toBeGreaterThan(samples[2]! - samples[1]!);
  expect((await wheelInput(page, { deltaY: 117 })).left).toBe(samples[2]);
  await page.clock.runFor(32);
  const moving = await left();
  expect(moving).toBeGreaterThan(samples[2]!);
  expect(moving).toBeLessThan(234);
  await page.clock.runFor(500);
  expect(await left()).toBe(234);
  await wheelInput(page, { deltaY: 117 });
  await page.clock.runFor(32);
  const beforeReverse = await left();
  expect((await wheelInput(page, { deltaY: -234 })).left).toBe(beforeReverse);
  await page.clock.runFor(32);
  expect(await left()).toBeLessThan(beforeReverse);
  await page.clock.runFor(500);
  expect(await left()).toBe(117);
  for (const deltaY of [10000, -10000]) {
    await wheelInput(page, { deltaY });
    await page.clock.runFor(800);
    const edge =
      deltaY > 0
        ? await tabs(page).evaluate((n) => n.scrollWidth - n.clientWidth)
        : 0;
    expect(await left()).toBe(edge);
    expect(await tabs(page).evaluate((n) => n.scrollTop)).toBe(0);
  }
});

test('native horizontal gestures and browser zoom cancel the wheel tail without being intercepted', async ({
  page,
}) => {
  await prepareWheelAnimation(page);
  for (const input of [
    { deltaX: 45, deltaY: 2 },
    { deltaY: 120, ctrlKey: true },
  ]) {
    await wheelInput(page, { deltaY: 117 });
    await page.clock.runFor(32);
    const before = await tabs(page).evaluate((n) => n.scrollLeft);
    expect(await wheelInput(page, input)).toEqual({
      prevented: false,
      left: before,
    });
    await page.clock.runFor(500);
    expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBe(before);
  }
});

test('vertical wheel input takes over an unfinished smooth category reveal', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.goto('/');
  const list = tabs(page);
  await list.evaluate((node) => {
    node.scrollLeft = 140;
    node.scrollTo({ left: node.scrollWidth, behavior: 'smooth' });
    node.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -80, cancelable: true, bubbles: true }),
    );
  });
  await expect.poll(() => list.evaluate((node) => node.scrollLeft)).toBe(60);
});

test('reduced motion uses immediate wheel movement and normalizes line and page deltas', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareWheelAnimation(page);
  expect((await wheelInput(page, { deltaY: 2, deltaMode: 1 })).left).toBe(32);
  const width = await tabs(page).evaluate((n) => n.clientWidth);
  expect((await wheelInput(page, { deltaY: 1, deltaMode: 2 })).left).toBe(
    32 + width,
  );
  await page.clock.runFor(500);
  expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBe(32 + width);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await wheelInput(page, { deltaY: -100 });
  await page.clock.runFor(32);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => tabs(page).evaluate((n) => n.scrollLeft))
    .toBe(32 + width - 100);
  await page.clock.runFor(500);
  expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBe(32 + width - 100);
});

test('dragging and keyboard selection take over a pending wheel animation', async ({
  page,
}) => {
  await prepareWheelAnimation(page);
  await wheelInput(page, { deltaY: 117 });
  await page.clock.runFor(16);
  const before = await tabs(page).evaluate((n) => n.scrollLeft);
  const tab = (await page
    .getByRole('tab', { name: '设计', exact: true })
    .boundingBox())!;
  const y = tab.y + tab.height / 2;
  await page.mouse.move(tab.x + tab.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(tab.x + tab.width / 2 + 10, y, { steps: 5 });
  await expect(tabs(page)).toHaveAttribute('data-reordering', 'true');
  await expect(tabs(page)).toBeFocused();
  expect(await wheelInput(page, { deltaX: 120 })).toEqual({
    prevented: true,
    left: before,
  });
  await page.clock.runFor(300);
  expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBe(before);
  const region = (await tabs(page).boundingBox())!;
  await page.mouse.move(region.x + region.width - 2, y, { steps: 10 });
  await page.clock.runFor(400);
  expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBeGreaterThan(
    before + 100,
  );
  await page.mouse.up();
  await wheelInput(page, { deltaY: -117 });
  await page.clock.runFor(16);
  await selected(page).press('End');
  // Radix defers roving focus until after the key event.
  await page.clock.runFor(16);
  await expect(selected(page)).toHaveText('分类 10');
  const end = await tabs(page).evaluate((n) => n.scrollLeft);
  await page.clock.runFor(500);
  expect(await tabs(page).evaluate((n) => n.scrollLeft)).toBe(end);
  const active = (await selected(page).boundingBox())!;
  expect(active.x).toBeGreaterThanOrEqual(region.x);
  expect(active.x + active.width).toBeLessThanOrEqual(
    region.x + region.width + 1,
  );
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`category fades weaken continuously at both edges (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await useNavigationFixture(page);
    await page.goto('/');
    const list = tabs(page);
    await expect(list).toHaveAttribute('data-after', 'true');
    for (const edge of ['before', 'after'] as const) {
      let previous = -1;
      for (const distance of [24, 10, 6, 2, 1, 0]) {
        await list.evaluate(
          (node, { edge, distance }) => {
            node.scrollLeft =
              edge === 'before'
                ? distance
                : node.scrollWidth - node.clientWidth - distance;
          },
          { edge, distance },
        );
        const opacity = () =>
          list.evaluate(
            (node, edge) =>
              Number(
                getComputedStyle(node).getPropertyValue(
                  `--nav-fade-${edge}-opacity`,
                ),
              ),
            edge,
          );
        await expect
          .poll(opacity)
          .toBeCloseTo(1 - Math.min(12, distance) / 12, 3);
        const current = await opacity();
        expect(current).toBeGreaterThanOrEqual(previous);
        previous = current;
        await expect(list).not.toHaveCSS('mask-image', 'none');
        if (distance === 6) {
          // Check the rendered gradient uses partial opacity, not just an unused variable.
          expect(
            await list.evaluate((node) => getComputedStyle(node).maskImage),
          ).toContain('0.5');
        }
        const opposite = edge === 'before' ? 'after' : 'before';
        expect(
          await list.evaluate(
            (node, opposite) =>
              Number(
                getComputedStyle(node).getPropertyValue(
                  `--nav-fade-${opposite}-opacity`,
                ),
              ),
            opposite,
          ),
        ).toBe(0);
      }
      expect(previous).toBe(1);
    }
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`clicking a partially shown category reveals it on either edge (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await useNavigationFixture(page);
    await page.goto('/');
    const list = tabs(page);
    // The second left-edge click also covers an already selected tab.
    for (const edge of ['right', 'left', 'left'] as const) {
      const target = list.locator(
        edge === 'right'
          ? '[data-category=extra-3]'
          : '[data-category=extra-2]',
      );
      const sample = await target.evaluateHandle((node: HTMLElement, edge) => {
        const strip = node.closest<HTMLElement>('[role=tablist]')!;
        strip.scrollLeft =
          edge === 'right'
            ? node.offsetLeft - strip.clientWidth + 14
            : node.offsetLeft + node.offsetWidth - 14;
        const start = strip.scrollLeft;
        const end =
          edge === 'right'
            ? node.offsetLeft + node.offsetWidth - strip.clientWidth + 12
            : node.offsetLeft - 12;
        const bounds = node.getBoundingClientRect();
        const clip = strip.getBoundingClientRect();
        const x =
          (Math.max(bounds.left, clip.left) +
            Math.min(bounds.right, clip.right)) /
          2;
        const y = bounds.top + bounds.height / 2;
        const frames: number[] = [];
        let frame = 0;
        const record = () => {
          frames.push(strip.scrollLeft);
          frame = requestAnimationFrame(record);
        };
        frame = requestAnimationFrame(record);
        return {
          x,
          y,
          start,
          end,
          stop: () => {
            cancelAnimationFrame(frame);
            return frames;
          },
        };
      }, edge);
      const { x, y, start, end } = await sample.evaluate(
        ({ x, y, start, end }) => ({ x, y, start, end }),
      );
      expect(Math.abs(end - start)).toBeGreaterThan(20);
      await page.mouse.click(x, y);
      await expect(target).toHaveAttribute('aria-selected', 'true');
      await expect
        .poll(async () =>
          Math.abs((await list.evaluate((node) => node.scrollLeft)) - end),
        )
        .toBeLessThan(1);
      const frames = await sample.evaluate((record) => record.stop());
      const intermediate = frames.filter(
        (left) =>
          left > Math.min(start, end) + 1 && left < Math.max(start, end) - 1,
      );
      if (reducedMotion === 'reduce') expect(intermediate).toEqual([]);
      else expect(new Set(intermediate).size).toBeGreaterThan(1);
      await sample.dispose();
    }
  });
}

test('horizontal tabs use wheel scrolling, hide scrollbars, update both fades and reveal keyboard selection', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.goto('/');
  const list = tabs(page);
  await expect(list).toHaveAttribute('data-before', 'false');
  await expect(list).toHaveAttribute('data-after', 'true');
  await expect(list).toHaveCSS('scrollbar-width', 'none');
  await list.hover();
  await page.mouse.wheel(0, 120);
  await expect
    .poll(() => list.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await expect(list).toHaveAttribute('data-before', 'true');
  await expect(list).toHaveAttribute('data-after', 'true');
  await list.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  await expect(list).toHaveAttribute('data-after', 'false');
  await list.hover();
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(200);
  expect(await list.evaluate((node) => node.scrollTop)).toBe(0);
  await page.getByRole('tab', { name: '分类 10', exact: true }).focus();
  await expect(selected(page)).toHaveText('分类 10');
  const region = (await list.boundingBox())!;
  const active = (await selected(page).boundingBox())!;
  expect(active.x).toBeGreaterThanOrEqual(region.x);
  expect(active.x + active.width).toBeLessThanOrEqual(
    region.x + region.width + 1,
  );
  await selected(page).press('Home');
  await expect(selected(page)).toHaveText('工作');
  await expect.poll(() => list.evaluate((node) => node.scrollLeft)).toBe(0);
  await list.hover();
  await page.mouse.wheel(80, 0);
  await expect
    .poll(() => list.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await expect(list.getByRole('button')).toHaveCount(0);
  expect(
    await list.evaluate(
      (node) => (node as HTMLElement).offsetHeight - node.clientHeight,
    ),
  ).toBe(0);
});

test('dragging to a horizontal edge scrolls and reorders without wheel interference', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.goto('/');
  const list = tabs(page);
  const first = (await page
    .getByRole('tab', { name: '工作', exact: true })
    .boundingBox())!;
  const region = (await list.boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    region.x + region.width - 2,
    first.y + first.height / 2,
    { steps: 12 },
  );
  await expect(list).toHaveAttribute('data-reordering', 'true');
  await expect
    .poll(() => list.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(180);
  const dragged = (await page
    .getByRole('tab', { name: '工作', exact: true })
    .boundingBox())!;
  expect(dragged.x).toBeGreaterThanOrEqual(region.x - 1);
  expect(dragged.x + dragged.width).toBeLessThanOrEqual(
    region.x + region.width + 1,
  );
  await page.mouse.up();
  await expect(selected(page)).toHaveText('工作');
  const order = (await saved(page)).navigation.categoryOrder as string[];
  expect(order.indexOf('work')).toBeGreaterThan(3);
  expect(order).not.toContain('all');
  await page.reload();
  await expect(selected(page)).toHaveText('设计');
});

test('default 60/40 keeps category bar inside favorites panel; user resizing survives refresh and category/folder changes', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const panels = page.locator('[data-slot=resizable-panel]');
  const heights = await panels.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().height),
  );
  expect(heights[0]! / (heights[0]! + heights[1]!)).toBeCloseTo(0.6, 2);
  const group = (await page
    .locator('[data-slot=resizable-panel-group]')
    .boundingBox())!;
  const favorites = (await panels.first().boundingBox())!;
  const bar = (await tabs(page).boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(group.y);
  expect(bar.y).toBeGreaterThanOrEqual(favorites.y);
  expect(bar.y + bar.height).toBeLessThanOrEqual(
    favorites.y + favorites.height,
  );
  expect((await saved(page)).navigation?.favoritesPercent ?? null).toBeNull();
  await grip(page).focus();
  await grip(page).press('ArrowUp');
  await expect
    .poll(async () => (await saved(page)).navigation?.favoritesPercent)
    .toBeLessThan(60);
  const percent = (await saved(page)).navigation.favoritesPercent;
  const separator = (await grip(page).boundingBox())!;
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  expect(await grip(page).boundingBox()).toEqual(separator);
  await page.reload();
  expect((await saved(page)).navigation.favoritesPercent).toBe(percent);
  await expect
    .poll(async () => (await grip(page).boundingBox())!.y)
    .toBeCloseTo(separator.y, 1);
  const next = await context.newPage();
  await next.goto('/');
  await expect
    .poll(async () => (await grip(next).boundingBox())!.y)
    .toBeCloseTo(separator.y, 1);
  await next.close();
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.setViewportSize({ width: 1440, height: 960 });
  expect((await saved(page)).navigation.favoritesPercent).toBe(percent);
});

test('vertical content has native scrolling and accurate masks; switching categories resets only the website list', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto('/');
  const sites = page.getByRole('tabpanel', { name: '工作', exact: true });
  const tree = bookmarks(page);
  const separator = await grip(page).boundingBox();
  for (const region of [sites, tree]) {
    await expect(region).toHaveCSS('scrollbar-width', 'none');
    await expect(region).toHaveAttribute('data-before', 'false');
    await expect(region).toHaveAttribute('data-after', 'true');
    expect(
      await region.evaluate(
        (node) => (node as HTMLElement).offsetWidth - node.clientWidth,
      ),
    ).toBe(0);
    await region.evaluate((node) => {
      node.scrollTop = 100;
    });
    await expect(region).toHaveAttribute('data-before', 'true');
    await expect(region).toHaveAttribute('data-after', 'true');
    await region.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await expect(region).toHaveAttribute('data-after', 'false');
    await expect(region).toHaveAttribute('data-before', 'true');
  }
  const treeScroll = await tree.evaluate((node) => node.scrollTop);
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  const design = page.getByRole('tabpanel', { name: '设计', exact: true });
  await expect(design).toHaveAttribute('data-before', 'false');
  await expect(design).toHaveAttribute('data-after', 'false');
  await expect(design).toHaveCSS('mask-image', 'none');
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect.poll(() => sites.evaluate((node) => node.scrollTop)).toBe(0);
  expect(await tree.evaluate((node) => node.scrollTop)).toBe(treeScroll);
  expect(await grip(page).boundingBox()).toEqual(separator);
  await sites.focus();
  await sites.press('End');
  await expect
    .poll(() => sites.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(0);
  expect(await tree.evaluate((node) => node.scrollTop)).toBe(treeScroll);
  await page.setViewportSize({ width: 1440, height: 3600 });
  await expect(sites).toHaveAttribute('data-after', 'false');
  await expect(tree).toHaveAttribute('data-after', 'false');
});

test('whole folder rows toggle persistently; stable IDs isolate equal folder names and ignore stale IDs', async ({
  page,
  context,
}) => {
  await useNavigationFixture(page, {
    folders: BOOKMARK_FOLDERS.map((folder) => ({
      ...folder,
      name: '同名文件夹',
    })),
  });
  await seed(page, { openFolderIds: ['missing'] });
  await page.goto('/');
  const folder = page.locator('[data-folder=workspace]').getByRole('button');
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await folder.click({ position: { x: 160, y: 15 } });
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.locator('[data-folder=inspiration]').getByRole('button'),
  ).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  const next = await context.newPage();
  await useNavigationFixture(next, {
    folders: BOOKMARK_FOLDERS.map((folder) => ({
      ...folder,
      name: '同名文件夹',
    })),
  });
  await next.goto('/');
  await expect(
    next.locator('[data-folder=workspace]').getByRole('button'),
  ).toHaveAttribute('aria-expanded', 'true');
  await next.locator('[data-folder=workspace]').getByRole('button').click();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await next.close();
});

test('navigation updates preserve engine/background preferences and respect stable custom website order', async ({
  page,
}) => {
  await seed(page, { siteOrder: { work: ['vercel', 'github', 'notion'] } });
  await page.goto('/');
  await openWallpaperSettings(page);
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用云白背景' }).click();
  await returnHome(page);
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await dragTab(page, '日常', '工作');
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  await page.reload();
  expect(await saved(page)).toMatchObject({
    engine: 'bing',
    backgroundSettings: { color: '#eef0f2', followTheme: false },
    navigation: {
      siteOrder: { work: ['vercel', 'github', 'notion'] },
      openFolderIds: ['workspace', 'inspiration'],
    },
  });
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page
      .getByRole('tabpanel', { name: '工作', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['Vercel', 'GitHub', 'Notion']);
});

for (const target of ['website', 'bookmark'] as const) {
  for (const action of ['click', 'enter', 'modifier', 'middle'] as const) {
    test(`${target} native ${action} keeps original URL and correct tab behavior`, async ({
      page,
      context,
    }) => {
      const url =
        target === 'website' ? 'https://github.com/' : 'https://react.dev/';
      await context.route(`${url}**`, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<title>Destination</title>',
        }),
      );
      await page.goto('/');
      const link = page.getByRole('link', {
        name: target === 'website' ? 'GitHub' : 'React',
        exact: true,
      });
      await expect(link).toHaveAttribute('href', url);
      expect(await link.evaluate((node) => node.tagName)).toBe('A');
      if (action === 'click') await link.click();
      else if (action === 'enter') {
        await link.focus();
        await link.press('Enter');
      } else {
        const opening = context.waitForEvent('page');
        await link.click(
          action === 'middle'
            ? { button: 'middle' }
            : { modifiers: ['ControlOrMeta'] },
        );
        const next = await opening;
        await expect.poll(() => next.url()).toBe(url);
        await expect(page).toHaveURL(
          new URL('/', test.info().project.use.baseURL).href,
        );
        if (target === 'bookmark')
          await expect(
            page.getByRole('button', { name: '工作空间', exact: true }),
          ).toHaveAttribute('aria-expanded', 'true');
        expect(context.pages()).toHaveLength(2);
        await next.close();
        return;
      }
      await expect(page).toHaveURL(url);
      expect(context.pages()).toHaveLength(1);
    });
  }
}

test('website and bookmark context menus retain native default handling', async ({
  page,
}) => {
  await page.goto('/');
  for (const name of ['GitHub', 'React']) {
    const link = page.getByRole('link', { name, exact: true });
    const cancelled = await link.evaluate(
      (node) =>
        !node.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            button: 2,
          }),
        ),
    );
    expect(cancelled).toBe(false);
  }
});
