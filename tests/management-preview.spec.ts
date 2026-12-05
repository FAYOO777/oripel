import { test as base, expect, type Page } from './app-test';
import { mkdir } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { prototypeNavigation } from './navigation-fixture';
import { enterSettings, returnHome, primaryIsland } from './settings-helpers';

const test = base.extend({
  browser: [
    async ({ playwright }, use) => {
      const browser = await playwright.chromium.launch({ channel: 'chromium' });
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: 'worker' },
  ],
});
const output = '.output/management-preview';
const preview = (page: Page) =>
  page.getByRole('complementary', { name: '导航岛预览', exact: true });
const previewSettingsIcon = (page: Page) =>
  preview(page).locator(
    '[data-mode-switch] [data-navigation-mode=settings] [data-sidebar=menu-button]',
  );
const manager = (page: Page) => page.locator('.website-management');
async function choose(page: Page, name: string) {
  await manager(page)
    .getByRole('tablist', { name: '管理分类', exact: true })
    .getByRole('tab', { name, exact: true })
    .click();
}
async function selectPage(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name, exact: true })
    .click();
}

test('management uses a persistent real island, bidirectional selection and safe links with independent scrolling', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(5000);
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  // Only this fresh browser context receives the fixture; no app seeds are changed.
  await page.addInitScript(
    ({ key, preferences }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(preferences));
    },
    {
      key: PREFERENCES_KEY,
      preferences: {
        ...DEFAULT_PREFERENCES,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          catalog: {
            categories: [
              ...prototypeNavigation.categories,
              ...Array.from({ length: 16 }, (_, i) => ({
                id: `empty-${i}`,
                name: `待整理分类 ${i + 1}`,
                order: i + 10,
              })),
            ],
            sites: prototypeNavigation.sites,
          },
        },
      },
    },
  );
  await page.goto('/');
  await enterSettings(page);
  await selectPage(page, '网站与分类');
  const frame = preview(page).locator('.management-navigation-island');
  await expect(frame).toBeVisible();
  const geometry = await manager(page).evaluate((node) => {
    const column = node
      .querySelector('.settings-subnav')!
      .getBoundingClientRect();
    const body = node
      .querySelector('.settings-panels-body')!
      .getBoundingClientRect();
    const right = node
      .closest('.settings-content')!
      .querySelector('.management-preview')!
      .getBoundingClientRect();
    return {
      ratio: body.width / (body.width + right.width),
      aligned: column.top === right.top,
      left: body.right,
      right: right.left,
    };
  });
  // The management list gets the larger column; the portrait preview does not
  // take most of a wide panel merely to surround its real-width island.
  expect(geometry.ratio).toBeGreaterThan(0.5);
  expect(geometry.aligned).toBe(true);
  expect(geometry.left).toBeLessThanOrEqual(geometry.right);
  expect((await frame.boundingBox())!.width).toBeCloseTo(256, 1);
  await frame.evaluate((node) => {
    node.dataset.testInstance = 'original';
  });
  await expect(
    preview(page).getByText('Oripel', { exact: true }),
  ).toBeVisible();
  await expect(preview(page).getByText('书签', { exact: true })).toBeVisible();
  await expect(previewSettingsIcon(page)).toBeVisible();
  await expect(previewSettingsIcon(page)).toHaveJSProperty('tagName', 'SPAN');
  const categoriesScroll = manager(page).getByRole('region', {
    name: '分类管理内容',
    exact: true,
  });
  const before = await frame.boundingBox();
  await categoriesScroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  expect(
    await categoriesScroll.evaluate((node) => node.scrollTop),
  ).toBeGreaterThan(100);
  expect(await frame.boundingBox()).toEqual(before);
  await categoriesScroll.evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: `${output}/categories-dark.png` });

  await manager(page)
    .getByRole('tab', { name: '网站管理', exact: true })
    .click();
  await choose(page, '设计');
  await expect(
    preview(page).getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await expect(preview(page).getByText('Figma', { exact: true })).toBeVisible();
  await preview(page).getByRole('tab', { name: '工作', exact: true }).click();
  await expect(
    manager(page)
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    preview(page).getByText('GitHub', { exact: true }),
  ).toBeVisible();
  await manager(page)
    .getByRole('tab', { name: '分类管理', exact: true })
    .click();
  await preview(page).getByRole('tab', { name: '设计', exact: true }).click();
  await expect(
    manager(page).getByRole('tab', { name: '网站管理', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await expect(
    manager(page)
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '设计', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await choose(page, '工作');
  const websitesScroll = manager(page).getByRole('region', {
    name: '网站管理内容',
    exact: true,
  });
  // Motion's layoutScroll carrier must be the actual Radix scroll viewport.
  await expect(websitesScroll).toHaveAttribute(
    'data-slot',
    'scroll-area-viewport',
  );
  await expect(websitesScroll).toHaveClass(/website-manager/);
  await websitesScroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  expect(
    await websitesScroll.evaluate((node) => node.scrollTop),
  ).toBeGreaterThan(100);
  expect(await frame.boundingBox()).toEqual(before);
  await websitesScroll.evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: `${output}/websites-dark.png` });
  const url = page.url();
  await preview(page).getByText('GitHub', { exact: true }).click();
  await previewSettingsIcon(page).click();
  await preview(page).getByText('Oripel', { exact: true }).click();
  await expect(preview(page).locator('a[href]')).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(context.pages()).toHaveLength(1);
  await expect(primaryIsland(page)).toHaveAttribute('data-expanded', 'true');

  await manager(page)
    .getByRole('tab', { name: '分类管理', exact: true })
    .click();
  await manager(page)
    .getByRole('button', { name: '新增分类', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('预览资料');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    preview(page).getByRole('tab', { name: '预览资料', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await expect(
    preview(page).getByText('该分类还没有网站。', { exact: true }),
  ).toBeVisible();
  await manager(page)
    .getByRole('button', { name: '重命名分类 预览资料', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('资料与参考');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    preview(page).getByRole('tab', { name: '资料与参考', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await manager(page)
    .getByRole('tab', { name: '网站管理', exact: true })
    .click();
  await manager(page)
    .getByRole('button', { name: '新增网站', exact: true })
    .click();
  await page.getByLabel('网站名称', { exact: true }).fill('预览示例');
  await page
    .getByLabel('网站网址', { exact: true })
    .fill('https://example.com/docs?view=test');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    preview(page).getByText('预览示例', { exact: true }),
  ).toBeVisible();
  await manager(page)
    .getByRole('button', { name: '编辑网站 预览示例', exact: true })
    .click();
  await page.getByLabel('网站名称', { exact: true }).fill('已编辑的示例');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    preview(page).getByText('已编辑的示例', { exact: true }),
  ).toBeVisible();
  await manager(page)
    .getByRole('button', { name: '删除网站 已编辑的示例', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(
    preview(page).getByText('已编辑的示例', { exact: true }),
  ).toHaveCount(0);
  await manager(page)
    .getByRole('tab', { name: '分类管理', exact: true })
    .click();
  await manager(page)
    .getByRole('button', { name: '删除分类 资料与参考', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(
    preview(page).getByRole('tab', { name: '资料与参考', exact: true }),
  ).toHaveCount(0);
  await expect(
    preview(page).getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('data-state', 'active');
  await manager(page)
    .getByRole('button', { name: '删除分类 工作', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: '确认删除', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await preview(page).getByRole('tab', { name: '工作', exact: true }).click();
  await manager(page)
    .getByRole('button', { name: '调整 Notion 顺序', exact: true })
    .focus();
  await page.keyboard.press('ArrowUp');
  await expect(
    preview(page)
      .getByRole('tabpanel', { name: '工作', exact: true })
      .locator('[data-slot=sidebar-menu-button]')
      .first()
      .locator('> span:last-child'),
  ).toHaveText('Notion');

  await selectPage(page, '主题与布局');
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await selectPage(page, '网站与分类');
  await expect(frame).toHaveAttribute('data-test-instance', 'original');
  await page.screenshot({ path: `${output}/websites-light.png` });
  const duplicates = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((n) => n.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(duplicates).toEqual([]);
  expect(
    await manager(page).evaluate(
      (node) => node.scrollWidth <= node.clientWidth,
    ),
  ).toBe(true);
  await returnHome(page);
  await expect(
    page
      .getByRole('tabpanel', { name: '工作', exact: true })
      .getByRole('link')
      .first()
      .locator('> span:last-child'),
  ).toHaveText('Notion');
  await expect(
    page.getByRole('tab', { name: '待整理分类 1', exact: true }),
  ).toHaveCount(0);
  await enterSettings(page);
  await expect(frame).toHaveAttribute('data-test-instance', 'original');
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(frame).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
