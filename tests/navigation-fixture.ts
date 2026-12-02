import type { Page } from '@playwright/test';
import {
  BOOKMARK_FOLDERS,
  type FavoriteCategory,
  type FavoriteWebsite,
  type BookmarkFolder,
} from '../packages/core/src/navigation';

// Historical catalog for overflow and upgrade tests.
const prototypeCategories: FavoriteCategory[] = [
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

const prototypeSites: FavoriteWebsite[] = [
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

export const prototypeNavigation = {
  categories: prototypeCategories,
  sites: prototypeSites,
};

// Small, stable layout for cases that specifically require tabs without overflow.
export const compactNavigation = {
  categories: prototypeCategories.filter(({ id }) =>
    ['work', 'design', 'daily'].includes(id),
  ),
  sites: prototypeSites.filter(({ id }) =>
    ['github', 'notion', 'figma', 'youtube', 'vercel'].includes(id),
  ),
};

export const overflowNavigation = {
  categories: [
    { id: 'empty', name: '空分类', order: -1 },
    ...compactNavigation.categories,
    ...Array.from({ length: 10 }, (_, i) => ({
      id: `extra-${i}`,
      name: `分类 ${i + 1}`,
      order: i + 3,
    })),
  ],
  sites: [
    ...compactNavigation.sites,
    ...Array.from({ length: 24 }, (_, i): FavoriteWebsite => ({
      id: `work-${i}`,
      name: `测试网站 ${i + 1}`,
      url: `https://example.com/site/${i}`,
      category: 'work',
      order: i + 3,
      mark: 'W',
      tone: 'neutral',
    })),
    ...Array.from({ length: 10 }, (_, i): FavoriteWebsite => ({
      id: `extra-site-${i}`,
      name: `分类网站 ${i + 1}`,
      url: `https://example.com/category/${i}`,
      category: `extra-${i}`,
      order: 0,
      mark: 'W',
      tone: 'neutral',
    })),
  ],
  folders: BOOKMARK_FOLDERS.map((folder) =>
    folder.id === 'workspace'
      ? {
          ...folder,
          links: [
            ...folder.links,
            ...Array.from({ length: 24 }, (_, i) => ({
              name: `测试书签 ${i + 1}`,
              url: `https://example.com/bookmark/${i}`,
              mark: 'B',
              tone: 'neutral' as const,
            })),
          ],
        }
      : folder,
  ),
};

// Isolated test/screenshot data, never saved to the app's real website records.
export async function useNavigationFixture(
  page: Page,
  data: {
    categories?: FavoriteCategory[];
    sites?: FavoriteWebsite[];
    folders?: BookmarkFolder[];
  } = overflowNavigation,
) {
  await useBookmarkFixture(page, data.folders ?? BOOKMARK_FOLDERS);
  await useCatalogFixture(page, data);
}

export async function useCatalogFixture(
  page: Page,
  data: {
    categories?: FavoriteCategory[];
    sites?: FavoriteWebsite[];
    folders?: BookmarkFolder[];
  },
) {
  await page.route('**/packages/core/src/navigation.ts*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const patches = [
      ['FAVORITE_CATEGORIES', data.categories],
      ['FAVORITES', data.sites],
      ['BOOKMARK_FOLDERS', data.folders],
    ]
      .filter((entry) => entry[1] !== undefined)
      .map(
        ([name, items]) =>
          `${name}.splice(0, ${name}.length, ...${JSON.stringify(items)});`,
      )
      .join('\n');
    await route.fulfill({ response, body: source + '\n' + patches });
  });
}

// Explicit test-only Mock: the shipping Web application never falls back to samples.
// Patch the compiled entry prop, not browser globals or the real extension adapter.
export function mockBookmarkSource(folders: BookmarkFolder[]) {
  function folder(item: BookmarkFolder, parentId: string): object {
    return {
      id: item.id,
      parentId,
      title: item.name,
      children: [
        ...item.links.map((site, index) => ({
          id: `${item.id}-link-${index}`,
          parentId: item.id,
          title: site.name,
          url: site.url,
        })),
        ...(item.children ?? []).map((child) => folder(child, item.id)),
      ],
    };
  }
  const tree = [
    {
      id: 'mock-root',
      title: '',
      children: folders.map((item) => folder(item, 'mock-root')),
    },
  ];
  return `({kind:'mock',getScope:async()=>'',hasPermission:async()=>true,requestPermission:async()=>true,getTree:async()=>${JSON.stringify(tree)},onPermissionChange:()=>()=>{},onChange:()=>()=>{}})`;
}

export async function useBookmarkFixture(
  page: Page,
  folders = BOOKMARK_FOLDERS,
) {
  await page.route('**/src/main.tsx*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = /suggestionTransport:\s*["']same-origin["']/u;
    if (!marker.test(source))
      throw new Error(
        'Web entry no longer exposes the test source injection marker.',
      );
    await route.fulfill({
      response,
      body: source.replace(
        marker,
        (match) => `${match}, bookmarkSource: ${mockBookmarkSource(folders)}`,
      ),
    });
  });
}
