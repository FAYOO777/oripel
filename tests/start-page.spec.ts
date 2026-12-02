import { mockSuggestions } from './suggestion-fixture';
import {
  compactNavigation,
  useCatalogFixture,
  useNavigationFixture,
} from './navigation-fixture';
import {
  openWallpaperSettings,
  returnHome,
  selectBackgroundMode,
} from './settings-helpers';
import { expect, test } from './app-test';

import { resolveDestination } from '../packages/core/src/search';
import { setFixedGreeting } from './greeting-helpers';

test.beforeEach(async ({ page }) => {
  await mockSuggestions(page);
  await useCatalogFixture(page, compactNavigation);
});

test('desktop navigation and bookmark folders are interactive', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await setFixedGreeting(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '欢迎回来。' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toHaveAttribute('href', 'https://github.com/');
  const workspace = page.getByRole('button', { name: '工作空间', exact: true });
  await workspace.click();
  await expect(workspace).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toBeHidden();
  await workspace.click();
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Are.na', exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('default solid canvas spans the viewport and the fixed island does not shift search', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'oripel:preferences:v1',
      JSON.stringify({ sidebarMode: 'collapsed' }),
    );
  });
  await setFixedGreeting(page);
  await page.goto('/');
  const island = page.locator('[data-slot=sidebar-inner]');
  const box = await island.boundingBox();
  expect(box?.x).toBe(8);
  expect(box?.y).toBe(8);
  expect(box?.height).toBe(1424);
  await expect(island).toHaveCSS('background-color', 'oklch(0.205 0 0)');
  const background = await page.locator('.start-page').boundingBox();
  expect(background).toMatchObject({ x: 0, y: 0, width: 2560, height: 1440 });
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
  const search = page.getByRole('search');
  const before = await search.boundingBox();
  const canvas = await page.getByRole('main').boundingBox();
  expect(canvas!.x).toBeGreaterThan(box!.x + box!.width);
  expect(canvas!.x + canvas!.width).toBe(2560);
  const canvasCenter = canvas!.x + canvas!.width / 2;
  expect(before!.x + before!.width / 2).toBeCloseTo(canvasCenter, 1);
  expect(before!.width).toBeGreaterThanOrEqual(520);
  expect(before!.width).toBeLessThanOrEqual(560);
  const greeting = await page
    .getByRole('heading', { name: '欢迎回来。' })
    .boundingBox();
  expect(greeting!.x + greeting!.width / 2).toBeCloseTo(canvasCenter, 1);
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeFocused();
  // InputGroup owns the only border and opaque surface around the input.
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await expect(input).toHaveCSS('border-top-width', '0px');
  await expect(input).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.primary-home [data-slot=input-group]')).toHaveCSS(
    'height',
    '60px',
  );
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await page.getByRole('button', { name: '设计灵感', exact: true }).click();
  expect(await search.boundingBox()).toEqual(before);
  await page.mouse.move(700, 100);
  expect(await island.boundingBox()).toEqual(box);
  await page.setViewportSize({ width: 800, height: 800 });
  const narrowSearch = await search.boundingBox();
  const narrowIsland = await island.boundingBox();
  const narrowCanvas = await page.getByRole('main').boundingBox();
  expect(narrowSearch!.x + narrowSearch!.width / 2).toBeCloseTo(
    narrowCanvas!.x + narrowCanvas!.width / 2,
    1,
  );
  expect(narrowSearch!.x).toBeGreaterThan(
    narrowIsland!.x + narrowIsland!.width,
  );
  expect(narrowSearch!.x + narrowSearch!.width).toBeLessThan(800);
});

test('favorite categories support keyboard navigation without filtering bookmarks', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Figma', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'MDN Web Docs', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(
    page.getByRole('tab', { name: '日常', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('link', { name: 'YouTube', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'GitHub', exact: true }),
  ).toBeVisible();
});

test('resizable sections scroll independently and keep settings fixed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await useNavigationFixture(page);
  await page.goto('/');
  for (const name of ['设计灵感', '阅读与发现']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  const handle = page.getByRole('separator', {
    name: '调整网站与书签区域高度',
  });
  const settings = page.getByRole('button', { name: '设置', exact: true });
  const settingsBefore = await settings.boundingBox();
  const topBefore = await handle.boundingBox();
  const panels = page.locator('[data-slot=resizable-panel]');
  const favoritesHeight = (await panels.nth(0).boundingBox())!.height;
  const bookmarksHeight = (await panels.nth(1).boundingBox())!.height;
  expect(favoritesHeight / (favoritesHeight + bookmarksHeight)).toBeCloseTo(
    0.6,
    2,
  );
  // The mature panel component provides keyboard resizing as well as dragging.
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => (await handle.boundingBox())!.y)
    .toBeLessThan(topBefore!.y);
  const grip = await handle.boundingBox();
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip!.x + grip!.width / 2, 180, { steps: 5 });
  await page.mouse.up();
  // The category bar is now outside the proportional content area.
  const contentTop = (await page
    .locator('[data-slot=resizable-panel-group]')
    .boundingBox())!.y;
  await expect
    .poll(async () => (await handle.boundingBox())!.y)
    .toBeCloseTo(contentTop + 120, 0);
  const favorites = page.getByRole('tabpanel', { name: '工作', exact: true });
  await favorites.evaluate((node) => {
    node.scrollTop = 1000;
  });
  expect(await favorites.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  const favoriteScroll = await favorites.evaluate((node) => node.scrollTop);
  const bookmarks = page.getByRole('region', { name: '书签文件夹' });
  await bookmarks.evaluate((node) => {
    node.scrollTop = 1000;
  });
  expect(await bookmarks.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await favorites.evaluate((node) => node.scrollTop)).toBe(
    favoriteScroll,
  );
  expect(await settings.boundingBox()).toEqual(settingsBefore);
});

for (const [engine, hostname, pathname] of [
  ['Google', 'www.google.com', '/search'],
  ['Bing', 'www.bing.com', '/search'],
  ['DuckDuckGo', 'duckduckgo.com', '/'],
] as const) {
  test(`${engine} receives the encoded search query`, async ({ page }) => {
    await page.route(`https://${hostname}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>Search destination</title>',
      }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
    await page.getByRole('option', { name: engine, exact: true }).click();
    const input = page.getByRole('combobox', { name: '搜索或输入网址' });
    await expect(input).toBeFocused();
    await input.fill('开源 & React');
    await input.press('Enter');
    await page.waitForURL(`https://${hostname}/**`);
    const url = new URL(page.url());
    expect(url.pathname).toBe(pathname);
    expect(url.searchParams.get('q')).toBe('开源 & React');
  });
}

for (const [input, destination] of [
  [
    'https://example.com/docs?q=fff#start',
    'https://example.com/docs?q=fff#start',
  ],
  ['example.com/docs', 'https://example.com/docs'],
] as const) {
  test(`URL navigation: ${input}`, async ({ page }) => {
    await page.route('https://example.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>URL destination</title>',
      }),
    );
    await page.goto('/');
    await page.getByRole('combobox', { name: '搜索或输入网址' }).fill(input);
    await page.getByRole('button', { name: '开始搜索或前往网址' }).click();
    await expect(page).toHaveURL(destination);
  });
}

test('appearance and engine preferences survive reload', async ({ page }) => {
  await page.goto('/');
  await openWallpaperSettings(page);
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用云白背景' }).click();
  await returnHome(page);
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(238, 240, 242)',
  );
  await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await page.getByRole('option', { name: 'Bing', exact: true }).click();
  await page.reload();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(238, 240, 242)',
  );
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 Bing' }),
  ).toBeVisible();
  await openWallpaperSettings(page);
  await selectBackgroundMode(page, '纯色');
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用墨黑背景' }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
});

test('mobile drawer traps focus, opens folders, dismisses and handles resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('complementary')).toBeHidden();
  const trigger = page.getByRole('button', { name: '打开资源导航' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Oripel' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(
    await dialog.evaluate((node) => node.contains(document.activeElement)),
  ).toBe(true);
  await dialog.getByRole('button', { name: '设计灵感', exact: true }).click();
  await expect(
    dialog.getByRole('link', { name: 'Are.na', exact: true }),
  ).toBeVisible();
  await openWallpaperSettings(page);
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用墨黑背景' }).click();
  await returnHome(page);
  await expect(dialog).toBeHidden();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
  await trigger.click();
  await expect(
    dialog.getByRole('button', { name: '设计灵感', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.click(380, 400);
  await expect(dialog).toBeHidden();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
});

test('narrow screens have no horizontal overflow and keep search usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await expect(page.getByRole('search')).toBeVisible();
  const width = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  await expect(
    page.getByRole('button', { name: '开始搜索或前往网址' }),
  ).toBeDisabled();
  await page.getByRole('combobox', { name: '搜索或输入网址' }).fill('FFF');
  await expect(
    page.getByRole('button', { name: '开始搜索或前往网址' }),
  ).toBeEnabled();
});

test('keyboard shortcut focuses search and missing storage does not break the page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  await page.goto('/');
  await page.keyboard.press('Control+k');
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeFocused();
  await openWallpaperSettings(page);
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用墨黑背景' }).click();
  await expect(page.locator('.start-page')).toHaveCSS(
    'background-color',
    'rgb(21, 24, 25)',
  );
});

test('composition Enter is not cancelled and does not submit search', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await input.fill('中文输入');
  const accepted = await input.evaluate((node) =>
    node.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  // This only tests the event guard; it does not run an OS candidate window.
  expect(accepted).toBe(true);
  await expect(page).toHaveURL(
    new URL('/', test.info().project.use.baseURL).href,
  );
  await expect(input).toHaveValue('中文输入');
});

test('blank input does nothing and non-web schemes remain search text', () => {
  expect(resolveDestination('  ', 'google')).toBeNull();
  const destination = resolveDestination('javascript:alert(1)', 'google');
  expect(new URL(destination!).hostname).toBe('www.google.com');
  expect(new URL(destination!).searchParams.get('q')).toBe(
    'javascript:alert(1)',
  );
  expect(resolveDestination('http://192.168.5.112:5173', 'bing')).toBe(
    'http://192.168.5.112:5173/',
  );
});
