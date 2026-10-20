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
  { id: 'design', name: '设计', order: 1 },
  { id: 'daily', name: '日常', order: 2 },
  { id: 'development', name: '开发', order: 3 },
  { id: 'reading', name: '阅读', order: 4 },
  { id: 'tools', name: '工具', order: 5 },
  { id: 'media', name: '影音', order: 6 },
  { id: 'linux', name: 'Linux', order: 7 },
  { id: 'learning', name: '学习', order: 8 },
  { id: 'community', name: '社区', order: 9 },
];

// Extra prototype content exercises horizontal tabs and long website lists.
// Keep it in the same source as existing favorites so local search shares it.
const ADDITIONAL_FAVORITES = {
  work: [
    ['gitlab', 'GitLab', 'https://gitlab.com/'],
    ['linear', 'Linear', 'https://linear.app/'],
    ['slack', 'Slack', 'https://slack.com/'],
    ['trello', 'Trello', 'https://trello.com/'],
    ['asana', 'Asana', 'https://asana.com/'],
    ['clickup', 'ClickUp', 'https://clickup.com/'],
    ['basecamp', 'Basecamp', 'https://basecamp.com/'],
    ['airtable', 'Airtable', 'https://airtable.com/'],
    ['coda', 'Coda', 'https://coda.io/'],
    ['dropbox', 'Dropbox', 'https://www.dropbox.com/'],
    ['box', 'Box', 'https://www.box.com/'],
    ['onedrive', 'OneDrive', 'https://onedrive.live.com/'],
    ['outlook', 'Outlook', 'https://outlook.live.com/'],
    ['microsoft365', 'Microsoft 365', 'https://www.microsoft365.com/'],
    ['zoom', 'Zoom', 'https://zoom.us/'],
    ['google-meet', 'Google Meet', 'https://meet.google.com/'],
    ['miro', 'Miro', 'https://miro.com/'],
    ['calendly', 'Calendly', 'https://calendly.com/'],
    ['todoist', 'Todoist', 'https://todoist.com/'],
    ['ticktick', 'TickTick', 'https://ticktick.com/'],
    ['toggl', 'Toggl Track', 'https://track.toggl.com/'],
  ],
  design: [
    ['dribbble', 'Dribbble', 'https://dribbble.com/'],
    ['behance', 'Behance', 'https://www.behance.net/'],
    ['mobbin', 'Mobbin', 'https://mobbin.com/'],
    ['refero', 'Refero', 'https://refero.design/'],
    ['coolors', 'Coolors', 'https://coolors.co/'],
    ['google-fonts', 'Google Fonts', 'https://fonts.google.com/'],
    ['lucide', 'Lucide', 'https://lucide.dev/'],
  ],
  daily: [
    ['gmail', 'Gmail', 'https://mail.google.com/'],
    ['google-maps', 'Google Maps', 'https://maps.google.com/'],
    ['google-calendar', 'Google Calendar', 'https://calendar.google.com/'],
    ['google-translate', 'Google Translate', 'https://translate.google.com/'],
    ['google-drive', 'Google Drive', 'https://drive.google.com/'],
    ['proton-mail', 'Proton Mail', 'https://mail.proton.me/'],
    ['openstreetmap', 'OpenStreetMap', 'https://www.openstreetmap.org/'],
  ],
  development: [
    ['typescript', 'TypeScript', 'https://www.typescriptlang.org/docs/'],
    ['nodejs', 'Node.js', 'https://nodejs.org/en/docs'],
    ['vite', 'Vite', 'https://vite.dev/guide/'],
    ['pnpm', 'pnpm', 'https://pnpm.io/'],
    ['npm', 'npm', 'https://www.npmjs.com/'],
    ['deno', 'Deno', 'https://deno.com/'],
  ],
  reading: [
    ['wikipedia', 'Wikipedia', 'https://www.wikipedia.org/'],
    ['wiktionary', 'Wiktionary', 'https://www.wiktionary.org/'],
    ['ars-technica', 'Ars Technica', 'https://arstechnica.com/'],
    ['the-verge', 'The Verge', 'https://www.theverge.com/'],
    ['lobsters', 'Lobsters', 'https://lobste.rs/'],
    ['internet-archive', 'Internet Archive', 'https://archive.org/'],
  ],
  tools: [
    ['regex101', 'regex101', 'https://regex101.com/'],
    ['json-editor', 'JSON Editor', 'https://jsoneditoronline.org/'],
    ['excalidraw', 'Excalidraw', 'https://excalidraw.com/'],
    ['photopea', 'Photopea', 'https://www.photopea.com/'],
    ['squoosh', 'Squoosh', 'https://squoosh.app/'],
    ['speedtest', 'Speedtest', 'https://www.speedtest.net/'],
  ],
  media: [
    ['spotify', 'Spotify', 'https://open.spotify.com/'],
    ['bandcamp', 'Bandcamp', 'https://bandcamp.com/'],
    ['soundcloud', 'SoundCloud', 'https://soundcloud.com/'],
    ['vimeo', 'Vimeo', 'https://vimeo.com/'],
    ['twitch', 'Twitch', 'https://www.twitch.tv/'],
    ['bilibili', '哔哩哔哩', 'https://www.bilibili.com/'],
  ],
  linux: [
    ['debian', 'Debian', 'https://www.debian.org/'],
    ['arch-wiki', 'ArchWiki', 'https://wiki.archlinux.org/'],
    ['fedora', 'Fedora', 'https://fedoraproject.org/'],
    ['ubuntu', 'Ubuntu', 'https://ubuntu.com/'],
    ['nixos', 'NixOS', 'https://nixos.org/'],
    ['flathub', 'Flathub', 'https://flathub.org/'],
  ],
  learning: [
    ['coursera', 'Coursera', 'https://www.coursera.org/'],
    ['edx', 'edX', 'https://www.edx.org/'],
    ['khan-academy', 'Khan Academy', 'https://www.khanacademy.org/'],
    ['freecodecamp', 'freeCodeCamp', 'https://www.freecodecamp.org/'],
    ['exercism', 'Exercism', 'https://exercism.org/'],
    ['leetcode', 'LeetCode', 'https://leetcode.com/'],
  ],
  community: [
    ['reddit', 'Reddit', 'https://www.reddit.com/'],
    ['discourse', 'Discourse', 'https://www.discourse.org/'],
    ['stack-overflow', 'Stack Overflow', 'https://stackoverflow.com/'],
    ['stack-exchange', 'Stack Exchange', 'https://stackexchange.com/'],
    ['v2ex', 'V2EX', 'https://www.v2ex.com/'],
    ['dev-to', 'DEV Community', 'https://dev.to/'],
  ],
} satisfies Record<string, [id: string, name: string, url: string][]>;

// Prototype fixtures. No browser bookmarks permission or network request is required.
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
    id: 'figma',
    order: 0,
    name: 'Figma',
    url: 'https://www.figma.com/',
    mark: 'F',
    tone: 'violet',
    category: 'design',
  },
  {
    id: 'youtube',
    order: 0,
    name: 'YouTube',
    url: 'https://www.youtube.com/',
    mark: '▶',
    tone: 'red',
    category: 'daily',
  },
  {
    id: 'vercel',
    order: 2,
    name: 'Vercel',
    url: 'https://vercel.com/',
    mark: '▲',
    tone: 'neutral',
    category: 'work',
  },
  ...Object.entries(ADDITIONAL_FAVORITES).flatMap(([category, sites]) =>
    sites.map(([id, name, url], index) => ({
      id,
      name,
      url,
      category,
      order: index + 3,
      mark: name[0]!,
      tone: 'neutral' as const,
    })),
  ),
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
