export type WebsiteLogo = { type: 'brand' | 'lucide' | 'upload'; id: string };

export function isWebsiteLogo(value: unknown): value is WebsiteLogo {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.type === 'string' &&
    ['brand', 'lucide', 'upload'].includes(item.type) &&
    typeof item.id === 'string' &&
    /^[a-z0-9_-]{1,100}$/i.test(item.id)
  );
}

export interface Website {
  name: string;
  url: string;
  mark: string;
  tone: 'neutral' | 'violet' | 'red' | 'blue';
  icon?: string;
  logo?: WebsiteLogo | null;
}

export interface BookmarkFolder {
  id: string;
  name: string;
  links: Website[];
  children?: BookmarkFolder[];
}

export interface FavoriteCategory {
  id: string;
  name: string;
  order: number;
}

export interface FavoriteWebsite extends Website {
  id: string;
  category: string;
  order: number;
}

export interface NavigationPreferences {
  catalog?: FavoriteCatalog;
  categoryOrder: string[];
  siteOrder: Record<string, string[]>;
  favoritesPercent: number | null;
  openFolderIds: string[];
}

export interface FavoriteCatalog {
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
}

export const FAVORITE_CATEGORIES: FavoriteCategory[] = [
  { id: 'work', name: '工作', order: 0 },
];

export const FAVORITES: FavoriteWebsite[] = [
  {
    id: 'github',
    order: 0,
    name: 'GitHub',
    url: 'https://github.com/',
    mark: 'GH',
    tone: 'neutral',
    category: 'work',
  },
  {
    id: 'notion',
    order: 1,
    name: 'Notion',
    url: 'https://www.notion.so/',
    mark: 'N',
    tone: 'neutral',
    category: 'work',
  },
  {
    id: 'youtube',
    order: 2,
    name: 'YouTube',
    url: 'https://www.youtube.com/',
    mark: '▶',
    tone: 'red',
    category: 'work',
  },
];

export function orderedCategories(
  order: readonly string[],
  categories = FAVORITE_CATEGORIES,
) {
  const rank = (category: FavoriteCategory) => {
    const index = order.indexOf(category.id);
    return index < 0
      ? order.length + (category.order ?? categories.indexOf(category))
      : index;
  };
  return categories
    .filter(({ id }) => id !== 'all')
    .sort((a, b) => rank(a) - rank(b));
}

export function visibleCategories(
  order: readonly string[],
  categories = FAVORITE_CATEGORIES,
  sites = FAVORITES,
) {
  return orderedCategories(order, categories).filter(({ id }) =>
    sites.some((site) => site.category === id),
  );
}

export function categorySites(
  category: string,
  order: readonly string[] = [],
  sites = FAVORITES,
) {
  const rank = (site: FavoriteWebsite) => {
    // Accept URL-based order entries from older/imported configurations too.
    const index = order.findIndex((id) => id === site.id || id === site.url);
    return index < 0
      ? order.length + (site.order ?? sites.indexOf(site))
      : index;
  };
  return sites
    .filter((site) => site.category === category)
    .sort((a, b) => rank(a) - rank(b));
}

// Keep hidden/unknown category configuration when visible tabs are reordered.
export function mergeCategoryOrder(
  previous: readonly string[],
  visible: string[],
  categories = FAVORITE_CATEGORIES,
) {
  const all = [
    ...new Set([
      ...orderedCategories(previous, categories).map(({ id }) => id),
      ...previous.filter((id) => id !== 'all'),
    ]),
  ];
  let index = 0;
  const moved = new Set(visible);
  return all.map((id) => (moved.has(id) ? visible[index++]! : id));
}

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
