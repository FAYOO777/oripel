import { writeFile } from 'node:fs/promises';
import { selectBackgroundPreset } from './settings-helpers';
import { expect, test, type Page } from './app-test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  compactNavigation,
  overflowNavigation,
  prototypeNavigation,
  useNavigationFixture,
} from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import { enterSettings, returnHome, primaryIsland } from './settings-helpers';
import { setFixedGreeting } from './greeting-helpers';

const preview = (page: Page) => page.getByTestId('home-preview');
const canvas = (page: Page) => preview(page).locator('.home-preview-canvas');
const navigation = (page: Page) =>
  page.getByRole('navigation', { name: '设置导航' });
const search = (page: Page) =>
  page.getByRole('combobox', { name: '搜索或输入网址' });

test.beforeEach(async ({ page }) => {
  await mockSuggestions(page);
  await page.addInitScript(
    ({ key, catalog }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 2,
            onlineSuggestions: true,
            navigation: {
              catalog,
              siteOrder: { work: ['vercel', 'github', 'notion'] },
              favoritesPercent: 68,
              openFolderIds: ['workspace'],
            },
          }),
        );
    },
    {
      key: PREFERENCES_KEY,
      catalog: {
        categories: compactNavigation.categories,
        sites: compactNavigation.sites,
      },
    },
  );
  await setFixedGreeting(page);
});

test('preview reuses the actual desktop geometry, background, type, icons and stored navigation state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  // The preview is not mounted on the first home render.
  await expect(preview(page)).toHaveCount(0);
  const homeSearch = (await page.locator('.search-island').boundingBox())!;
  const homeNavigation = (await page
    .locator('[data-slot=sidebar-inner]')
    .boundingBox())!;
  const background = await page.locator('.start-page').evaluate((n) => ({
    color: getComputedStyle(n).backgroundColor,
    mode: n.getAttribute('data-background-mode'),
  }));
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
  const wordmark = await page
    .locator('.resource-layout [data-slot=sidebar-container] .brand-wordmark')
    .evaluate((n) => {
      const s = getComputedStyle(n);
      return {
        font: s.fontFamily,
        color: s.color,
        size: s.fontSize,
        transform: s.transform,
      };
    });
  const names = await page
    .getByRole('tabpanel', { name: '工作', exact: true })
    .getByRole('link')
    .allTextContents();
  await page.setViewportSize({ width: 2560, height: 1440 });
  await enterSettings(page);
  await expect(preview(page)).toBeVisible();
  const scaled = (await canvas(page).boundingBox())!;
  const scale = scaled.width / 1600;
  const normalize = (bounds: typeof homeSearch) => ({
    x: (bounds.x - scaled.x) / scale,
    y: (bounds.y - scaled.y) / scale,
    width: bounds.width / scale,
    height: bounds.height / scale,
  });
  const miniatureSearch = normalize(
    (await preview(page).locator('.search-island').boundingBox())!,
  );
  const miniatureNav = normalize(
    (await preview(page).locator('[data-preview-navigation]').boundingBox())!,
  );
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(miniatureSearch[key] - homeSearch[key])).toBeLessThan(1.5);
    expect(Math.abs(miniatureNav[key] - homeNavigation[key])).toBeLessThan(1.5);
  }
  expect(
    await canvas(page).evaluate((n) => ({
      color: getComputedStyle(n).backgroundColor,
      mode: n.getAttribute('data-background-mode'),
    })),
  ).toEqual(background);
  await expect(preview(page).locator('[data-home-wallpaper]')).toHaveCount(0);
  await expect(preview(page).locator('[data-mode-switch] svg')).toHaveCount(3);
  await expect(preview(page).locator('[data-mode-switch]')).toHaveText('');
  expect(
    await preview(page)
      .locator('.brand-wordmark')
      .evaluate((n) => {
        const s = getComputedStyle(n);
        return {
          font: s.fontFamily,
          color: s.color,
          size: s.fontSize,
          transform: s.transform,
        };
      }),
  ).toEqual(wordmark);
  await expect(
    preview(page).locator(
      '[data-preview-sites] [data-slot=sidebar-menu-button]',
    ),
  ).toHaveText(names);
  await expect(
    preview(page).locator('[data-preview-sites] [data-website-icon=Vercel]'),
  ).toHaveCount(1);
  await expect(
    preview(page).locator('[data-bookmark-content=workspace]'),
  ).toHaveAttribute('data-open', 'true');
  const ratio = await preview(page)
    .locator('.home-preview-sections')
    .evaluate((n) => {
      const rows = getComputedStyle(n)
        .gridTemplateRows.split(' ')
        .map(parseFloat);
      return rows[0]! / (rows[0]! + rows[2]!);
    });
  expect(ratio).toBeCloseTo(0.68, 2);
  await expect(preview(page).locator('.search-greeting')).toHaveText(
    '欢迎回来。',
  );
  // The expanded settings island must not make the preview's search transparent.
  await expect(preview(page).locator('.search-island')).not.toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
});

test('the currently selected overflowing category remains visible inside the scaled preview without moving settings', async ({
  page,
}) => {
  await page.addInitScript(
    ({ key, catalog }) => {
      const p = JSON.parse(localStorage.getItem(key)!);
      p.navigation.catalog = catalog;
      localStorage.setItem(key, JSON.stringify(p));
    },
    {
      key: PREFERENCES_KEY,
      catalog: prototypeNavigation,
    },
  );
  await page.goto('/');
  await page.getByRole('tab', { name: '社区', exact: true }).click();
  await enterSettings(page);
  const strip = preview(page).locator('[data-slot=tabs-list]');
  const active = strip.locator('[data-state=active]');
  await expect(active).toHaveText('社区');
  const selected = (await active.boundingBox())!;
  const bounds = (await strip.boundingBox())!;
  expect(selected.x).toBeGreaterThanOrEqual(bounds.x - 0.5);
  expect(selected.x + selected.width).toBeLessThanOrEqual(
    bounds.x + bounds.width + 0.5,
  );
  expect(await strip.evaluate((n) => n.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  await returnHome(page);
  await expect(
    page.getByRole('tab', { name: '社区', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
});

test('wallpaper preferences update the same preview immediately without remounting or resizing the setting island', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  const original = await preview(page).elementHandle();
  const bounds = await primaryIsland(page).boundingBox();
  for (const [name, color] of [
    ['云白', 'rgb(238, 240, 242)'],
    ['墨黑', 'rgb(21, 24, 25)'],
  ]) {
    await selectBackgroundPreset(page, name!);
    await expect(canvas(page)).toHaveAttribute('data-background-mode', 'solid');
    await expect(canvas(page)).toHaveCSS('background-color', color!);
    await expect(preview(page).locator('[data-home-wallpaper]')).toHaveCount(0);
    expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
      true,
    );
    expect(await primaryIsland(page).boundingBox()).toEqual(bounds);
  }
});

test('read-only preview cannot focus, navigate, submit, request suggestions or write preferences', async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/__fff/suggestions/')) requests.push(r.url());
  });
  await page.goto('/');
  await search(page).fill('preview query');
  await expect.poll(() => requests.length).toBe(1);
  await enterSettings(page);
  const saved = await page.evaluate(
    (key) => localStorage.getItem(key),
    PREFERENCES_KEY,
  );
  const source = page.url();
  await expect(
    preview(page).locator('a[href], form, [autofocus], input[name=q]'),
  ).toHaveCount(0);
  await expect(preview(page).locator('.home-preview-viewport')).toHaveAttribute(
    'inert',
    '',
  );
  const rectangle = (await preview(page)
    .locator('.home-preview-frame')
    .boundingBox())!;
  await page.mouse.click(
    rectangle.x + rectangle.width / 2,
    rectangle.y + rectangle.height / 2,
  );
  expect(
    await preview(page).evaluate((n) => n.contains(document.activeElement)),
  ).toBe(false);
  await preview(page).evaluate((node) => {
    const input = node.querySelector('input')!;
    input.focus();
    input.value = 'must not search';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    for (const element of node.querySelectorAll<HTMLElement>(
      'button, [data-slot=sidebar-menu-button]',
    ))
      element.click();
  });
  await page.waitForTimeout(550);
  expect(requests).toHaveLength(1);
  expect(context.pages()).toHaveLength(1);
  await expect(page).toHaveURL(source);
  expect(
    await preview(page).evaluate((n) => n.contains(document.activeElement)),
  ).toBe(false);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), PREFERENCES_KEY),
  ).toBe(saved);
  await returnHome(page);
  await expect(search(page)).toHaveValue('preview query');
  await expect(search(page)).toBeFocused();
});

test('category selection and live saved updates from another tab reach the preview without resetting home state', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await enterSettings(page);
  await expect(
    preview(page).locator('[data-state=active][data-slot=tabs-trigger]'),
  ).toHaveText('设计');
  await expect(preview(page).locator('[data-preview-sites]')).toContainText(
    'Figma',
  );
  const other = await context.newPage();
  try {
    await other.goto('/');
    await other.evaluate((key) => {
      const p = JSON.parse(localStorage.getItem(key)!);
      p.engine = 'bing';
      p.background = 'pine';
      p.backgroundSettings = { pattern: 'cross', patternOpacity: 28 };
      p.navigation.catalog.sites.find(
        (s: { id: string }) => s.id === 'figma',
      ).name = 'Design updated in another tab';
      p.navigation.openFolderIds = [];
      localStorage.setItem(key, JSON.stringify(p));
    }, PREFERENCES_KEY);
    await expect(canvas(page)).toHaveAttribute(
      'data-preview-background',
      'pine',
    );
    await expect(
      canvas(page).locator('[data-canvas-pattern="cross"]'),
    ).toHaveCSS('opacity', '0.28');
    await expect(preview(page).locator('[data-preview-sites]')).toContainText(
      'Design updated in another tab',
    );
    await expect(preview(page).locator('[data-engine=bing]')).toHaveCount(1);
    await expect(
      preview(page).locator('[data-bookmark-content=workspace]'),
    ).toHaveAttribute('data-open', 'false');
  } finally {
    await other.close();
  }
  await returnHome(page);
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('tabpanel', { name: '设计', exact: true }),
  ).toContainText('Design updated in another tab');
});

test('appearance sections, primary settings pages and round trips retain one preview and the unsubmitted home input', async ({
  page,
}) => {
  await page.goto('/');
  await search(page).fill('unsubmitted');
  await enterSettings(page);
  const original = await preview(page).elementHandle();
  const bounds = await preview(page).boundingBox();
  for (const [tab, name] of [
    ['布局', '布局'],
    ['主题', '画布背景'],
    ['主题', '界面主题'],
  ] as const) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    const section = page.getByRole('region', { name, exact: true });
    await section.scrollIntoViewIfNeeded();
    await expect(section).toBeVisible();
    expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
      true,
    );
    expect(await preview(page).boundingBox()).toEqual(bounds);
  }
  for (const name of ['网站与分类', '书签', '通用', '主题与布局'])
    await navigation(page).getByRole('button', { name, exact: true }).click();
  expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
    true,
  );
  await returnHome(page);
  await expect(search(page)).toHaveValue('unsubmitted');
  await enterSettings(page);
  expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
    true,
  );
});

test('editing a website in the real manager updates the retained preview and the home search source', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  const original = await preview(page).elementHandle();
  await navigation(page)
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page
    .getByRole('button', { name: '编辑网站 Vercel', exact: true })
    .click();
  await page
    .getByLabel('网站名称', { exact: true })
    .fill('Updated preview website');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await navigation(page)
    .getByRole('button', { name: '主题与布局', exact: true })
    .click();
  await expect(preview(page).locator('[data-preview-sites]')).toContainText(
    'Updated preview website',
  );
  expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
    true,
  );
  await returnHome(page);
  await expect(
    page.getByRole('link', { name: 'Updated preview website', exact: true }),
  ).toHaveAttribute('href', 'https://vercel.com/');
  await search(page).fill('Updated preview website');
  await expect(
    page.getByRole('option', { name: /Updated preview website/ }),
  ).toHaveAttribute('href', 'https://vercel.com/');
});

for (const percent of [1, 99]) {
  test(`preview respects the same panel minimum heights as home for a ${percent}% saved split`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.addInitScript(
      ({ key, percent }) => {
        const p = JSON.parse(localStorage.getItem(key)!);
        p.navigation.favoritesPercent = percent;
        localStorage.setItem(key, JSON.stringify(p));
      },
      { key: PREFERENCES_KEY, percent },
    );
    await page.goto('/');
    const panels = page.locator('[data-slot=resizable-panel]');
    const heights = await panels.evaluateAll((nodes) =>
      nodes.map((n) => n.getBoundingClientRect().height),
    );
    await enterSettings(page);
    const rows = await preview(page)
      .locator('.home-preview-sections')
      .evaluate((n) =>
        getComputedStyle(n).gridTemplateRows.split(' ').map(parseFloat),
      );
    expect(Math.abs(rows[0]! - heights[0]!)).toBeLessThan(2);
    expect(Math.abs(rows[2]! - heights[1]!)).toBeLessThan(2);
  });
}

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1200, height: 800 },
  { width: 1000, height: 800 },
  { width: 1440, height: 400 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`preview stays 16:9 and the controls scroll independently at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    if (viewport.width < 768)
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await enterSettings(page);
    await expect(preview(page)).toBeVisible();
    const frame = (await preview(page)
      .locator('.home-preview-frame')
      .boundingBox())!;
    const island = (await primaryIsland(page).boundingBox())!;
    expect(frame.width / frame.height).toBeCloseTo(16 / 9, 2);
    expect(frame.x).toBeGreaterThan(island.x);
    expect(frame.x + frame.width).toBeLessThan(island.x + island.width);
    expect(frame.y).toBeGreaterThan(island.y);
    expect(frame.y + frame.height).toBeLessThan(island.y + island.height);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBe(viewport.height);
    const before = await preview(page).boundingBox();
    await page
      .getByRole('region', { name: '主题设置内容', exact: true })
      .evaluate((n) => {
        n.scrollTop = n.scrollHeight;
      });
    expect(await preview(page).boundingBox()).toEqual(before);
    const controls = (await page
      .getByRole('region', { name: '主题设置内容', exact: true })
      .boundingBox())!;
    if (viewport.width <= 1279)
      expect(controls.y).toBeGreaterThanOrEqual(before!.y + before!.height);
    else expect(controls.x + controls.width).toBeLessThanOrEqual(before!.x);
  });
}

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1440, height: 900 },
]) {
  test(`appearance uses top-aligned bounded editing columns without a divider and keeps preview/header fixed while controls scroll at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await enterSettings(page);
    const section = page.locator('#settings-page-appearance');
    const columns = section.locator('.settings-appearance');
    const left = columns.locator('.settings-subpanels');
    const right = page.getByRole('complementary', {
      name: '首页预览',
      exact: true,
    });
    const island = (await primaryIsland(page).boundingBox())!;
    const navigationIsland = (await page
      .locator('[data-slot=sidebar-inner]')
      .boundingBox())!;
    expect(island.x - (navigationIsland.x + navigationIsland.width)).toBe(8);
    const header = await section.locator('.settings-page-header').boundingBox();
    const tabs = section.getByRole('tablist', { name: '主题与布局设置分类' });
    await expect(tabs.getByRole('tab')).toHaveText(['主题', '布局']);
    await expect(
      section.getByRole('region', { name: '界面主题', exact: true }),
    ).toBeVisible();
    await expect(
      section.getByRole('region', { name: '画布背景', exact: true }),
    ).toBeVisible();
    const available = (await columns.boundingBox())!;
    const leftBounds = (await left.boundingBox())!;
    const rightBounds = (await right.boundingBox())!;
    expect(leftBounds.width).toBeGreaterThanOrEqual(480);
    expect(leftBounds.width).toBeLessThanOrEqual(608);
    expect(leftBounds.width + rightBounds.width).toBeCloseTo(
      available.width,
      1,
    );
    expect(leftBounds.y).toBe(rightBounds.y);
    await expect(right).toHaveCSS('border-left-width', '0px');
    await expect(right).toHaveCSS('border-bottom-width', '0px');
    const controls = section.getByRole('region', {
      name: '主题设置内容',
      exact: true,
    });
    const subnav = (await left.locator('.settings-subnav').boundingBox())!;
    const tabBar = (await tabs.boundingBox())!;
    expect(subnav.y).toBe(leftBounds.y);
    expect(tabBar.y).toBe(leftBounds.y + 24);
    const before = await preview(page).boundingBox();
    await controls.evaluate((node) => {
      const content = document.createElement('div');
      content.style.height = '2000px';
      content.textContent = '隔离测试中的长设置内容';
      node.firstElementChild!.append(content);
    });
    await controls.hover({ position: { x: 30, y: 30 } });
    await page.mouse.wheel(0, 1000);
    await expect
      .poll(() => controls.evaluate((n) => n.scrollTop))
      .toBeGreaterThan(0);
    expect(await preview(page).boundingBox()).toEqual(before);
    expect(await primaryIsland(page).boundingBox()).toEqual(island);
    expect(
      await section.locator('.settings-page-header').boundingBox(),
    ).toEqual(header);
    await expect(tabs.getByRole('tab', { name: '主题' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const frame = (await preview(page)
      .locator('.home-preview-frame')
      .boundingBox())!;
    expect(frame.width / frame.height).toBeCloseTo(16 / 9, 2);
    expect(
      await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      })),
    ).toEqual(viewport);
  });
}

test('reduced motion updates the same preview without adding entrance or wallpaper transitions', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterSettings(page);
  const original = await preview(page).elementHandle();
  expect(
    await preview(page).evaluate(
      (n) => n.getAnimations({ subtree: true }).length,
    ),
  ).toBe(0);
  await expect(preview(page).locator('[data-background-layer]')).toHaveCSS(
    'transition-duration',
    '0s',
  );
  await selectBackgroundPreset(page, '云白');
  await expect(canvas(page)).toHaveCSS(
    'background-color',
    'rgb(238, 240, 242)',
  );
  expect(await preview(page).evaluate((n, old) => n === old, original)).toBe(
    true,
  );
  await returnHome(page);
  await expect(search(page)).toBeFocused();
});

// Exercise the visible form, real preset decisions and retained previews at the
// layout boundaries, rather than treating CSS track values as product behavior.
for (const viewport of [
  { width: 1280, height: 900, theme: 'dark' },
  { width: 1440, height: 900, theme: 'light' },
  { width: 1920, height: 900, theme: 'dark' },
  { width: 1279, height: 800, theme: 'light' },
  { width: 1440, height: 480, theme: 'light' },
  { width: 390, height: 844, theme: 'dark' },
]) {
  test(`settings space serves editing and accurate retained previews at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await useNavigationFixture(page, overflowNavigation);
    await page.goto('/');
    await page.evaluate(
      ({ key, defaults, catalog, theme }) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            ...defaults,
            schemaVersion: 2,
            onlineSuggestions: false,
            themeMode: theme,
            navigation: {
              ...defaults.navigation,
              catalog,
              openFolderIds: ['workspace'],
            },
          }),
        ),
      {
        key: PREFERENCES_KEY,
        defaults: DEFAULT_PREFERENCES,
        theme: viewport.theme,
        catalog: {
          categories: overflowNavigation.categories,
          sites: overflowNavigation.sites.map((site, i) => ({
            ...site,
            name:
              i === 0 ? 'Long project workspace · 较长的网站名称' : site.name,
          })),
        },
      },
    );
    await page.reload();
    if (viewport.width < 768)
      await page
        .getByRole('button', { name: '打开资源导航', exact: true })
        .click();
    await enterSettings(page);
    const root = page.locator('.settings-content');
    const choose = async (id: string, name: string) => {
      await expect(
        page.getByRole('dialog', { name: 'Oripel', exact: true }),
      ).toBeHidden();
      if (!(await navigation(page).isVisible()))
        await page
          .getByRole('button', { name: '打开设置导航', exact: true })
          .click();
      await navigation(page).getByRole('button', { name, exact: true }).click();
      await expect(root).toHaveAttribute('data-content-phase', 'idle');
      await expect(page.locator(`#settings-title-${id}`)).toBeFocused();
    };
    const homeInstance = await preview(page).elementHandle();
    await page.getByRole('tab', { name: '布局', exact: true }).click();
    const controls = page.getByRole('region', {
      name: '布局设置内容',
      exact: true,
    });
    let origin = await controls.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return r.x + parseFloat(getComputedStyle(node).paddingLeft);
    });
    // Mobile retains its leading navigation trigger and existing body insets.
    if (viewport.width >= 768)
      expect(origin).toBe(
        (await page.locator('#settings-title-appearance').boundingBox())!.x,
      );
    const measures = [];
    for (const [label, preset] of [
      ['紧凑', 'compact'],
      ['标准', 'standard'],
      ['宽敞', 'spacious'],
    ] as const) {
      await controls
        .getByRole('radiogroup', { name: '导航岛宽度', exact: true })
        .getByRole('radio', { name: label, exact: true })
        .click();
      await expect(page.locator('html')).toHaveAttribute(
        'data-navigation-width',
        preset,
      );
      const dimensions = await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>(
          '.home-preview-canvas',
        )!;
        const scale = frame.getBoundingClientRect().width / 1600;
        return {
          live:
            parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue(
                '--navigation-preset-width',
              ),
            ) - 16,
          miniature:
            document
              .querySelector('[data-preview-navigation]')!
              .getBoundingClientRect().width / scale,
        };
      });
      expect(Math.abs(dimensions.live - dimensions.miniature)).toBeLessThan(1);
      measures.push({ preset, ...dimensions });
    }
    // Changing the real sidebar preset also changes the settings destination's
    // available width. Take the stable page-switch baseline after that change.
    const baseline = (await preview(page).boundingBox())!;
    const divider = await page
      .locator('.settings-header-divider')
      .boundingBox();
    origin = await controls.evaluate(
      (node) =>
        node.getBoundingClientRect().x +
        parseFloat(getComputedStyle(node).paddingLeft),
    );
    // A field at the bottom remains editable via the real ScrollArea while the
    // right preview and shared divider hold their geometry.
    await choose('identity', '名称与图标');
    const title = page.getByRole('textbox', {
      name: '标签页名称',
      exact: true,
    });
    await title.fill('布局检查 · 保留有效标题');
    await expect(page).toHaveTitle('布局检查 · 保留有效标题');
    const wordmark = page.getByRole('textbox', {
      name: '导航岛顶部文字',
      exact: true,
    });
    await wordmark.fill('Layout Preview');
    await expect(preview(page).locator('.brand-wordmark')).toHaveText(
      'Layout Preview',
    );
    expect(await homeInstance!.evaluate((node) => node.isConnected)).toBe(true);
    expect(await preview(page).boundingBox()).toEqual(baseline);
    const titleRow = await page
      .getByRole('region', { name: '名称与图标设置内容', exact: true })
      .evaluate((node) => {
        const r = node.getBoundingClientRect(),
          s = getComputedStyle(node);
        return {
          left: r.x + parseFloat(s.paddingLeft),
          width:
            r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
        };
      });
    expect(titleRow.left).toBe(origin);
    if (viewport.width >= 1280)
      expect(titleRow.width).toBeGreaterThanOrEqual(400);
    await choose('greeting', '欢迎语');
    await expect(
      page.getByRole('radio', { name: '固定自定义', exact: true }),
    ).toBeChecked();
    const greeting = page.getByRole('textbox', {
      name: '自定义文案',
      exact: true,
    });
    await greeting.fill('同一预览中的欢迎语。');
    await expect(preview(page).locator('[data-home-greeting]')).toHaveText(
      '同一预览中的欢迎语。',
    );
    expect(await preview(page).boundingBox()).toEqual(baseline);
    await choose('sites', '网站与分类');
    await expect(
      page.locator('.management-category-row').first(),
    ).toBeVisible();
    const island = page.locator('.management-navigation-island');
    const management = await island.elementHandle();
    const managementBounds = (await island.boundingBox())!;
    const liveWidth = await page.evaluate(
      () =>
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            '--navigation-preset-width',
          ),
        ) - 16,
    );
    expect(managementBounds.width).toBe(liveWidth);
    const captions = (await page
      .locator('.management-preview-description')
      .boundingBox())!;
    const list = page.getByRole('region', {
      name: '分类管理内容',
      exact: true,
    });
    await list.focus();
    await page.keyboard.press('End');
    await expect
      .poll(() => list.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
    expect(await island.boundingBox()).toEqual(managementBounds);
    if (viewport.width >= 1280) {
      const left = (await list.boundingBox())!;
      expect(left.width).toBeGreaterThan(managementBounds.width);
      expect(left.x + left.width).toBeLessThanOrEqual(managementBounds.x);
    }
    await choose('bookmarks', '书签');
    await expect(page.locator('.bookmark-management')).toBeVisible();
    expect(await management!.evaluate((node) => node.isConnected)).toBe(true);
    expect(await island.boundingBox()).toEqual(managementBounds);
    expect(
      await page.locator('.management-preview-description').boundingBox(),
    ).toEqual(captions);
    const caption = (await page
      .locator('[data-management-caption]')
      .boundingBox())!;
    expect(caption.y + caption.height).toBeLessThanOrEqual(viewport.height);
    // Single-column tasks retain the same title/body origin and no live preview.
    for (const [id, name] of [
      ['search', '搜索设置'],
      ['data', '数据与备份'],
    ] as const) {
      await choose(id, name);
      const body = page
        .locator(`#settings-page-${id} [data-slot=scroll-area-viewport]`)
        .first();
      await expect(body).toBeVisible();
      if (viewport.width >= 768)
        expect(
          await body.evaluate(
            (n) =>
              n.getBoundingClientRect().x +
              parseFloat(getComputedStyle(n).paddingLeft),
          ),
        ).toBe(origin);
      await expect(
        page.locator('.settings-personalization-preview'),
      ).toHaveAttribute('inert', '');
      await expect(
        page.locator('.settings-management-preview'),
      ).toHaveAttribute('inert', '');
    }
    expect(
      await page.locator('.settings-header-divider').boundingBox(),
    ).toEqual(divider);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
    await writeFile(
      info.outputPath('dimensions.json'),
      JSON.stringify(
        {
          viewport,
          available: await root.boundingBox(),
          home: baseline,
          editing: titleRow,
          management: managementBounds,
          captions,
          measures,
        },
        null,
        2,
      ),
    );
  });
}
