import { test, expect } from './app-test';
import { aiBookmarkFixture } from './ai-bookmark-fixture';
import {
  bookmarkLinks,
  convertBookmarks,
  findOripelWorkspaceFolder,
  setupOripelBookmarkWorkspace,
  visibleSidebarBookmarks,
} from '../packages/core/src/bookmarks';
import { buildBookmarkContext } from '../packages/core/src/ai-discussion';
import { compileDraft } from '../packages/core/src/ai-plan';
import { parseAiIntent } from '../packages/core/src/ai';
import { favoriteCatalog } from '../packages/core/src/favorite-catalog';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
} from '../packages/core/src/preferences';
import { enterSettings, returnHome } from './settings-helpers';

test('Oripel workspace projects and copies bookmark trees without changing the originals', async () => {
  const fixture = aiBookmarkFixture();
  const root = fixture.tree[0]!;
  root.children!.push({
    id: '2',
    parentId: root.id,
    title: 'Other Bookmarks',
    children: [],
  });
  const original = structuredClone(root.children![0]!);
  const native = convertBookmarks(fixture.tree);
  expect(visibleSidebarBookmarks(native).map((node) => node.id)).toEqual([
    'bar',
  ]);
  expect(visibleSidebarBookmarks(native, 'oripel', 'missing')).toEqual(
    visibleSidebarBookmarks(native),
  );

  const result = await setupOripelBookmarkWorkspace(
    fixture.source.writer!,
    native,
    { copyExisting: true },
  );
  expect(fixture.find(result.folderId)).toMatchObject({
    title: 'Oripel',
    parentId: '2',
  });
  expect(root.children![0]).toEqual(original);
  expect(result).toMatchObject({ copiedBookmarks: 4, copiedFolders: 2 });
  expect(fixture.calls.every(({ type }) => type === 'create')).toBe(true);

  const updated = convertBookmarks(fixture.tree);
  expect(findOripelWorkspaceFolder(updated, 'imported-old-id')?.id).toBe(
    result.folderId,
  );
  const projected = visibleSidebarBookmarks(
    updated,
    'oripel',
    'imported-old-id',
  );
  expect(projected.map((node) => node.name)).toEqual(['工作', '受保护']);
  expect(bookmarkLinks(projected).map((node) => node.url)).toEqual(
    bookmarkLinks(native).map((node) => node.url),
  );
  const calls = fixture.calls.length;
  expect(
    await setupOripelBookmarkWorkspace(fixture.source.writer!, updated, {
      copyExisting: true,
    }),
  ).toEqual({
    folderId: result.folderId,
    copiedBookmarks: 0,
    copiedFolders: 0,
  });
  expect(fixture.calls).toHaveLength(calls);

  const { json } = buildBookmarkContext(updated, result.folderId);
  expect(JSON.parse(json)).toMatchObject({
    workspace: 'Oripel',
    folders: expect.arrayContaining([
      expect.objectContaining({
        path: 'Other Bookmarks / Oripel / 工作',
        editable: true,
      }),
    ]),
  });
  expect(JSON.parse(json).bookmarks).toHaveLength(4);
  const intent = parseAiIntent({
    action: 'create_bookmark_folder',
    name: '生活',
  });
  const compiled = compileDraft(
    {
      status: 'complete',
      steps: [{ key: 's1', intent, dependsOn: [] }],
      missing: [],
      unhandled: [],
    },
    {
      navigation: DEFAULT_PREFERENCES.navigation,
      bookmarks: updated,
      ready: true,
      bookmarkWorkspaceId: result.folderId,
    },
    new Set(),
  );
  expect(compiled.plan?.bookmark?.command).toEqual({
    type: 'create',
    parentId: result.folderId,
    title: '生活',
  });

  const stored = parsePreferences(
    JSON.stringify({
      schemaVersion: 2,
      bookmarkWorkspace: 'oripel',
      bookmarkWorkspaceFolderId: 'local-id',
    }),
  );
  expect(stored).toMatchObject({
    bookmarkWorkspace: 'oripel',
    bookmarkWorkspaceFolderId: 'local-id',
  });
  expect(parsePreferences('{}').bookmarkWorkspace).toBe('native');
  const expected = ['github', 'notion', 'youtube'].map((id) => ({
    type: 'brand',
    id,
  }));
  expect(
    favoriteCatalog(DEFAULT_PREFERENCES.navigation).sites.map(
      (site) => site.logo,
    ),
  ).toEqual(expected);
  const existing = favoriteCatalog(DEFAULT_PREFERENCES.navigation);
  const savedCatalog = {
    ...existing,
    sites: [{ ...existing.sites[0]!, logo: { type: 'default' as const } }],
  };
  expect(
    favoriteCatalog({
      ...DEFAULT_PREFERENCES.navigation,
      catalog: savedCatalog,
    }).sites[0]?.logo,
  ).toEqual({ type: 'default' });
});

test('First bookmark grant enables the workspace and website management tabs have spacing', async ({
  page,
}) => {
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({
      response,
      body:
        `import { aiBookmarkFixture } from '/@fs/root/fff-start/tests/ai-bookmark-fixture.ts';
import { exportBackup, inspectBackup, restoreBackup } from '/@fs/root/fff-start/packages/core/src/backup.ts';
import { openZip } from '/@fs/root/fff-start/packages/core/src/backup-zip.ts';
import { readPreferenceBackupState, refreshPreferences, updatePreferences } from '/@fs/root/fff-start/packages/ui/src/lib/use-preferences.ts';
window.roundTripWorkspace = async () => {
  const { blob } = await exportBackup(readPreferenceBackupState);
  await inspectBackup(blob);
  const zip = await openZip(blob);
  const portable = JSON.parse(await (await zip.read('preferences.json', 'application/json')).text());
  updatePreferences({ bookmarkWorkspace: 'native' });
  await restoreBackup(blob, { readState: readPreferenceBackupState });
  refreshPreferences();
  return portable;
};
const fixture = aiBookmarkFixture();
fixture.tree[0].children.push({id:'2', parentId:'root', title:'其他书签', children:[]});
let authorized = false;
fixture.source.hasPermission = async () => authorized;
fixture.source.requestPermission = async () => (authorized = true);
window.workspaceTest = fixture;
` +
        source.replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, bookmarkSource: fixture.source`,
        ),
    });
  });
  await page.goto('/');
  const sidebar = page.getByRole('region', { name: '书签文件夹', exact: true });
  await sidebar.getByRole('button', { name: '授权读取书签' }).click();
  const guide = page.getByRole('dialog', { name: 'Oripel 专属书签空间' });
  await expect(guide.getByRole('checkbox')).toBeChecked();
  await guide
    .getByRole('button', { name: '启用 Oripel 专属书签空间（推荐）' })
    .click();
  await expect(guide).toBeHidden();
  await expect(
    sidebar.getByRole('button', { name: '工作', exact: true }),
  ).toBeVisible();
  await expect(
    sidebar.locator('[data-folder="bar"], [data-folder="2"]'),
  ).toHaveCount(0);
  const preferences = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
  expect(preferences).toMatchObject({
    bookmarkWorkspace: 'oripel',
    bookmarkWorkspaceDismissed: true,
  });
  const data = await page.evaluate((id) => {
    const { find, calls } = (
      window as unknown as {
        workspaceTest: ReturnType<typeof aiBookmarkFixture>;
      }
    ).workspaceTest;
    return {
      originals: find('work').children,
      copied: find(id).children,
      calls,
    };
  }, preferences.bookmarkWorkspaceFolderId as string);
  expect(data.originals).toHaveLength(3);
  expect(data.copied?.map((node) => node.title)).toEqual(['工作', '受保护']);
  expect(data.calls.every(({ type }) => type === 'create')).toBe(true);

  const portable = await page.evaluate(() =>
    (
      window as unknown as {
        roundTripWorkspace(): Promise<Record<string, unknown>>;
      }
    ).roundTripWorkspace(),
  );
  expect(portable.bookmarkWorkspace).toBe('oripel');
  expect(portable.bookmarkWorkspaceFolderId).toBeUndefined();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!),
      PREFERENCES_KEY,
    ),
  ).toMatchObject({
    bookmarkWorkspace: 'oripel',
    bookmarkWorkspaceFolderId: preferences.bookmarkWorkspaceFolderId,
  });

  await enterSettings(page);
  const nav = page.getByRole('navigation', { name: '设置导航' });
  await nav.getByRole('button', { name: '书签', exact: true }).click();
  const showNative = page.getByRole('button', { name: '查看全部原生书签' });
  await expect(showNative).toBeVisible();
  const manager = page.locator('.bookmark-management');
  await expect(
    manager.locator('[data-folder="bar"], [data-folder="2"]'),
  ).toHaveCount(0);
  await manager.getByRole('button', { name: '新增文件夹' }).click();
  const create = page.getByRole('dialog');
  await create.getByLabel('名称', { exact: true }).fill('生活');
  await create.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    manager.getByRole('button', { name: '生活', exact: true }),
  ).toBeVisible();
  await showNative.click();
  await expect(
    page.locator('.bookmark-management [data-folder="bar"]'),
  ).toBeVisible();
  await expect(
    page.locator('.bookmark-management [data-folder="2"]'),
  ).toBeVisible();
  await expect(guide).toBeHidden();
  await nav.getByRole('button', { name: '网站与分类', exact: true }).click();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  const tabs = page.getByRole('tablist', { name: '管理分类', exact: true });
  const list = page.getByRole('list', { name: '网站列表', exact: true });
  await expect(tabs).toBeVisible();
  await expect(list).toBeVisible();
  for (const brand of ['github', 'notion', 'youtube']) {
    await expect(
      list.locator(`[data-website-logo="brand:${brand}"]`),
    ).toBeVisible();
  }
  const tabsBox = (await tabs.boundingBox())!;
  const listBox = (await list.boundingBox())!;
  expect(listBox.y - tabsBox.y - tabsBox.height).toBeGreaterThanOrEqual(11);
  await returnHome(page);
  await expect(sidebar.locator('[data-folder="bar"]')).toBeVisible();
  await expect(guide).toBeHidden();
});

test('Bookmark drag and sort preserve the management tree and restore row focus', async ({
  page,
}) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        `import { aiBookmarkFixture } from '/@fs/root/fff-start/tests/ai-bookmark-fixture.ts';\n` +
        (await response.text()).replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          (match) => `${match}, bookmarkSource: aiBookmarkFixture().source`,
        ),
    });
  });
  await page.goto('/');
  await enterSettings(page);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '书签', exact: true })
    .click();
  const tree = page.getByRole('list', { name: '书签管理树' });
  await tree.getByRole('button', { name: '书签工具栏', exact: true }).click();
  await tree.getByRole('button', { name: '工作', exact: true }).click();
  const work = tree.locator('[data-folder="work"]');
  const rows = work.locator('[data-bookmark-id]');
  const order = () =>
    rows.evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-bookmark-id')),
    );
  await expect.poll(order).toEqual(['github', 'audit', 'empty-title']);
  const drag = work.getByRole('button', { name: '拖动 保持不变' });
  const target = work.locator('[data-bookmark-drop="github"]');
  await drag.scrollIntoViewIfNeeded();
  const from = (await drag.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 5, { steps: 12 });
  await expect(target).toHaveAttribute('data-drop-edge', 'before');
  await page.mouse.up();
  await expect(tree).toBeVisible();
  await expect.poll(order).toEqual(['audit', 'github', 'empty-title']);
  await expect(drag).toBeFocused();

  const down = work.getByRole('button', { name: '下移 保持不变' });
  await down.click();
  await expect.poll(order).toEqual(['github', 'audit', 'empty-title']);
  await expect(tree).toBeVisible();
  await expect(down).toBeFocused();
  expect(errors).toEqual([]);
});

test('480px bookmark management keeps both creation controls aligned without horizontal overflow', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 480, height: 820 });
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        "import { aiBookmarkFixture } from '/@fs/root/fff-start/tests/ai-bookmark-fixture.ts';\n" +
        (await response.text()).replace(
          /suggestionTransport:\s*["']same-origin["']/u,
          '$&, bookmarkSource: aiBookmarkFixture().source',
        ),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await enterSettings(page);
  await page.getByRole('button', { name: '打开设置导航', exact: true }).click();
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '书签', exact: true })
    .click();
  const toolbar = page.locator('.bookmark-management .management-toolbar');
  const folder = toolbar.getByRole('button', {
    name: '新增文件夹',
    exact: true,
  });
  const bookmark = toolbar.getByRole('button', {
    name: '新增书签',
    exact: true,
  });
  await expect(folder).toBeEnabled();
  await expect(bookmark).toBeEnabled();
  const bounds = (await toolbar.boundingBox())!;
  const a = (await folder.boundingBox())!;
  const b = (await bookmark.boundingBox())!;
  expect(a.y).toBeCloseTo(b.y, 0);
  expect(b.x - (a.x + a.width)).toBeGreaterThanOrEqual(8);
  expect(b.x + b.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  expect(
    await toolbar.evaluate((node) => node.scrollWidth),
  ).toBeLessThanOrEqual(Math.ceil(bounds.width));
  await folder.click();
  await expect(
    page.getByRole('dialog', { name: '新增文件夹', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await bookmark.click();
  await expect(
    page.getByRole('dialog', { name: '新增书签', exact: true }),
  ).toBeVisible();
});
