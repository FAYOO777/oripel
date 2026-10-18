import {
  BOOKMARK_FOLDERS,
  type BookmarkFolder,
} from '../packages/core/src/navigation';

// Multi-level examples only for isolated tests and recordings, never persisted as user data.
export const nestedBookmarks: BookmarkFolder[] = [
  {
    ...BOOKMARK_FOLDERS[0]!,
    links: [BOOKMARK_FOLDERS[0]!.links[0]!],
    children: [
      {
        id: 'frontend',
        name: '前端资料',
        links: [
          {
            name: 'React 指南',
            url: 'https://react.dev/learn',
            mark: 'R',
            tone: 'neutral',
          },
        ],
        children: [
          {
            id: 'patterns',
            name: '交互模式',
            links: Array.from({ length: 14 }, (_, i) => ({
              name: `交互参考 ${i + 1}`,
              url: `https://example.com/guides/${i + 1}?view=all#reference`,
              mark: 'B',
              tone: 'neutral' as const,
            })),
          },
          { id: 'empty-folder', name: '空文件夹', links: [] },
        ],
      },
    ],
  },
  ...BOOKMARK_FOLDERS.slice(1),
];
