import { test as base, expect, type Page } from './app-test';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import { enterSettings, returnHome, primaryIsland } from './settings-helpers';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';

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
test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
});
const navigation = (page: Page) =>
  page.getByRole('navigation', { name: '设置导航' });
const categories = (page: Page) => page.getByRole('list', { name: '分类列表' });
const sites = (page: Page) => page.getByRole('list', { name: '网站列表' });
const categoryRow = (page: Page, name: string) =>
  categories(page)
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) });
const saved = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
async function manager(page: Page) {
  await enterSettings(page);
  await navigation(page)
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
}
async function choose(page: Page, label: string, value: string) {
  if (label === '管理分类') {
    await page
      .getByRole('tablist', { name: label, exact: true })
      .getByRole('tab', { name: value, exact: true })
      .click();
    return;
  }
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: value, exact: true }).click();
}
async function createCategory(page: Page, name: string) {
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await page.getByRole('button', { name: '新增分类', exact: true }).click();
  await page.getByLabel('分类名称', { exact: true }).fill(name);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('category creation, rename, cancel and confirmed empty deletion survive refresh without exposing empty tabs', async ({
  page,
}) => {
  await page.goto('/');
  await manager(page);
  await createCategory(page, '资料');
  const id = await categoryRow(page, '资料').getAttribute('data-category-id');
  await expect(categoryRow(page, '资料')).toContainText('0 个网站 · 首页隐藏');
  await returnHome(page);
  await expect(
    page.getByRole('tab', { name: '资料', exact: true }),
  ).toHaveCount(0);
  await manager(page);
  await page
    .getByRole('button', { name: '重命名分类 资料', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('参考资料');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(categoryRow(page, '参考资料')).toHaveAttribute(
    'data-category-id',
    id!,
  );
  await page.reload();
  await manager(page);
  await expect(categoryRow(page, '参考资料')).toBeVisible();
  await page
    .getByRole('button', { name: '删除分类 参考资料', exact: true })
    .click();
  await expect(
    page
      .getByRole('dialog', { name: '删除分类' })
      .getByRole('button', { name: '取消', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(categoryRow(page, '参考资料')).toBeVisible();
  await page
    .getByRole('button', { name: '删除分类 参考资料', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(categoryRow(page, '参考资料')).toHaveCount(0);
  await page.reload();
  await manager(page);
  await expect(categoryRow(page, '参考资料')).toHaveCount(0);
  expect((await saved(page)).navigation.catalog.sites).toHaveLength(5);
});

test('populated category deletion is blocked until websites are moved, without losing any websites', async ({
  page,
}) => {
  await page.goto('/');
  await manager(page);
  await page
    .getByRole('button', { name: '删除分类 工作', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: '删除分类' });
  await expect(dialog).toContainText('还有 3 个网站');
  await expect(
    dialog.getByRole('button', { name: '确认删除', exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole('button', { name: '管理分类中的网站', exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(sites(page).getByRole('link')).toHaveCount(3);
  for (const name of ['GitHub', 'Notion', 'Vercel']) {
    await choose(page, '管理分类', '工作');
    await page
      .getByRole('button', { name: `编辑网站 ${name}`, exact: true })
      .click();
    await choose(page, '所属分类', '设计');
    await page.getByRole('button', { name: '保存', exact: true }).click();
  }
  await choose(page, '管理分类', '工作');
  await expect(sites(page).getByRole('link')).toHaveCount(0);
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await expect(categoryRow(page, '工作')).toContainText('0 个网站');
  await page
    .getByRole('button', { name: '删除分类 工作', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  const record = (await saved(page)).navigation;
  expect(record.catalog.sites).toHaveLength(5);
  expect(
    record.catalog.sites.filter(
      (s: { category: string }) => s.category === 'design',
    ),
  ).toHaveLength(4);
  await returnHome(page);
  await expect(
    page.getByRole('tab', { name: '工作', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page
      .getByRole('tabpanel', { name: '设计', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['Figma', 'GitHub', 'Notion', 'Vercel']);
});

test('new websites immediately reach the home and search with the exact original link target', async ({
  page,
  context,
}) => {
  const url = 'https://www.example.com:8443/docs/Guide?lang=zh#Intro';
  await context.route('https://www.example.com:8443/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Stored target</title>',
    }),
  );
  await page.goto('/');
  await manager(page);
  await createCategory(page, '资料');
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page.getByRole('button', { name: '新增网站', exact: true }).click();
  await page.getByLabel('网站名称', { exact: true }).fill('私有文档');
  await page.getByLabel('网站网址', { exact: true }).fill(url);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    sites(page).getByRole('link', { name: '私有文档', exact: true }),
  ).toHaveAttribute('href', url);
  await expect(sites(page)).toContainText(
    'example.com:8443/docs/Guide?lang=zh#Intro',
  );
  await returnHome(page);
  await page.getByRole('tab', { name: '资料', exact: true }).click();
  await expect(
    page.getByRole('link', { name: '私有文档', exact: true }),
  ).toHaveAttribute('href', url);
  const customTab = (await page
    .getByRole('tab', { name: '资料', exact: true })
    .boundingBox())!;
  const firstTab = (await page
    .getByRole('tab', { name: '工作', exact: true })
    .boundingBox())!;
  await page.mouse.move(
    customTab.x + customTab.width / 2,
    customTab.y + customTab.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(firstTab.x + 3, firstTab.y + firstTab.height / 2, {
    steps: 20,
  });
  await page.mouse.up();
  await page.reload();
  await expect(
    page.getByRole('tab', { name: '资料', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('combobox', { name: '搜索或输入网址' }).fill('私有文档');
  const result = page.getByRole('option', { name: /私有文档 example.com/ });
  await expect(result).toHaveAttribute('href', url);
  await expect(
    page.getByRole('option', { name: '私有文档 官网 Google', exact: true }),
  ).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(url);
  expect(context.pages()).toHaveLength(1);
});

test('long website lists scroll at the drag edge and save their order without scrolling the page', async ({
  page,
}) => {
  await useNavigationFixture(page);
  await page.setViewportSize({ width: 1440, height: 650 });
  await page.goto('/');
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await choose(page, '管理分类', '工作');
  const handle = page.getByRole('button', {
    name: '调整 GitHub 顺序',
    exact: true,
  });
  const from = (await handle.boundingBox())!;
  const scroll = page.getByTestId('website-scroll');
  const bounds = (await scroll.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, bounds.y + bounds.height - 6, {
    steps: 20,
  });
  await expect
    .poll(() => scroll.evaluate((n) => n.scrollTop))
    .toBeGreaterThan(80);
  await page.mouse.up();
  await expect
    .poll(async () =>
      ((await saved(page)).navigation.siteOrder.work as string[]).indexOf(
        'github',
      ),
    )
    .toBeGreaterThan(2);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(
    0,
  );
});

test('website editing validates URLs and retains icon, original URL and order; deletion requires confirmation', async ({
  page,
}) => {
  await page.goto('/');
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page
    .getByRole('button', { name: '编辑网站 GitHub', exact: true })
    .click();
  await page.getByLabel('网站名称', { exact: true }).fill('代码仓库');
  await page
    .getByLabel('网站网址', { exact: true })
    .fill('javascript:alert(1)');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('有效');
  await page
    .getByLabel('网站网址', { exact: true })
    .fill('https://github.com/');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(sites(page).getByRole('link')).toHaveText([
    '代码仓库',
    'Notion',
    'Vercel',
  ]);
  const row = sites(page).locator('[data-site-id=github]');
  await expect(row.locator('[data-website-icon]')).toHaveAttribute(
    'data-website-icon',
    'GitHub',
  );
  await expect(row.getByRole('link')).toHaveAttribute(
    'href',
    'https://github.com/',
  );
  expect(
    (await saved(page)).navigation.catalog.sites.find(
      (s: { id: string }) => s.id === 'github',
    ),
  ).toMatchObject({ mark: 'GH', tone: 'neutral', icon: 'GitHub', order: 0 });
  await page
    .getByRole('button', { name: '删除网站 代码仓库', exact: true })
    .click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(row).toBeVisible();
  await page
    .getByRole('button', { name: '删除网站 代码仓库', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(row).toHaveCount(0);
  await returnHome(page);
  await page.getByRole('combobox', { name: '搜索或输入网址' }).fill('代码仓库');
  await expect(
    page.getByRole('option', { name: /代码仓库 github.com/ }),
  ).toHaveCount(0);
});

test('website pointer sorting and accessible keyboard sorting persist and update the home without changing divider state', async ({
  page,
}) => {
  await page.goto('/');
  const divider = page.getByRole('separator', {
    name: '调整网站与书签区域高度',
  });
  const before = await divider.boundingBox();
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  const handle = page.getByRole('button', {
    name: '调整 GitHub 顺序',
    exact: true,
  });
  const start = (await handle.boundingBox())!;
  const target = (await sites(page)
    .locator('[data-site-id=vercel]')
    .boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    start.x + start.width / 2,
    target.y + target.height - 3,
    { steps: 24 },
  );
  await page.waitForTimeout(160);
  await page.mouse.up();
  await expect(sites(page).getByRole('link')).toHaveText([
    'Notion',
    'Vercel',
    'GitHub',
  ]);
  await page
    .getByRole('button', { name: '调整 Notion 顺序', exact: true })
    .focus();
  await page.keyboard.press('ArrowDown');
  await expect(sites(page).getByRole('link')).toHaveText([
    'Vercel',
    'Notion',
    'GitHub',
  ]);
  expect((await saved(page)).navigation.siteOrder.work).toEqual([
    'vercel',
    'notion',
    'github',
  ]);
  const cancelHandle = page.getByRole('button', {
    name: '调整 GitHub 顺序',
    exact: true,
  });
  const cancelFrom = (await cancelHandle.boundingBox())!;
  const cancelTo = (await sites(page)
    .locator('[data-site-id=vercel]')
    .boundingBox())!;
  await cancelHandle.focus();
  await page.mouse.move(
    cancelFrom.x + cancelFrom.width / 2,
    cancelFrom.y + cancelFrom.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(cancelFrom.x + cancelFrom.width / 2, cancelTo.y + 3, {
    steps: 20,
  });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(sites(page).getByRole('link')).toHaveText([
    'Vercel',
    'Notion',
    'GitHub',
  ]);
  expect((await saved(page)).navigation.siteOrder.work).toEqual([
    'vercel',
    'notion',
    'github',
  ]);
  await returnHome(page);
  expect(await divider.boundingBox()).toEqual(before);
  await expect(
    page
      .getByRole('tabpanel', { name: '工作', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['Vercel', 'Notion', 'GitHub']);
  await page.reload();
  await expect(
    page
      .getByRole('tabpanel', { name: '工作', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['Vercel', 'Notion', 'GitHub']);
});

test('catalog updates synchronize across tabs and do not overwrite engine, background, bookmarks or split preferences', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          engine: 'bing',
          background: 'pine',
          navigation: {
            favoritesPercent: 43,
            openFolderIds: ['workspace', 'inspiration'],
            categoryOrder: ['design', 'work', 'daily'],
            siteOrder: { work: ['vercel', 'github', 'notion'] },
          },
        }),
      ),
    PREFERENCES_KEY,
  );
  await page.reload();
  const next = await context.newPage();
  await useNavigationFixture(next, compactNavigation);
  await mockSuggestions(next);
  await next.goto('/');
  await manager(page);
  await page
    .getByRole('button', { name: '重命名分类 工作', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('项目');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    next.getByRole('tab', { name: '项目', exact: true }),
  ).toBeVisible();
  await next.getByRole('tab', { name: '项目', exact: true }).click();
  await expect(
    next
      .getByRole('tabpanel', { name: '项目', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['Vercel', 'GitHub', 'Notion']);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await choose(page, '管理分类', '项目');
  await page
    .getByRole('button', { name: '编辑网站 GitHub', exact: true })
    .click();
  await page.getByLabel('网站名称', { exact: true }).fill('新的仓库名称');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    next.getByRole('link', { name: '新的仓库名称', exact: true }),
  ).toBeVisible();
  await next
    .getByRole('combobox', { name: '搜索或输入网址' })
    .fill('新的仓库名称');
  await expect(
    next.getByRole('option', { name: /新的仓库名称 github.com/ }),
  ).toBeVisible();
  expect(await saved(page)).toMatchObject({
    engine: 'bing',
    background: 'pine',
    navigation: {
      favoritesPercent: 43,
      openFolderIds: ['workspace', 'inspiration'],
      categoryOrder: ['design', 'work', 'daily'],
    },
  });
  await next.close();
});

test('an explicitly empty catalog survives reload and the home empty entry opens management instead of wallpaper', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          navigation: { catalog: { categories: [], sites: [] } },
        }),
      ),
    PREFERENCES_KEY,
  );
  await page.reload();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.getByRole('button', { name: '前往设置', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '网站与分类', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('tab', { name: '分类管理', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('radio', { name: /背景/ })).toHaveCount(0);
  await createCategory(page, '第一组');
  await returnHome(page);
  await expect(page.getByText('暂无常用网站')).toBeVisible();
  await page.reload();
  await expect(page.getByText('暂无常用网站')).toBeVisible();
  expect((await saved(page)).navigation.catalog.sites).toEqual([]);
});

test('top secondary navigation moves one capsule, fades content and keeps the island and preview fixed', async ({
  page,
}) => {
  await page.goto('/');
  await manager(page);
  const frame = await primaryIsland(page).boundingBox();
  const list = page.getByRole('tablist', { name: '网站与分类设置分类' });
  const pill = list.locator('[data-settings-indicator]');
  const before = (await pill.boundingBox())!;
  const preview = await page
    .getByRole('complementary', { name: '导航岛预览', exact: true })
    .boundingBox();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await pill.evaluate(async (node) => {
    const animations = node.getAnimations();
    for (const a of animations) a.pause();
    await Promise.all(animations.map((a) => a.ready));
    for (const a of animations) a.currentTime = 140;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const middle = (await pill.boundingBox())!;
  const target = (await page
    .getByRole('tab', { name: '网站管理', exact: true })
    .boundingBox())!;
  expect(middle.x).toBeGreaterThan(before.x);
  expect(middle.x).toBeLessThan(target.x + 0.5);
  await pill.evaluate((n) => n.getAnimations().forEach((a) => a.finish()));
  await expect(
    page.getByRole('region', { name: '网站管理内容', exact: true }),
  ).toBeVisible();
  expect(await primaryIsland(page).boundingBox()).toEqual(frame);
  expect(
    await page
      .getByRole('complementary', { name: '导航岛预览', exact: true })
      .boundingBox(),
  ).toEqual(preview);
  expect((await list.boundingBox())!.y).toBeGreaterThan(
    (await page
      .getByRole('heading', { name: '网站与分类', exact: true })
      .boundingBox())!.y,
  );
  await navigation(page)
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  expect(await primaryIsland(page).boundingBox()).toEqual(frame);
  await expect(
    page.getByRole('tablist', { name: '管理分类', exact: true }),
  ).toBeVisible();
});

test('secondary navigation reveals selected overflowing tabs without a native scrollbar', async ({
  page,
}) => {
  await page.goto('/');
  await manager(page);
  const list = page.getByRole('tablist', { name: '网站与分类设置分类' });
  await list.evaluate((n) => {
    n.style.width = '90px';
  });
  await page.getByRole('tab', { name: '分类管理', exact: true }).focus();
  await page.keyboard.press('End');
  await expect(
    page.getByRole('tab', { name: '网站管理', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const bounds = (await list.boundingBox())!;
  const tab = (await page
    .getByRole('tab', { name: '网站管理', exact: true })
    .boundingBox())!;
  expect(tab.x).toBeGreaterThanOrEqual(bounds.x - 1);
  expect(tab.x + tab.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
  await expect(list).toHaveCSS('scrollbar-width', 'none');
});

test('reduced motion disables secondary content transitions and keyboard ordering remains usable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  const list = page.getByRole('tablist', { name: '网站与分类设置分类' });
  expect(
    await list
      .locator('[data-settings-indicator]')
      .evaluate((n) => n.getAnimations().length),
  ).toBe(0);
  await expect(
    page.locator('#settings-page-sites .settings-subpanel[data-active=true]'),
  ).toHaveCSS('transition-duration', '0s');
  await page
    .getByRole('button', { name: '调整 GitHub 顺序', exact: true })
    .focus();
  await page.keyboard.press('ArrowDown');
  await expect(sites(page).getByRole('link')).toHaveText([
    'Notion',
    'GitHub',
    'Vercel',
  ]);
  await page
    .getByRole('button', { name: '编辑网站 Notion', exact: true })
    .click();
  await expect(page.locator('[data-slot=dialog-overlay]')).toHaveCSS(
    'animation-name',
    'none',
  );
  await page.getByRole('combobox', { name: '所属分类', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await returnHome(page);
});

test('management dialogs and lists remain usable on a narrow screen with only inner scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航' }).click();
  await enterSettings(page);
  await page.getByRole('button', { name: '打开设置导航' }).click();
  await navigation(page)
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
  await createCategory(page, '移动测试');
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page.getByRole('button', { name: '新增网站', exact: true }).click();
  await page.getByLabel('网站名称', { exact: true }).fill('移动网站');
  await page.getByLabel('网站网址', { exact: true }).fill('example.com/docs');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    sites(page).getByRole('link', { name: '移动网站' }),
  ).toHaveAttribute('href', 'https://example.com/docs');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(
    0,
  );
});

async function seedBatchCatalog(page: Page) {
  const catalog = {
    categories: [
      ...compactNavigation.categories,
      { id: 'empty-a', name: '空分类 A', order: 3 },
      { id: 'empty-b', name: '空分类 B', order: 4 },
    ],
    sites: compactNavigation.sites.map((site) =>
      site.id === 'github'
        ? { ...site, icon: 'GitHub', logo: { type: 'lucide', id: 'globe' } }
        : site,
    ),
  };
  await page.goto('/');
  await page.evaluate(
    ({ key, prefs }) => localStorage.setItem(key, JSON.stringify(prefs)),
    {
      key: PREFERENCES_KEY,
      prefs: {
        ...DEFAULT_PREFERENCES,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          catalog,
          categoryOrder: ['daily', 'work', 'design', 'empty-a', 'empty-b'],
          siteOrder: {
            work: [
              catalog.sites.find((site) => site.id === 'vercel')!.url,
              'notion',
              'github',
            ],
            'empty-a': [],
          },
        },
      },
    },
  );
  await page.reload();
  return catalog;
}

const exactButton = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

async function observePreferenceWrites(page: Page) {
  const counter = await page.evaluateHandle((key) => {
    let writes = 0;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) writes++;
      return setItem.call(this, name, value);
    };
    return () => writes;
  }, PREFERENCES_KEY);
  return () => counter.evaluate((read) => read());
}

test('bulk editing websites moves and deletes once, preserves order and resets selection', async ({
  page,
}) => {
  await seedBatchCatalog(page);
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await choose(page, '管理分类', '工作');
  const writes = await observePreferenceWrites(page);
  const before = await saved(page);

  await exactButton(page, '多选').click();
  await page.getByRole('checkbox', { name: '全选当前列表' }).click();
  await expect(page.getByText('已选 3 项')).toBeVisible();
  await expect(exactButton(page, '编辑网站 GitHub')).toHaveCount(0);
  await expect(exactButton(page, '调整 GitHub 顺序')).toHaveCount(0);
  await choose(page, '管理分类', '设计');
  await expect(exactButton(page, '多选')).toBeVisible();
  await choose(page, '管理分类', '工作');
  await exactButton(page, '多选').click();
  await page
    .getByRole('checkbox', { name: '选择 GitHub', exact: true })
    .click();
  await exactButton(page, '退出多选').click();
  await exactButton(page, '多选').click();
  await expect(page.getByText('已选 0 项')).toBeVisible();
  await page
    .getByRole('checkbox', { name: '选择 GitHub', exact: true })
    .click();
  await page
    .getByRole('checkbox', { name: '选择 Vercel', exact: true })
    .click();
  await expect(
    page.getByRole('checkbox', { name: '全选当前列表' }),
  ).toHaveAttribute('aria-checked', 'mixed');
  await exactButton(page, '移动到分类').click();
  await choose(page, '目标分类', '设计');
  await exactButton(page, '取消').click();
  expect(await saved(page)).toEqual(before);
  expect(await writes()).toBe(0);

  await exactButton(page, '移动到分类').click();
  await choose(page, '目标分类', '设计');
  await exactButton(page, '确认移动').click();
  await expect(sites(page).getByRole('link')).toHaveText(['Notion']);
  expect(await writes()).toBe(1);
  await choose(page, '管理分类', '设计');
  await expect(sites(page).getByRole('link')).toHaveText([
    'Figma',
    'Vercel',
    'GitHub',
  ]);
  const preview = page.getByRole('complementary', { name: '导航岛预览' });
  await expect(preview.getByText('Vercel', { exact: true })).toBeVisible();

  await exactButton(page, '多选').click();
  await page.getByRole('checkbox', { name: '选择 Figma', exact: true }).click();
  await page
    .getByRole('checkbox', { name: '选择 GitHub', exact: true })
    .click();
  await exactButton(page, '批量删除').click();
  const dialog = page.getByRole('dialog', { name: '批量删除网站' });
  await expect(dialog.getByRole('listitem')).toHaveText(['Figma', 'GitHub']);
  await exactButton(page, '取消').click();
  expect(await writes()).toBe(1);
  await exactButton(page, '批量删除').click();
  await exactButton(page, '确认删除').click();
  await expect(sites(page).getByRole('link')).toHaveText(['Vercel']);
  expect(await writes()).toBe(2);
  await page.reload();
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await choose(page, '管理分类', '设计');
  await expect(sites(page).getByRole('link')).toHaveText(['Vercel']);
  expect((await saved(page)).navigation.siteOrder).toMatchObject({
    work: ['notion'],
    design: ['vercel'],
  });
});

test('bulk editing categories merges original websites and only deletes empty categories', async ({
  page,
}) => {
  const original = await seedBatchCatalog(page);
  await manager(page);
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  const writes = await observePreferenceWrites(page);
  const before = await saved(page);

  await exactButton(page, '多选').click();
  await page.getByRole('checkbox', { name: '全选当前列表' }).click();
  await expect(page.getByText('已选 5 项')).toBeVisible();
  await expect(exactButton(page, '合并分类')).toBeDisabled();
  await expect(exactButton(page, '批量删除')).toBeDisabled();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await exactButton(page, '多选').click();
  await expect(page.getByText('已选 0 项')).toBeVisible();
  await page.getByRole('checkbox', { name: '选择 工作', exact: true }).click();
  await page.getByRole('checkbox', { name: '选择 日常', exact: true }).click();
  await expect(exactButton(page, '批量删除')).toBeDisabled();
  await exactButton(page, '合并分类').click();
  const merge = page.getByRole('dialog', { name: '合并分类' });
  await expect(merge.getByRole('listitem')).toHaveText(['日常', '工作']);
  await expect(merge).toContainText('4 个网站');
  await choose(page, '保留分类', '设计');
  await exactButton(page, '取消').click();
  expect(await saved(page)).toEqual(before);
  expect(await writes()).toBe(0);

  await exactButton(page, '合并分类').click();
  await choose(page, '保留分类', '设计');
  await exactButton(page, '确认合并').click();
  await expect(categoryRow(page, '设计')).toContainText('5 个网站');
  await expect(categoryRow(page, '工作')).toHaveCount(0);
  await expect(categoryRow(page, '日常')).toHaveCount(0);
  expect(await writes()).toBe(1);
  const merged = (await saved(page)).navigation;
  const order = ['figma', 'youtube', 'vercel', 'notion', 'github'];
  expect(merged.siteOrder.design).toEqual(order);
  expect(merged.siteOrder).not.toHaveProperty('work');
  expect(merged.siteOrder).not.toHaveProperty('daily');
  for (const [index, id] of order.entries()) {
    expect(
      merged.catalog.sites.find((site: { id: string }) => site.id === id),
    ).toEqual({
      ...original.sites.find((site) => site.id === id),
      category: 'design',
      order: index,
    });
  }

  await exactButton(page, '多选').click();
  await page
    .getByRole('checkbox', { name: '选择 空分类 A', exact: true })
    .click();
  await page
    .getByRole('checkbox', { name: '选择 空分类 B', exact: true })
    .click();
  await exactButton(page, '批量删除').click();
  const deletion = page.getByRole('dialog', { name: '批量删除分类' });
  await expect(deletion.getByRole('listitem')).toHaveText([
    '空分类 A',
    '空分类 B',
  ]);
  await exactButton(page, '取消').click();
  expect(await writes()).toBe(1);
  await exactButton(page, '批量删除').click();
  await exactButton(page, '确认删除').click();
  await expect(categories(page).getByRole('listitem')).toHaveCount(1);
  expect(await writes()).toBe(2);
  await page.reload();
  await manager(page);
  await expect(categories(page).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await expect(sites(page).getByRole('link')).toHaveText([
    'Figma',
    'YouTube',
    'Vercel',
    'Notion',
    'GitHub',
  ]);
  expect((await saved(page)).navigation).toMatchObject({
    categoryOrder: ['design'],
    siteOrder: { design: order },
  });
});

test('website management local icon matcher skips existing logos, previews matches, and applies atomically', async ({
  page,
}) => {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 2,
        navigation: {
          categoryOrder: ['work', 'empty'],
          siteOrder: { work: ['gh', 'vc', 'nt', 'unk'], empty: ['nt2'] },
          catalog: {
            categories: [
              { id: 'work', name: '工作', order: 0 },
              { id: 'empty', name: '已设', order: 1 },
            ],
            sites: [
              {
                id: 'gh',
                name: 'GitHub',
                url: 'https://github.com',
                category: 'work',
                order: 0,
                mark: 'G',
                tone: 'neutral',
              },
              {
                id: 'vc',
                name: 'Vercel',
                url: 'https://vercel.com',
                category: 'work',
                order: 1,
                mark: 'V',
                tone: 'neutral',
              },
              {
                id: 'nt',
                name: 'Notion',
                url: 'https://www.notion.so',
                category: 'work',
                order: 2,
                mark: 'N',
                tone: 'neutral',
                logo: { type: 'lucide', id: 'star' },
              },
              {
                id: 'unk',
                name: 'Unknown',
                url: 'https://unknown-example-site.invalid',
                category: 'work',
                order: 3,
                mark: 'U',
                tone: 'neutral',
              },
              {
                id: 'nt2',
                name: 'Notion',
                url: 'https://www.notion.so',
                category: 'empty',
                order: 0,
                mark: 'N',
                tone: 'neutral',
                logo: { type: 'lucide', id: 'star' },
              },
            ],
          },
        },
      }),
    );
  }, PREFERENCES_KEY);

  await page.goto('/');
  await manager(page);
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();

  await exactButton(page, '匹配图标').click();
  const dialog = page.getByRole('dialog', { name: '匹配品牌图标' });
  await expect(dialog).toBeVisible();
  const previewCard = dialog.getByTestId('ai-icon-match-preview-card');
  await expect(previewCard).toContainText(
    '匹配到 2 个，其余 1 个本地库未收录保持不变（已设图标的 1 个已跳过）',
  );
  await previewCard
    .getByRole('checkbox', { name: '应用 Vercel 图标' })
    .uncheck();
  await exactButton(page, '确认应用').click();
  await expect(dialog).toBeHidden();

  const updated = (await saved(page)).navigation.catalog.sites as Array<{
    id: string;
    logo?: unknown;
  }>;
  expect(updated.find((s) => s.id === 'gh')?.logo).toEqual({
    type: 'brand',
    id: 'github',
  });
  expect(updated.find((s) => s.id === 'vc')?.logo).toBeUndefined();
  expect(updated.find((s) => s.id === 'nt')?.logo).toEqual({
    type: 'lucide',
    id: 'star',
  });

  // Category where all sites already have logos shows lightweight notice without dialog
  await choose(page, '管理分类', '已设');
  await exactButton(page, '匹配图标').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.locator('#settings-page-sites .management-notice'),
  ).toContainText('这个分类的网站都有图标，无需补配。');
});
