import { expect, test } from '@playwright/test';
import {
  bookmarkMoveTargets,
  bookmarkDropCommand,
  convertBookmarks,
  createBookmarkStore,
  writeBookmark,
  type BookmarkSource,
  type NativeBookmark,
} from '../packages/core/src/bookmarks';

function fixture(beforeRemoval = false) {
  const tree: NativeBookmark[] = [
    {
      id: 'root-x',
      title: '',
      children: [
        {
          id: 'system-x',
          parentId: 'root-x',
          title: '工具栏',
          children: [
            {
              id: 'src',
              parentId: 'system-x',
              title: '来源',
              children: [
                {
                  id: 'a',
                  parentId: 'src',
                  index: 0,
                  title: 'A',
                  url: 'https://example.com/raw?x=%2f',
                },
                {
                  id: 'b',
                  parentId: 'src',
                  index: 1,
                  title: 'B 文件夹',
                  children: [
                    {
                      id: 'child',
                      parentId: 'b',
                      title: '子文件夹',
                      children: [],
                    },
                  ],
                },
                {
                  id: 'c',
                  parentId: 'src',
                  index: 2,
                  title: 'C',
                  url: 'https://example.org',
                },
                {
                  id: 'd',
                  parentId: 'src',
                  index: 3,
                  title: 'D 文件夹',
                  children: [],
                },
              ],
            },
            {
              id: 'dest',
              parentId: 'system-x',
              title: '目标',
              children: [
                {
                  id: 'existing',
                  parentId: 'dest',
                  title: '已有',
                  url: 'https://example.net',
                },
              ],
            },
            {
              id: 'managed',
              parentId: 'system-x',
              title: '管理',
              unmodifiable: 'managed',
              children: [],
            },
          ],
        },
      ],
    },
  ];
  const find = (id: string) => {
    const stack = [...tree];
    while (stack.length) {
      const node = stack.pop()!;
      if (node.id === id) return node;
      stack.push(...(node.children ?? []));
    }
    throw Error('Missing ' + id);
  };
  const listeners = new Set<() => void>();
  let allowed = true,
    error = '',
    noop = false,
    gate: Promise<void> | undefined;
  const calls: { id: string; parentId?: string; index?: number }[] = [];
  const source: BookmarkSource = {
    kind: 'extension',
    getScope: async () => 'isolated',
    hasPermission: async () => allowed,
    requestPermission: async () => allowed,
    getTree: async () => structuredClone(tree),
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onPermissionChange: () => () => {},
    writer: {
      create: async () => {
        throw Error('Unexpected create');
      },
      update: async () => {
        throw Error('Unexpected update');
      },
      remove: async () => {
        throw Error('Unexpected remove');
      },
      removeTree: async () => {
        throw Error('Unexpected removeTree');
      },
      move: async (id, destination) => {
        calls.push({ id, ...destination });
        await gate;
        if (error) throw Error(error);
        const node = find(id),
          parent = find(node.parentId!),
          target = find(destination.parentId ?? parent.id);
        const index = parent.children!.findIndex((n) => n.id === id);
        let at = destination.index ?? target.children!.length;
        if (beforeRemoval && parent === target && index < at) at--;
        if (!noop) {
          parent.children!.splice(index, 1);
          target.children!.splice(at, 0, node);
          node.parentId = target.id;
          for (const folder of new Set([parent, target]))
            folder.children!.forEach((n, i) => (n.index = i));
        }
        listeners.forEach((listener) => listener());
        return structuredClone(node);
      },
    },
  };
  return {
    source,
    tree,
    find,
    calls,
    order: () => find('src').children!.map((n) => n.id),
    revoke: () => {
      allowed = false;
    },
    fail: (message: string) => {
      error = message;
    },
    noop: () => {
      noop = true;
    },
    delay: (value: Promise<void>) => {
      gate = value;
    },
  };
}

for (const beforeRemoval of [false, true]) {
  test(`${beforeRemoval ? 'Chromium pre-removal' : 'Gecko final'} index: mixed siblings move up/down and retain all content`, async () => {
    const f = fixture(beforeRemoval),
      original = structuredClone(f.find('a')),
      child = structuredClone(f.find('child'));
    await writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    });
    expect(f.order()).toEqual(['b', 'a', 'c', 'd']);
    expect(f.calls.map((c) => c.index)).toEqual(beforeRemoval ? [1, 2] : [1]);
    await writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: -1,
    });
    expect(f.order()).toEqual(['a', 'b', 'c', 'd']);
    await writeBookmark(f.source, {
      type: 'reorder',
      id: 'b',
      parentId: 'src',
      direction: 1,
    });
    expect(f.order()).toEqual(['a', 'c', 'b', 'd']);
    expect(f.find('a')).toEqual(original);
    expect(f.find('child')).toEqual(child);
  });
}

test('cross-folder move appends bookmark or nested folder without recreating nodes', async () => {
  const f = fixture(),
    original = structuredClone(f.find('b'));
  await writeBookmark(f.source, {
    type: 'move',
    id: 'a',
    fromParentId: 'src',
    parentId: 'dest',
  });
  await writeBookmark(f.source, {
    type: 'move',
    id: 'b',
    fromParentId: 'src',
    parentId: 'dest',
  });
  expect(f.find('dest').children!.map((n) => n.id)).toEqual([
    'existing',
    'a',
    'b',
  ]);
  expect(f.order()).toEqual(['c', 'd']);
  expect(f.find('b')).toEqual({ ...original, parentId: 'dest', index: 2 });
  expect(f.calls).toEqual([
    { id: 'a', parentId: 'dest' },
    { id: 'b', parentId: 'dest' },
  ]);
});

test('targets exclude current parent, self, all descendants and protected roots', async () => {
  const f = fixture();
  expect(
    bookmarkMoveTargets(convertBookmarks(f.tree), 'b').map((e) => e.node.id),
  ).toEqual(['system-x', 'd', 'dest']);
  for (const parentId of ['root-x', 'managed', 'src', 'b', 'child', 'missing'])
    await expect(
      writeBookmark(f.source, {
        type: 'move',
        id: 'b',
        fromParentId: 'src',
        parentId,
      }),
    ).rejects.toThrow('目标不可用');
  for (const id of ['root-x', 'system-x', 'managed'])
    await expect(
      writeBookmark(f.source, {
        type: 'move',
        id,
        fromParentId: f.find(id).parentId ?? '',
        parentId: 'dest',
      }),
    ).rejects.toThrow('不能修改或删除');
  expect(f.calls).toEqual([]);
});

test('fresh validation rejects stale source, missing target, readonly descendants and bounds', async () => {
  const f = fixture();
  await expect(
    writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: -1,
    }),
  ).rejects.toThrow('首尾');
  await expect(
    writeBookmark(f.source, {
      type: 'reorder',
      id: 'd',
      parentId: 'src',
      direction: 1,
    }),
  ).rejects.toThrow('首尾');
  await expect(
    writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'dest',
      direction: 1,
    }),
  ).rejects.toThrow('所在文件夹已变化');
  f.find('child').unmodifiable = 'managed';
  await expect(
    writeBookmark(f.source, {
      type: 'move',
      id: 'b',
      fromParentId: 'src',
      parentId: 'dest',
    }),
  ).rejects.toThrow('包含受保护');
  f.find('system-x').children = f
    .find('system-x')
    .children!.filter((n) => n.id !== 'dest');
  await expect(
    writeBookmark(f.source, {
      type: 'move',
      id: 'a',
      fromParentId: 'src',
      parentId: 'dest',
    }),
  ).rejects.toThrow('目标不可用');
  f.find('src').children = f.find('src').children!.filter((n) => n.id !== 'a');
  await expect(
    writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    }),
  ).rejects.toThrow('其他页面删除');
  expect(f.calls).toEqual([]);
});

test('silent no-op, browser rejection and revoked permissions never report success', async () => {
  const f = fixture();
  f.noop();
  await expect(
    writeBookmark(f.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    }),
  ).rejects.toThrow('未确认预期排序');
  expect(f.calls).toHaveLength(2);
  expect(f.order()).toEqual(['a', 'b', 'c', 'd']);
  const broken = fixture();
  broken.fail('native move rejected');
  await expect(
    writeBookmark(broken.source, {
      type: 'move',
      id: 'a',
      fromParentId: 'src',
      parentId: 'dest',
    }),
  ).rejects.toThrow('native move rejected');
  expect(broken.order()).toEqual(['a', 'b', 'c', 'd']);
  broken.revoke();
  await expect(
    writeBookmark(broken.source, {
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    }),
  ).rejects.toThrow('权限已撤销');
  expect(broken.calls).toHaveLength(1);
});

test('one provider rejects overlapping writes and refreshes confirmed order through shared events', async () => {
  const f = fixture(true),
    store = createBookmarkStore(f.source),
    stop = store.start();
  try {
    await expect.poll(() => store.getSnapshot().status).toBe('ready');
    let release!: () => void;
    f.delay(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const first = store.mutate({
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    });
    await expect.poll(() => f.calls.length).toBe(1);
    await expect(
      store.mutate({ type: 'reorder', id: 'a', parentId: 'src', direction: 1 }),
    ).rejects.toThrow('上一项');
    release();
    await first;
    await store.mutate({
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: 1,
    });
    expect(f.order()).toEqual(['b', 'c', 'a', 'd']);
    await expect
      .poll(() =>
        bookmarkMoveTargets(store.getSnapshot().nodes, 'a').some(
          (e) => e.node.id === 'dest',
        ),
      )
      .toBe(true);
    const published = convertBookmarks(await f.source.getTree());
    await expect
      .poll(() => JSON.stringify(store.getSnapshot().nodes))
      .toBe(JSON.stringify(published));
    f.fail('retryable');
    await expect(
      store.mutate({
        type: 'reorder',
        id: 'a',
        parentId: 'src',
        direction: -1,
      }),
    ).rejects.toThrow('retryable');
    f.fail('');
    await store.mutate({
      type: 'reorder',
      id: 'a',
      parentId: 'src',
      direction: -1,
    });
    expect(f.order()).toEqual(['b', 'a', 'c', 'd']);
  } finally {
    stop();
  }
});

test('Firefox root presentation and default folder do not modify native order or drop mobile data', async () => {
  const {
    bookmarkRoots,
    bookmarkFolders,
    bookmarkDefaultFolder,
    bookmarkEntries,
  } = await import('../packages/core/src/bookmarks');
  const raw: NativeBookmark[] = [
    {
      id: 'root________',
      title: '',
      children: [
        {
          id: 'mobile______',
          parentId: 'root________',
          title: 'Mobile',
          children: [],
        },
        {
          id: 'menu________',
          parentId: 'root________',
          title: 'Menu',
          children: [],
        },
        {
          id: 'unfiled_____',
          parentId: 'root________',
          title: 'Other',
          children: [],
        },
        {
          id: 'toolbar_____',
          parentId: 'root________',
          title: 'Toolbar',
          children: [
            {
              id: 'custom',
              parentId: 'toolbar_____',
              title: 'Custom',
              children: [],
            },
          ],
        },
      ],
    },
  ];
  const nodes = convertBookmarks(raw),
    original = structuredClone(nodes);
  expect(bookmarkRoots(nodes).map((n) => n.id)).toEqual([
    'toolbar_____',
    'menu________',
    'unfiled_____',
  ]);
  expect(bookmarkFolders(nodes).map((e) => e.node.id)).toEqual([
    'toolbar_____',
    'custom',
    'menu________',
    'unfiled_____',
    'mobile______',
  ]);
  expect(bookmarkDefaultFolder(nodes)).toBe('unfiled_____');
  expect(nodes).toEqual(original);
  const mobile = nodes[0]!;
  if (mobile.kind !== 'folder') throw Error('root');
  const folder = mobile.children[0]!;
  if (folder.kind !== 'folder') throw Error('mobile');
  folder.children.push({
    id: 'mobile-link',
    parentId: folder.id,
    name: '保留',
    kind: 'bookmark',
    url: 'https://example.com',
  });
  expect(bookmarkRoots(nodes).map((n) => n.id)).toEqual([
    'toolbar_____',
    'menu________',
    'unfiled_____',
    'mobile______',
  ]);
  expect(
    bookmarkEntries(nodes).find((e) => e.node.id === 'mobile______')?.editable,
  ).toBe(false);
  // Chrome and unknown roots retain their native view; folderType identifies Other.
  const chrome = convertBookmarks([
    {
      id: 'random-root',
      title: '',
      children: [
        {
          id: 'bar',
          parentId: 'random-root',
          title: 'Bar',
          folderType: 'bookmarks-bar',
          children: [],
        },
        {
          id: 'other',
          parentId: 'random-root',
          title: 'Other',
          folderType: 'other',
          children: [],
        },
      ],
    },
  ]);
  expect(bookmarkRoots(chrome).map((n) => n.id)).toEqual(['bar', 'other']);
  expect(bookmarkDefaultFolder(chrome)).toBe('other');
});

for (const beforeRemoval of [false, true]) {
  test(`drop arbitrary insertion and append (${beforeRemoval ? 'Chromium' : 'Gecko'})`, async () => {
    const f = fixture(beforeRemoval);
    const command = bookmarkDropCommand(
      convertBookmarks(f.tree),
      'a',
      'src',
      'd',
      'after',
    );
    expect(command).toBeDefined();
    await writeBookmark(f.source, command!);
    expect(f.order()).toEqual(['b', 'c', 'd', 'a']);
    expect(f.calls.map((call) => call.index)).toEqual(
      beforeRemoval ? [3, 4] : [3],
    );
    await writeBookmark(
      f.source,
      bookmarkDropCommand(convertBookmarks(f.tree), 'd', 'src', 'b', 'before')!,
    );
    expect(f.order()).toEqual(['d', 'b', 'c', 'a']);
    await writeBookmark(
      f.source,
      bookmarkDropCommand(
        convertBookmarks(f.tree),
        'b',
        'src',
        'existing',
        'before',
      )!,
    );
    expect(f.find('dest').children!.map((n) => n.id)).toEqual([
      'b',
      'existing',
    ]);
    expect(f.find('b').children![0]!.id).toBe('child');
    await writeBookmark(
      f.source,
      bookmarkDropCommand(
        convertBookmarks(f.tree),
        'a',
        'src',
        'dest',
        'inside',
      )!,
    );
    expect(f.find('dest').children!.map((n) => n.id)).toEqual([
      'b',
      'existing',
      'a',
    ]);
    const count = f.calls.length;
    await writeBookmark(
      f.source,
      bookmarkDropCommand(convertBookmarks(f.tree), 'c', 'src', 'd', 'after')!,
    );
    expect(f.calls.length).toBe(count); // Already at this exact position.
  });
}

test('drop resolver rejects invalid hierarchy and stale anchors cannot become guessed indices', async () => {
  const f = fixture();
  const nodes = convertBookmarks(f.tree);
  for (const [id, parent, target, edge] of [
    ['system-x', 'root-x', 'dest', 'inside'],
    ['b', 'src', 'b', 'inside'],
    ['b', 'src', 'child', 'inside'],
    ['b', 'src', 'child', 'before'],
    ['a', 'src', 'managed', 'inside'],
    ['a', 'src', 'system-x', 'before'],
    ['a', 'dest', 'dest', 'inside'],
    ['a', 'src', 'missing', 'after'],
    ['a', 'src', 'src', 'inside'],
  ] as const)
    expect(
      bookmarkDropCommand(nodes, id, parent, target, edge),
    ).toBeUndefined();
  const command = bookmarkDropCommand(nodes, 'a', 'src', 'existing', 'before')!;
  f.find('dest').children = [];
  await expect(writeBookmark(f.source, command)).rejects.toThrow(
    '目标位置已变化',
  );
  expect(f.calls).toEqual([]);
});

test('provider publishes confirmed order without Chromium intermediate drag index', async () => {
  const f = fixture(true),
    store = createBookmarkStore(f.source),
    stop = store.start();
  try {
    await expect.poll(() => store.getSnapshot().status).toBe('ready');
    const sequences: string[][] = [];
    const unwatch = store.subscribe(() => {
      const pending = [...store.getSnapshot().nodes];
      while (pending.length) {
        const n = pending.pop()!;
        if (n.kind === 'folder') {
          if (n.id === 'src')
            sequences.push(n.children.map((child) => child.id));
          pending.push(...n.children);
        }
      }
    });
    await store.mutate(
      bookmarkDropCommand(convertBookmarks(f.tree), 'a', 'src', 'd', 'after')!,
    );
    await expect.poll(() => sequences.at(-1)).toEqual(['b', 'c', 'd', 'a']);
    expect(sequences).not.toContainEqual(['b', 'c', 'a', 'd']);
    unwatch();
  } finally {
    stop();
  }
});
