import type {
  BookmarkSource,
  NativeBookmark,
} from '../packages/core/src/bookmarks';

/** In-memory adapter for isolated tests only; shipping Web never receives it. */
export function aiBookmarkFixture() {
  const tree: NativeBookmark[] = [
    {
      id: 'root',
      title: '',
      children: [
        {
          id: 'bar',
          parentId: 'root',
          title: '书签工具栏',
          children: [
            {
              id: 'work',
              parentId: 'bar',
              title: '工作',
              children: [
                {
                  id: 'github',
                  parentId: 'work',
                  title: 'GitHub',
                  url: 'https://github.com/',
                },
                {
                  id: 'audit',
                  parentId: 'work',
                  title: '保持不变',
                  url: 'https://example.invalid/audit',
                },
                {
                  id: 'empty-title',
                  parentId: 'work',
                  title: '',
                  url: 'https://example.invalid/untitled',
                },
              ],
            },
            { id: 'ai', parentId: 'bar', title: 'AI 工具', children: [] },
            {
              id: 'locked',
              parentId: 'bar',
              title: '受保护',
              unmodifiable: 'managed',
              children: [
                {
                  id: 'managed-link',
                  parentId: 'locked',
                  title: '锁定',
                  url: 'https://example.invalid/locked',
                },
              ],
            },
          ],
        },
      ],
    },
  ];
  const calls: { type: string; id?: string }[] = [];
  const listeners = new Set<() => void>();
  const permissions = new Set<(allowed: boolean) => void>();
  let allowed = true;
  let failure = false;
  let noop = false;
  let nextId = 0;
  const all = () => {
    const items: NativeBookmark[] = [];
    const pending = [...tree];
    while (pending.length) {
      const n = pending.pop()!;
      items.push(n);
      pending.push(...(n.children ?? []));
    }
    return items;
  };
  const find = (id: string) => all().find((n) => n.id === id)!;
  const emit = () => listeners.forEach((fn) => fn());
  const before = (type: string, id?: string) => {
    calls.push({ type, ...(id ? { id } : {}) });
    if (failure) throw new Error('测试原生 API 写入失败');
  };
  const detach = (id: string) => {
    const node = find(id);
    const p = find(node.parentId!);
    p.children = p.children!.filter((n) => n.id !== id);
    return node;
  };
  const source: BookmarkSource = {
    kind: 'extension',
    getScope: async () => 'isolated-ai-bookmarks',
    hasPermission: async () => allowed,
    requestPermission: async () => allowed,
    getTree: async () => structuredClone(tree),
    onChange: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    onPermissionChange: (fn) => {
      permissions.add(fn);
      return () => {
        permissions.delete(fn);
      };
    },
    writer: {
      create: async (details) => {
        before('create');
        const node: NativeBookmark = {
          ...details,
          id: `created-${++nextId}`,
          ...(details.url === undefined ? { children: [] } : {}),
        };
        if (!noop) {
          find(details.parentId).children!.push(node);
          emit();
        }
        return node;
      },
      update: async (id, fields) => {
        before('update', id);
        if (!noop) {
          Object.assign(find(id), fields);
          emit();
        }
        return structuredClone(find(id));
      },
      move: async (id, destination) => {
        before('move', id);
        if (!noop) {
          const node = detach(id);
          const parentId = destination.parentId ?? node.parentId!;
          node.parentId = parentId;
          const children = find(parentId).children!;
          children.splice(destination.index ?? children.length, 0, node);
          emit();
        }
        return structuredClone(find(id));
      },
      remove: async (id) => {
        before('remove', id);
        if (!noop) {
          detach(id);
          emit();
        }
      },
      removeTree: async () => {
        throw new Error('AI must never remove folders');
      },
    },
  };
  return {
    source,
    tree,
    calls,
    find,
    emit,
    fail: () => {
      failure = true;
    },
    noop: () => {
      noop = true;
    },
    revoke: () => {
      allowed = false;
      permissions.forEach((fn) => fn(false));
    },
  };
}
