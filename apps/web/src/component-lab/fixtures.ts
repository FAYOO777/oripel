import { saveWallpaper } from '@oripel/core/wallpapers';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  type Preferences,
} from '@oripel/core/preferences';
import type { AiService, AiIntent } from '@oripel/core/ai';
import {
  createHistoryRepository,
  type HistoryData,
  type AiHistoryService,
} from '@oripel/core/ai-history';
import type { BookmarkSource, NativeBookmark } from '@oripel/core/bookmarks';

export function seedDemo() {
  localStorage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({
      schemaVersion: 2,
      ...({
        ...DEFAULT_PREFERENCES,
        onlineSuggestions: false,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          catalog: {
            categories: [
              { id: 'daily', name: '日常', order: 0 },
              { id: 'design', name: '设计参考', order: 1 },
              { id: 'empty', name: '空分类', order: 2 },
            ],
            sites: [
              {
                id: 'react',
                category: 'daily',
                order: 0,
                mark: 'R',
                tone: 'neutral' as const,
                name: 'React 文档',
                url: 'https://react.dev',
                logo: { type: 'lucide' as const, id: 'book-open' },
              },
              {
                id: 'radix',
                category: 'daily',
                order: 0,
                mark: 'R',
                tone: 'neutral' as const,
                name: 'Radix 组件',
                url: 'https://www.radix-ui.com',
                logo: { type: 'lucide' as const, id: 'globe' },
              },
              ...Array.from({ length: 12 }, (_, i) => ({
                id: `reference-${i}`,
                category: 'design',
                order: i,
                mark: 'D',
                tone: 'neutral' as const,
                name: `设计参考 ${i + 1}`,
                url: `https://example.com/${i}`,
                logo: { type: 'lucide' as const, id: 'globe' },
              })),
            ],
          },
          categoryOrder: ['daily', 'design', 'empty'],
        },
      } satisfies Preferences),
    }),
  );
}

export function createDemoBookmarks(): BookmarkSource {
  const tree: NativeBookmark[] = [
    {
      id: '0',
      title: '',
      children: [
        {
          id: '1',
          parentId: '0',
          title: '书签工具栏',
          children: [
            {
              id: '2',
              parentId: '1',
              title: '设计资料',
              children: Array.from({ length: 8 }, (_, i) => ({
                id: `b${i}`,
                parentId: '2',
                index: i,
                title: `交互指南 ${i + 1}`,
                url: `https://example.com/bookmark/${i}`,
              })),
            },
            { id: '3', parentId: '1', title: '空文件夹', children: [] },
            {
              id: '4',
              parentId: '1',
              title: '组件资料',
              url: 'https://example.com/components',
            },
          ],
        },
      ],
    },
  ];
  const listeners = new Set<() => void>();
  const find = (id: string, nodes = tree): NativeBookmark | undefined => {
    for (const node of nodes) {
      if (node.id === id) return node;
      const child = find(id, node.children ?? []);
      if (child) return child;
    }
  };
  const emit = () => listeners.forEach((fn) => fn());
  const remove = async (id: string) => {
    const node = find(id);
    const parent = node && find(node.parentId ?? '');
    if (!node || !parent?.children) throw new Error('演示书签不存在。');
    parent.children = parent.children.filter((item) => item.id !== id);
    emit();
  };
  return {
    // The core deliberately gates mutations on the extension capability kind.
    // Every method below is injected and in memory; no browser API is called.
    kind: 'extension',
    getScope: async () => 'component-lab',
    hasPermission: async () => true,
    requestPermission: async () => true,
    getTree: async () => {
      const snapshot = structuredClone(tree);
      const index = (nodes: NativeBookmark[]) =>
        nodes.forEach((node, position) => {
          node.index = position;
          if (node.children) index(node.children);
        });
      index(snapshot);
      return snapshot;
    },
    onPermissionChange: () => () => {},
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    writer: {
      async create(details) {
        const parent = find(details.parentId);
        if (!parent?.children) throw new Error('演示文件夹不存在。');
        const node: NativeBookmark = { id: crypto.randomUUID(), ...details };
        parent.children.push(node);
        emit();
        return node;
      },
      async update(id, changes) {
        const node = find(id);
        if (!node) throw new Error('演示书签不存在。');
        Object.assign(node, changes);
        emit();
        return node;
      },
      remove,
      removeTree: remove,
      async move(id, destination) {
        const node = find(id);
        if (!node) throw new Error('演示书签不存在。');
        const parent = find(destination.parentId ?? node.parentId ?? '');
        if (!parent?.children) throw new Error('演示文件夹不存在。');
        await remove(id);
        node.parentId = parent.id;
        parent.children.splice(
          destination.index ?? parent.children.length,
          0,
          node,
        );
        emit();
        return node;
      },
    },
  };
}

const intent = (create: boolean): AiIntent => ({
  action: create ? 'create_category' : 'query',
  scope: create ? 'categories' : 'sites',
  target: '',
  category: '',
  name: create ? '灵感收集' : '',
  url: '',
  emptyOnly: false,
});
async function demoLatency(signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 900);
    signal.addEventListener('abort', abort, { once: true });
  });
  signal.throwIfAborted();
}
export const demoAi: AiService = {
  configured: async () => true,
  saveKey: async () => {},
  deleteKey: async () => {},
  subscribe: () => () => {},
  test: async () => ({}),
  async interpret(text, signal) {
    await demoLatency(signal);
    return intent(text.includes('新建'));
  },
  async discuss(text, signal) {
    await demoLatency(signal);
    return {
      message:
        '这是固定演示回复。可以先查看计划，再明确确认；执行只改变本页演示数据。',
      query: text.includes('新建') ? null : intent(false),
      draft: text.includes('新建')
        ? {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [{ key: 's1', dependsOn: [], intent: intent(true) }],
          }
        : null,
    };
  },
};
let historyData: HistoryData | undefined;
export const demoHistory: AiHistoryService = {
  request: createHistoryRepository({
    read: async () => structuredClone(historyData),
    write: async (data) => {
      historyData = structuredClone(data);
    },
    key: async () => 'component-lab-demo',
  }),
  subscribe: () => () => {},
};

// Plain color-block fixtures exercise the existing image picker, without
// downloading images or maintaining a second image-card implementation.
export async function seedDemoMedia(select: boolean) {
  let first = '';
  for (const [name, colors] of [
    ['演示 · 暖色', ['#9b6860', '#d3b3a3']],
    ['演示 · 冷色', ['#536b76', '#b0bfc2']],
  ] as const) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const context = canvas.getContext('2d')!;
    context.fillStyle = colors[0];
    context.fillRect(0, 0, 640, 360);
    context.fillStyle = colors[1];
    context.fillRect(320, 0, 320, 360);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value ? resolve(value) : reject(new Error('无法创建演示图片。')),
        'image/png',
      ),
    );
    const item = await saveWallpaper(
      new File([blob], `${name}.png`, { type: 'image/png' }),
    );
    if (!first) first = item.id;
  }
  if (select) {
    const preferences = JSON.parse(localStorage.getItem(PREFERENCES_KEY)!);
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        ...preferences,
        backgroundSettings: {
          mode: 'wallpaper',
          color: '#151819',
          wallpaperId: first,
          wallpaperOverlay: 20,
          wallpaperBlur: 0,
        },
      }),
    );
  }
}
