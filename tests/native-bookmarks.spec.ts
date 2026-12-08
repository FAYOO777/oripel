import { test, expect } from './app-test';
import { useBookmarkFixture } from './navigation-fixture';
import {
  bookmarkFolderKey,
  bookmarkLinks,
  bookmarkRoots,
  canOpenBookmark,
  convertBookmarks,
  createBookmarkStore,
  type BookmarkSource,
  type NativeBookmark,
} from '../packages/core/src/bookmarks';
import { getSearchSuggestions } from '../packages/core/src/search';

const tree: NativeBookmark[] = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        parentId: '0',
        title: '书签工具栏',
        unmodifiable: 'managed',
        children: [
          {
            id: '11',
            parentId: '1',
            index: 0,
            title: '第一条',
            url: 'https://example.com/same',
          },
          {
            id: '12',
            parentId: '1',
            index: 1,
            title: '嵌套',
            children: [
              {
                id: '121',
                parentId: '12',
                title: '本地文件',
                url: 'file:///tmp/test.txt',
              },
            ],
          },
          {
            id: '13',
            parentId: '1',
            index: 2,
            title: '重复网址',
            url: 'https://example.com/same',
          },
          { id: '14', parentId: '1', index: 3, title: '', type: 'separator' },
          {
            id: '15',
            parentId: '1',
            title: '书签脚本',
            url: 'javascript:alert(1)',
          },
        ],
      },
    ],
  },
];

function fixture() {
  let allowed = false;
  let data = tree;
  let changes = () => {};
  let permissions: (allowed: boolean) => void = () => {};
  let reads = 0;
  let requests = 0;
  let invalidated = false;
  let read: (() => Promise<NativeBookmark[]>) | null = null;
  const source: BookmarkSource = {
    kind: 'extension',
    getScope: async () => 'test-profile',
    hasPermission: async () => allowed,
    requestPermission: async () => {
      requests++;
      allowed = true;
      return true;
    },
    getTree: async () => {
      reads++;
      return read ? read() : data;
    },
    onChange: (listener) => {
      changes = listener;
      return () => {
        changes = () => {};
        if (invalidated) throw new Error('Revoked event handle');
      };
    },
    onPermissionChange: (listener) => {
      permissions = listener;
      return () => {
        permissions = () => {};
      };
    },
  };
  return {
    store: createBookmarkStore(source),
    invalidateHandles() {
      invalidated = true;
    },
    allow(value: boolean) {
      allowed = value;
      permissions(value);
    },
    change(value: NativeBookmark[]) {
      data = value;
      changes();
    },
    defer(value: (() => Promise<NativeBookmark[]>) | null) {
      read = value;
    },
    reads: () => reads,
    requests: () => requests,
  };
}

test('native conversion retains IDs, mixed order, duplicate URLs, roots, special URLs and protected metadata', () => {
  const converted = convertBookmarks(tree);
  const roots = bookmarkRoots(converted);
  expect(roots.map((node) => node.id)).toEqual(['1']);
  const folder = roots[0]!;
  expect(
    folder.kind === 'folder' && folder.children.map((node) => node.id),
  ).toEqual(['11', '12', '13', '14', '15']);
  expect(folder.unmodifiable).toBe('managed');
  expect(bookmarkLinks(converted).map((node) => node.id)).toEqual([
    '11',
    '121',
    '13',
    '15',
  ]);
  expect(
    bookmarkLinks(converted).filter(
      (node) => node.url === 'https://example.com/same',
    ),
  ).toHaveLength(2);
  expect(canOpenBookmark('file:///tmp/test.txt')).toBe(true);
  expect(canOpenBookmark('about:preferences')).toBe(true);
  expect(canOpenBookmark('javascript:alert(1)')).toBe(false);
  expect(canOpenBookmark('place:folder=BOOKMARKS_MENU')).toBe(false);
  const first = getSearchSuggestions('第一条', {
    favorites: [],
    bookmarks: converted,
  })[0]?.items[0];
  expect(first?.id).toBe('bookmark-11');
  const updated = structuredClone(tree);
  updated[0]!.children![0]!.children![0]!.url = 'https://example.com/new';
  expect(
    getSearchSuggestions('第一条', {
      favorites: [],
      bookmarks: convertBookmarks(updated),
    })[0]?.items[0]?.id,
  ).toBe(first?.id);
  expect(
    getSearchSuggestions('书签脚本', { favorites: [], bookmarks: converted }),
  ).toEqual([]);
  expect(bookmarkFolderKey('profile-A', '1')).not.toBe(
    bookmarkFolderKey('profile-B', '1'),
  );
});

test('optional permission gates every read; event bursts sync, revocation clears data, cleanup detaches listeners', async () => {
  const f = fixture();
  const stop = f.store.start();
  await expect.poll(() => f.store.getSnapshot().status).toBe('permission');
  expect(f.reads()).toBe(0);
  expect(f.requests()).toBe(0);
  f.store.requestPermission();
  expect(f.requests()).toBe(1); // Called synchronously inside user activation.
  await expect.poll(() => f.store.getSnapshot().status).toBe('ready');
  const before = f.reads();
  for (let i = 0; i < 10; i++)
    f.change([
      {
        id: '0',
        title: '',
        children: [
          {
            id: String(i),
            parentId: '0',
            title: `更新${i}`,
            url: 'https://example.com',
          },
        ],
      },
    ]);
  await expect
    .poll(() => bookmarkLinks(f.store.getSnapshot().nodes)[0]?.name)
    .toBe('更新9');
  expect(f.reads() - before).toBe(1);
  f.invalidateHandles();
  f.allow(false);
  expect(f.store.getSnapshot()).toMatchObject({
    status: 'permission',
    nodes: [],
  });
  stop();
  f.allow(true);
  f.change(tree);
  await Promise.resolve();
  expect(f.store.getSnapshot().nodes).toEqual([]);
});

test('late reads never restore revoked bookmarks or overwrite a newer tree; errors never substitute examples', async () => {
  const f = fixture();
  f.allow(true);
  let resolve!: (nodes: NativeBookmark[]) => void;
  f.defer(
    () =>
      new Promise<NativeBookmark[]>((done) => {
        resolve = done;
      }),
  );
  const stop = f.store.start();
  await expect.poll(f.reads).toBe(1);
  f.allow(false);
  resolve(tree);
  await Promise.resolve();
  await Promise.resolve();
  expect(f.store.getSnapshot()).toMatchObject({
    status: 'permission',
    nodes: [],
  });
  f.defer(null);
  f.allow(true);
  await expect.poll(() => f.store.getSnapshot().status).toBe('ready');
  f.defer(async () => {
    throw new Error('读取异常');
  });
  f.change([]);
  await expect.poll(() => f.store.getSnapshot().status).toBe('error');
  expect(f.store.getSnapshot().error).toBe('读取异常');
  f.defer(null);
  f.change([]);
  await expect.poll(() => f.store.getSnapshot().nodes).toEqual([]);
  expect(f.store.getSnapshot().status).toBe('ready');
  stop();
  expect(createBookmarkStore().getSnapshot()).toMatchObject({
    status: 'unavailable',
    nodes: [],
  });
});

test('a re-grant and StrictMode restart do not wait for an obsolete read to settle', async () => {
  const f = fixture();
  f.allow(true);
  f.defer(() => new Promise<NativeBookmark[]>(() => {}));
  const stop = f.store.start();
  await expect.poll(f.reads).toBe(1);
  f.allow(false);
  f.defer(null);
  f.allow(true);
  await expect.poll(() => f.store.getSnapshot().status).toBe('ready');
  expect(bookmarkLinks(f.store.getSnapshot().nodes)).toHaveLength(4);
  stop();
});

test('deep trees keep native identity without recursive conversion or flattening limits', () => {
  const root: NativeBookmark = { id: '0', title: '', children: [] };
  let parent = root;
  for (let i = 1; i <= 150; i++) {
    const child: NativeBookmark = {
      id: String(i),
      parentId: parent.id,
      title: String(i),
      children: [],
    };
    parent.children!.push(child);
    parent = child;
  }
  parent.children!.push({
    id: 'deep-link',
    parentId: parent.id,
    title: '深层书签',
    url: 'https://example.com',
  });
  expect(bookmarkLinks(convertBookmarks([root]))[0]?.id).toBe('deep-link');
});

test('Web clearly reports unavailable and never shows sample bookmarks', async ({
  page,
}) => {
  await page.goto('/');
  const region = page.getByRole('region', { name: '书签文件夹' });
  await expect(region).toContainText('浏览器书签仅在扩展中可用');
  await expect(region.getByRole('link')).toHaveCount(0);
  await expect(
    region.getByRole('button', { name: '授权读取书签' }),
  ).toHaveCount(0);
});

test('bookmark management hides empty tree shell and renders centered empty card when unavailable', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '书签', exact: true }).click();

  const panel = page.locator('#settings-page-bookmarks');
  await expect(panel.locator('.settings-group.p-2')).toHaveCount(0);
  const emptyCard = panel.locator('.settings-group[role="status"]');
  await expect(emptyCard).toContainText('当前环境无法读取书签');
  await expect(emptyCard).toContainText('浏览器书签仅在扩展中可用');
});

test('Bookmark sidebar treats visible folders without links as content', async ({
  page,
}) => {
  await useBookmarkFixture(page, [
    {
      id: 'toolbar',
      name: 'Bookmarks Toolbar',
      links: [],
      children: ['Work', 'Reading', 'Personal'].map((name) => ({
        id: name.toLowerCase(),
        name,
        links: [],
      })),
    },
  ]);
  await page.goto('/');
  const sidebar = page.getByRole('region', { name: '书签文件夹' });
  await sidebar
    .getByRole('button', { name: 'Bookmarks Toolbar', exact: true })
    .click();
  for (const name of ['Work', 'Reading', 'Personal'])
    await expect(
      sidebar.getByRole('button', { name, exact: true }),
    ).toBeVisible();
  await expect(sidebar.getByRole('link')).toHaveCount(0);
  await expect(
    sidebar.getByText('浏览器中还没有书签。', { exact: true }),
  ).toHaveCount(0);
});
