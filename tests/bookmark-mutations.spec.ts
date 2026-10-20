import { expect, test } from '@playwright/test';
import {
  bookmarkDescendants,
  bookmarkEntries,
  convertBookmarks,
  writeBookmark,
  type BookmarkSource,
  type BookmarkMutation,
  type NativeBookmark,
} from '../packages/core/src/bookmarks';

function fixture() {
  const tree: NativeBookmark[] = [
    {
      id: 'arbitrary-root',
      title: '',
      children: [
        {
          id: 'system',
          parentId: 'arbitrary-root',
          title: '工具栏',
          children: [
            {
              id: 'folder',
              parentId: 'system',
              title: '工作',
              children: [
                {
                  id: 'http',
                  parentId: 'folder',
                  title: '网站',
                  url: 'https://example.com/a?b=%2f',
                },
                {
                  id: 'special',
                  parentId: 'folder',
                  title: '脚本',
                  url: 'javascript:alert(1)',
                },
              ],
            },
            {
              id: 'managed',
              parentId: 'system',
              title: '企业',
              unmodifiable: 'managed',
              children: [
                {
                  id: 'locked',
                  parentId: 'managed',
                  title: '锁定',
                  url: 'https://example.com',
                },
              ],
            },
            {
              id: 'typed',
              parentId: 'system',
              title: '系统',
              folderType: 'other',
              children: [],
            },
          ],
        },
      ],
    },
  ];
  const calls: unknown[] = [];
  let allowed = true;
  const source: BookmarkSource = {
    kind: 'extension',
    getScope: async () => 'isolated',
    hasPermission: async () => allowed,
    requestPermission: async () => allowed,
    getTree: async () => structuredClone(tree),
    onChange: () => () => {},
    onPermissionChange: () => () => {},
    writer: {
      create: async (details) => {
        calls.push(['create', details]);
      },
      update: async (id, fields) => {
        calls.push(['update', id, fields]);
      },
      remove: async (id) => {
        calls.push(['remove', id]);
      },
      removeTree: async (id) => {
        calls.push(['removeTree', id]);
      },
    },
  };
  return {
    source,
    tree,
    calls,
    revoke: () => {
      allowed = false;
    },
  };
}

test('native CRUD uses exact IDs and URLs, supports duplicate URLs and never moves nodes', async () => {
  const { source, calls } = fixture();
  await writeBookmark(source, {
    type: 'create',
    parentId: 'system',
    title: '新文件夹',
  });
  for (let i = 0; i < 2; i++)
    await writeBookmark(source, {
      type: 'create',
      parentId: 'folder',
      title: '重复网址',
      url: 'https://example.com/a?b=%2f',
    });
  await writeBookmark(source, {
    type: 'update',
    id: 'http',
    title: '更名',
    url: 'https://example.com/a?b=%2f',
  });
  await writeBookmark(source, {
    type: 'update',
    id: 'http',
    title: '修改网址',
    url: 'https://example.org/new',
  });
  await writeBookmark(source, {
    type: 'delete',
    id: 'http',
    confirmedDescendants: [],
  });
  await writeBookmark(source, {
    type: 'delete',
    id: 'folder',
    confirmedDescendants: ['http', 'special'],
  });
  expect(calls).toEqual([
    ['create', { parentId: 'system', title: '新文件夹' }],
    ...Array.from({ length: 2 }, () => [
      'create',
      {
        parentId: 'folder',
        title: '重复网址',
        url: 'https://example.com/a?b=%2f',
      },
    ]),
    ['update', 'http', { title: '更名' }],
    ['update', 'http', { title: '修改网址', url: 'https://example.org/new' }],
    ['remove', 'http'],
    ['removeTree', 'folder'],
  ]);
});

test('roots, system folders and inherited managed nodes reject modification without fixed IDs', async () => {
  const { source, calls } = fixture();
  for (const id of ['arbitrary-root', 'system', 'managed', 'locked', 'typed']) {
    await expect(
      writeBookmark(source, { type: 'update', id, title: '禁止' }),
    ).rejects.toThrow('不能修改或删除');
    await expect(
      writeBookmark(source, { type: 'delete', id, confirmedDescendants: [] }),
    ).rejects.toThrow('不能修改或删除');
  }
  for (const parentId of ['arbitrary-root', 'managed', 'missing'])
    await expect(
      writeBookmark(source, { type: 'create', parentId, title: '禁止' }),
    ).rejects.toThrow('不存在或不可写');
  expect(calls).toEqual([]);
});

test('new URLs reject active/special/invalid schemes; special existing URLs are title-only', async () => {
  const { source, calls } = fixture();
  for (const url of [
    'javascript:alert(1)',
    'file:///tmp/a',
    'data:text/html,x',
    'http:foo',
    'bad',
  ])
    await expect(
      writeBookmark(source, {
        type: 'create',
        parentId: 'folder',
        title: '禁止',
        url,
      }),
    ).rejects.toThrow('HTTP / HTTPS');
  await writeBookmark(source, {
    type: 'update',
    id: 'special',
    title: '仅改名',
    url: 'javascript:alert(1)',
  });
  await expect(
    writeBookmark(source, {
      type: 'update',
      id: 'special',
      title: '禁止',
      url: 'https://example.com',
    }),
  ).rejects.toThrow('特殊协议');
  await expect(
    writeBookmark(source, {
      type: 'update',
      id: 'http',
      title: '禁止',
      url: 'javascript:alert(1)',
    }),
  ).rejects.toThrow('特殊协议');
  expect(calls).toEqual([['update', 'special', { title: '仅改名' }]]);
});

test('recursive deletion rejects changed descendants and protected descendants', async () => {
  const { source, tree, calls } = fixture();
  await expect(
    writeBookmark(source, {
      type: 'delete',
      id: 'folder',
      confirmedDescendants: ['http'],
    }),
  ).rejects.toThrow('内容已变化');
  const folder = tree[0]!.children![0]!.children![0]!;
  folder.children!.push({
    id: 'protected',
    parentId: 'folder',
    title: '管理',
    unmodifiable: 'managed',
    children: [],
  });
  await expect(
    writeBookmark(source, {
      type: 'delete',
      id: 'folder',
      confirmedDescendants: ['http', 'special', 'protected'],
    }),
  ).rejects.toThrow('包含受保护');
  expect(calls).toEqual([]);
});

test('fresh native reads reject missing targets and revoked permissions; API errors propagate', async () => {
  const { source, calls, revoke, tree } = fixture();
  tree[0]!.children![0]!.children![0]!.children = [];
  await expect(
    writeBookmark(source, { type: 'update', id: 'http', title: '过期编辑' }),
  ).rejects.toThrow('其他页面删除');
  source.writer!.create = async () => {
    throw new Error('Quota / native failure');
  };
  await expect(
    writeBookmark(source, {
      type: 'create',
      parentId: 'system',
      title: '失败',
    }),
  ).rejects.toThrow('native failure');
  revoke();
  await expect(
    writeBookmark(source, {
      type: 'create',
      parentId: 'system',
      title: '失败',
    }),
  ).rejects.toThrow('权限已撤销');
  expect(calls).toEqual([]);
});

test('Web/mock cannot write, empty folders delete safely and deep native trees remain traversable', async () => {
  const { source, calls, tree } = fixture();
  const command: BookmarkMutation = {
    type: 'create',
    parentId: 'system',
    title: '禁止',
  };
  await expect(
    writeBookmark({ ...source, kind: 'mock' }, command),
  ).rejects.toThrow('不支持修改');
  const folder = tree[0]!.children![0]!.children![0]!;
  folder.children = [];
  await writeBookmark(source, {
    type: 'delete',
    id: 'folder',
    confirmedDescendants: [],
  });
  expect(calls).toEqual([['removeTree', 'folder']]);
  let last = folder;
  for (let i = 0; i < 600; i++) {
    const child = {
      id: `deep-${i}`,
      parentId: last.id,
      title: `层${i}`,
      children: [],
    };
    last.children = [child];
    last = child;
  }
  const nodes = convertBookmarks(tree);
  expect(
    bookmarkEntries(nodes).filter((e) => e.node.id.startsWith('deep-')),
  ).toHaveLength(600);
  expect(bookmarkDescendants(nodes[0]!)).toContain('deep-599');
});
