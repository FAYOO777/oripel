export interface Website {
  name: string;
  url: string;
  mark: string;
  tone: 'neutral' | 'violet' | 'red' | 'blue';
}

export interface BookmarkFolder {
  id: string;
  name: string;
  links: Website[];
}

export const FAVORITE_CATEGORIES = [
  { id: 'all', name: '全部' },
  { id: 'work', name: '工作' },
  { id: 'design', name: '设计' },
  { id: 'daily', name: '日常' },
] as const;

type FavoriteCategory = Exclude<
  (typeof FAVORITE_CATEGORIES)[number]['id'],
  'all'
>;

// Prototype fixtures. No browser bookmarks permission or network request is required.
export const FAVORITES: (Website & { category: FavoriteCategory })[] = [
  {
    name: 'GitHub',
    url: 'https://github.com/',
    mark: 'GH',
    tone: 'neutral',
    category: 'work',
  },
  {
    name: 'Notion',
    url: 'https://www.notion.so/',
    mark: 'N',
    tone: 'neutral',
    category: 'work',
  },
  {
    name: 'Figma',
    url: 'https://www.figma.com/',
    mark: 'F',
    tone: 'violet',
    category: 'design',
  },
  {
    name: 'YouTube',
    url: 'https://www.youtube.com/',
    mark: '▶',
    tone: 'red',
    category: 'daily',
  },
  {
    name: 'Vercel',
    url: 'https://vercel.com/',
    mark: '▲',
    tone: 'neutral',
    category: 'work',
  },
];

export const BOOKMARK_FOLDERS: BookmarkFolder[] = [
  {
    id: 'workspace',
    name: '工作空间',
    links: [
      {
        name: 'MDN Web Docs',
        url: 'https://developer.mozilla.org/',
        mark: 'M',
        tone: 'blue',
      },
      { name: 'React', url: 'https://react.dev/', mark: 'R', tone: 'blue' },
      {
        name: 'Tailwind CSS',
        url: 'https://tailwindcss.com/',
        mark: 'T',
        tone: 'blue',
      },
    ],
  },
  {
    id: 'inspiration',
    name: '设计灵感',
    links: [
      {
        name: 'Are.na',
        url: 'https://www.are.na/',
        mark: 'A',
        tone: 'neutral',
      },
      {
        name: 'Awwwards',
        url: 'https://www.awwwards.com/',
        mark: 'W',
        tone: 'neutral',
      },
      { name: 'Layers', url: 'https://layers.to/', mark: 'L', tone: 'violet' },
    ],
  },
  {
    id: 'reading',
    name: '阅读与发现',
    links: [
      { name: '少数派', url: 'https://sspai.com/', mark: '少', tone: 'red' },
      {
        name: 'Hacker News',
        url: 'https://news.ycombinator.com/',
        mark: 'Y',
        tone: 'neutral',
      },
    ],
  },
];
