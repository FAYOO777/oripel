import { test as base, expect, type Page } from './app-test';
import { mkdir } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { compactNavigation } from './navigation-fixture';
import { enterSettings } from './settings-helpers';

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
const longName = '一个用于确认窄列截断与按钮位置的空分类名称';
const catalog = {
  categories: [
    ...compactNavigation.categories,
    { id: 'empty', name: longName, order: 3 },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: `extra-${i}`,
      name: `待整理 ${i + 1}`,
      order: i + 4,
    })),
  ],
  sites: compactNavigation.sites,
};
const manager = (page: Page) => page.locator('.website-management');
const list = (page: Page) =>
  manager(page).getByRole('list', { name: '分类列表', exact: true });
const preview = (page: Page) =>
  page.getByRole('complementary', { name: '导航岛预览', exact: true });
const ids = (page: Page) =>
  list(page)
    .locator(':scope > li')
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-category-id')),
    );
const saved = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
async function selectPage(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name, exact: true })
    .click();
}
async function beginDrag(page: Page, name: string, before: string) {
  const handle = manager(page).getByRole('button', {
    name: `调整分类 ${name} 顺序`,
    exact: true,
  });
  const from = (await handle.boundingBox())!;
  const to = (await list(page)
    .locator(`[data-category-id="${before}"]`)
    .boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + 2, { steps: 20 });
}

test('category handles reorder shared data, preserve selection and cancel interrupted drafts', async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(5000);
  await mkdir('.output/category-order', { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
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
          categoryOrder: [
            ...catalog.categories.map((item) => item.id),
            'future-category',
          ],
          catalog,
        },
      },
    },
  );
  await page.goto('/');
  await enterSettings(page);
  await selectPage(page, '网站与分类');
  const frame = preview(page).locator('.management-navigation-island');
  await expect(frame).toBeVisible();
  await frame.evaluate((node) => {
    node.dataset.testInstance = 'persistent';
  });
  const original = (await saved(page)).navigation;
  const initial = await ids(page);
  await expect(
    preview(page).getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const scroll = manager(page).getByRole('region', {
    name: '分类管理内容',
    exact: true,
  });
  await expect(scroll).toHaveAttribute('data-slot', 'scroll-area-viewport');

  await beginDrag(page, '设计', 'work');
  await expect.poll(async () => (await ids(page))[0]).toBe('design');
  expect((await saved(page)).navigation.categoryOrder).toEqual(
    original.categoryOrder,
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await saved(page)).navigation.categoryOrder[0])
    .toBe('design');
  await expect(
    preview(page).locator('[data-category]').first(),
  ).toHaveAttribute('data-category', 'design');
  await expect(
    preview(page).getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    list(page)
      .locator(':scope > li')
      .first()
      .getByLabel('排序 1', { exact: true }),
  ).toHaveText('01');

  const workHandle = manager(page).getByRole('button', {
    name: '调整分类 工作 顺序',
    exact: true,
  });
  await workHandle.focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await ids(page))[0]).toBe('work');
  await expect(workHandle).toBeFocused();
  const emptyHandle = manager(page).getByRole('button', {
    name: `调整分类 ${longName} 顺序`,
    exact: true,
  });
  await emptyHandle.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await ids(page))[0]).toBe('empty');
  await expect(emptyHandle).toBeFocused();
  await expect(emptyHandle).toBeInViewport();
  await expect(
    preview(page).locator('[data-category]').first(),
  ).toHaveAttribute('data-category', 'empty');
  await expect(
    preview(page).getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const committed = (await saved(page)).navigation.categoryOrder;
  expect(committed).toContain('future-category');
  expect((await saved(page)).navigation).toEqual({
    ...original,
    categoryOrder: committed,
  });

  const dailyRow = list(page).locator('[data-category-id=daily]');
  // The preceding keyboard reorders can still be animating this row.
  await expect(dailyRow).toHaveCSS('transform', 'none');
  const previousY = (await dailyRow.boundingBox())!.y;
  await beginDrag(page, '日常', 'empty');
  await expect.poll(async () => (await ids(page))[0]).toBe('daily');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect
    .poll(() => ids(page))
    .toEqual(['empty', 'work', 'design', 'daily', ...initial.slice(4)]);
  expect((await saved(page)).navigation.categoryOrder).toEqual(committed);
  await expect
    .poll(async () => Math.abs((await dailyRow.boundingBox())!.y - previousY))
    .toBeLessThan(1);

  await beginDrag(page, '设计', 'empty');
  await expect.poll(async () => (await ids(page))[0]).toBe('design');
  await manager(page)
    .getByRole('tab', { name: '网站管理', exact: true })
    .press('Enter');
  await page.mouse.up();
  await expect(
    manager(page)
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  expect((await saved(page)).navigation.categoryOrder).toEqual(committed);
  await manager(page)
    .getByRole('tab', { name: '分类管理', exact: true })
    .click();
  await expect.poll(async () => (await ids(page))[0]).toBe('empty');

  await beginDrag(page, '设计', 'empty');
  await expect.poll(async () => (await ids(page))[0]).toBe('design');
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '主题与布局', exact: true })
    .press('Enter');
  await page.mouse.up();
  await selectPage(page, '网站与分类');
  await expect.poll(async () => (await ids(page))[0]).toBe('empty');
  expect((await saved(page)).navigation.categoryOrder).toEqual(committed);
  await expect(frame).toHaveAttribute('data-test-instance', 'persistent');

  await page.reload();
  await expect(
    page.getByRole('tab', { name: '工作', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('tab', { name: longName, exact: true }),
  ).toHaveCount(0);
  await enterSettings(page);
  await selectPage(page, '网站与分类');
  await expect.poll(async () => (await ids(page))[0]).toBe('empty');
  await manager(page)
    .getByRole('button', { name: `重命名分类 ${longName}`, exact: true })
    .click();
  await page
    .getByLabel('分类名称', { exact: true })
    .fill(`${longName}（已改名）`);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    preview(page).getByRole('tab', {
      name: `${longName}（已改名）`,
      exact: true,
    }),
  ).toHaveAttribute('aria-selected', 'true');
  await manager(page)
    .getByRole('button', { name: '删除分类 工作', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: '确认删除', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await manager(page)
    .getByRole('button', { name: '删除分类 待整理 1', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(list(page).locator('[data-category-id=extra-0]')).toHaveCount(0);

  // A keyboard move below the fold keeps the same handle visible and focused.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const lastHandle = manager(page).getByRole('button', {
    name: '调整分类 待整理 12 顺序',
    exact: true,
  });
  await lastHandle.scrollIntoViewIfNeeded();
  await lastHandle.focus();
  await page.keyboard.press('ArrowUp');
  await expect(lastHandle).toBeFocused();
  await expect(lastHandle).toBeInViewport();
  await scroll.evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  const fits = await list(page).evaluate((node) => {
    const viewport = node.closest<HTMLElement>(
      '[data-slot=scroll-area-viewport]',
    )!;
    const visible = viewport.getBoundingClientRect();
    const style = getComputedStyle(viewport);
    const left = visible.left + parseFloat(style.paddingLeft);
    const right = visible.right - parseFloat(style.paddingRight);
    return (
      viewport.scrollWidth <= viewport.clientWidth &&
      [...node.children].every((row) => {
        const bounds = row.getBoundingClientRect();
        const buttons = [...row.querySelectorAll('button')].map((button) =>
          button.getBoundingClientRect(),
        );
        const title = row.querySelector('p')!.getBoundingClientRect();
        return (
          bounds.left >= left - 1 &&
          bounds.right <= right + 1 &&
          row.scrollWidth <= row.clientWidth &&
          title.width > 24 &&
          buttons.every((r) => r.left >= left - 1 && r.right <= right + 1) &&
          title.right <= buttons[1]!.left + 1
        );
      })
    );
  });
  expect(fits).toBe(true);
  await page.screenshot({
    path: '.output/category-order/category-management.png',
  });
});
