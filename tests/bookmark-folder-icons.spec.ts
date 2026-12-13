import { expect, test } from './app-test';
import { PREFERENCES_KEY } from '../packages/core/src/preferences';
import { enterSettings, returnHome, waitForSettings } from './settings-helpers';

test('Bookmark folder custom icons sync across settings and sidebar, avoid unnecessary rename, and clean up on delete', async ({
  page,
}) => {
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const helper = `
const __bmTree = [{
  id: '0',
  title: '',
  children: [{
    id: 'bar',
    parentId: '0',
    title: '书签栏',
    folderType: 'bookmarks-bar',
    children: [{
      id: 'work',
      parentId: 'bar',
      title: '工作',
      children: [{ id: 's1', parentId: 'work', title: 'Example', url: 'https://example.com/' }],
    }],
  }],
}];
let __nextBmId = 100;
const __bmCalls = [];
window.__bmCalls = __bmCalls;
const __bmListeners = new Set();
function __findNode(id, list = __bmTree) {
  for (const item of list) {
    if (item.id === id) return item;
    if (item.children) {
      const hit = __findNode(id, item.children);
      if (hit) return hit;
    }
  }
  return null;
}
function __removeNode(id, list = __bmTree) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      list.splice(i, 1);
      return true;
    }
    if (list[i].children && __removeNode(id, list[i].children)) return true;
  }
  return false;
}
const __bmSource = {
  kind: 'extension',
  getScope: async () => 'test-scope',
  hasPermission: async () => true,
  requestPermission: async () => true,
  getTree: async () => structuredClone(__bmTree),
  onChange: (fn) => { __bmListeners.add(fn); return () => __bmListeners.delete(fn); },
  onPermissionChange: () => () => {},
  writer: {
    create: async (details) => {
      __bmCalls.push({ type: 'create', details });
      const parent = __findNode(details.parentId);
      const id = 'bm-' + (++__nextBmId);
      const node = details.url
        ? { id, parentId: details.parentId, title: details.title, url: details.url }
        : { id, parentId: details.parentId, title: details.title, children: [] };
      parent.children.push(node);
      for (const fn of __bmListeners) fn();
      return { id };
    },
    update: async (id, fields) => {
      __bmCalls.push({ type: 'update', id, fields });
      const node = __findNode(id);
      if (node && typeof fields.title === 'string') node.title = fields.title;
      for (const fn of __bmListeners) fn();
    },
    move: async () => {},
    remove: async (id) => {
      __bmCalls.push({ type: 'remove', id });
      __removeNode(id);
      for (const fn of __bmListeners) fn();
    },
    removeTree: async (id) => {
      __bmCalls.push({ type: 'removeTree', id });
      __removeNode(id);
      for (const fn of __bmListeners) fn();
    },
  },
};
`;
    await route.fulfill({
      response,
      body:
        helper +
        text.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, bookmarkSource: __bmSource`,
        ),
    });
  });

  await page.goto('/');
  await enterSettings(page);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '书签', exact: true })
    .click();

  const manager = page.locator('.bookmark-management');
  await manager.getByRole('button', { name: '新增文件夹' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名称', { exact: true }).fill('研发');
  await dialog.getByRole('button', { name: '更换图标', exact: true }).click();
  const iconDialog = page.getByRole('dialog', { name: '选择文件夹图标' });
  await expect(iconDialog).toBeVisible();
  await expect(iconDialog.getByRole('tab')).toHaveCount(0);
  await iconDialog.getByPlaceholder('搜索图标名称或关键词…').fill('code');
  await iconDialog.getByRole('button', { name: '选择 代码' }).click();
  await expect(
    dialog.locator('[aria-label="当前图标预览"] [data-folder-icon="code"]'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();

  // Settings tree shows the custom icon
  const newFolderRow = manager.locator('[data-folder="bm-101"]');
  await expect(newFolderRow.locator('[data-folder-icon="code"]')).toBeVisible();

  // Sidebar also shows the custom icon
  await returnHome(page);
  const sidebar = page.getByRole('complementary');
  const sidebarBar = sidebar.getByRole('button', {
    name: '书签栏',
    exact: true,
  });
  if ((await sidebarBar.getAttribute('aria-expanded')) !== 'true')
    await sidebarBar.click();
  await expect(
    sidebar.locator('[data-folder="bm-101"] [data-folder-icon="code"]'),
  ).toBeVisible();

  // Edit folder: change icon only, verify native update is NOT called
  await enterSettings(page);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '书签', exact: true })
    .click();
  const callsBeforeIconEdit = await page.evaluate(
    () => (window as unknown as { __bmCalls: unknown[] }).__bmCalls.length,
  );
  await newFolderRow.getByRole('button', { name: '更多操作 研发' }).click();
  await page.getByRole('menuitem', { name: '编辑' }).click();
  await dialog.getByRole('button', { name: '更换图标', exact: true }).click();
  const editIconDialog = page.getByRole('dialog', { name: '选择文件夹图标' });
  await editIconDialog
    .getByPlaceholder('搜索图标名称或关键词…')
    .fill('sparkles');
  await editIconDialog.getByRole('button', { name: /选择/ }).first().click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();

  await expect(
    newFolderRow.locator('[data-folder-icon="sparkles"]'),
  ).toBeVisible();
  const callsAfterIconEdit = await page.evaluate(
    () => (window as unknown as { __bmCalls: unknown[] }).__bmCalls.length,
  );
  expect(callsAfterIconEdit).toBe(callsBeforeIconEdit);

  // Restore default icon
  await newFolderRow.getByRole('button', { name: '更多操作 研发' }).click();
  await page.getByRole('menuitem', { name: '编辑' }).click();
  await dialog.getByRole('button', { name: '恢复默认', exact: true }).click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    newFolderRow.locator('[data-folder-icon="sparkles"]'),
  ).toHaveCount(0);

  // Set custom icon again, then delete folder and verify preference cleanup
  await newFolderRow.getByRole('button', { name: '更多操作 研发' }).click();
  await page.getByRole('menuitem', { name: '编辑' }).click();
  await dialog.getByRole('button', { name: '更换图标', exact: true }).click();
  await page
    .getByRole('dialog', { name: '选择文件夹图标' })
    .getByPlaceholder('搜索图标名称或关键词…')
    .fill('terminal');
  await page
    .getByRole('dialog', { name: '选择文件夹图标' })
    .getByRole('button', { name: '选择 终端' })
    .click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();

  await newFolderRow.getByRole('button', { name: '更多操作 研发' }).click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(newFolderRow).toHaveCount(0);

  const storedIcons = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw).bookmarkFolderIcons : undefined;
  }, PREFERENCES_KEY);
  expect(storedIcons?.['test-scope:bm-101']).toBeUndefined();
});

test('Bookmark folder icon picker fits 480px viewport and uses English copy in English mode', async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 2,
        onboardingCompleted: true,
        language: 'en',
      }),
    );
  }, PREFERENCES_KEY);
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const helper = `
const __bmSource = {
  kind: 'extension',
  getScope: async () => 'en-scope',
  hasPermission: async () => true,
  requestPermission: async () => true,
  getTree: async () => [{
    id: '0',
    title: '',
    children: [{ id: 'bar', parentId: '0', title: 'Bookmarks Bar', folderType: 'bookmarks-bar', children: [] }],
  }],
  onChange: () => () => {},
  onPermissionChange: () => () => {},
  writer: { create: async () => ({ id: 'x' }), update: async () => {}, move: async () => {}, remove: async () => {}, removeTree: async () => {} },
};
`;
    await route.fulfill({
      response,
      body:
        helper +
        text.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, bookmarkSource: __bmSource`,
        ),
    });
  });

  await page.goto('/');
  const openSidebar = page.getByRole('button', {
    name: 'Open resource navigation',
  });
  if (await openSidebar.isVisible()) await openSidebar.click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await waitForSettings(page, true);
  const navToggle = page.getByRole('button', {
    name: 'Open settings navigation',
    exact: true,
  });
  if (await navToggle.isVisible()) await navToggle.click();
  await page
    .getByRole('navigation', { name: 'Settings navigation' })
    .getByRole('button', { name: 'Bookmarks', exact: true })
    .click();
  await page.getByRole('button', { name: 'New folder' }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'Change icon', exact: true })
    .click();
  const iconDialog = page.getByRole('dialog', { name: 'Choose folder icon' });
  await expect(iconDialog).toBeVisible();
  const box = (await iconDialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(480);
  const dialogText = await iconDialog.innerText();
  expect(dialogText).not.toMatch(/[\u4e00-\u9fff]/u);
});
