import type { Page } from '@playwright/test';
import {
  FAVORITE_CATEGORIES,
  FAVORITES,
  BOOKMARK_FOLDERS,
  type FavoriteCategory,
  type FavoriteWebsite,
  type BookmarkFolder,
} from '../packages/core/src/navigation';

// Small, stable layout for cases that specifically require tabs without overflow.
export const compactNavigation = {
  categories: FAVORITE_CATEGORIES.filter(({ id }) =>
    ['work', 'design', 'daily'].includes(id),
  ),
  sites: FAVORITES.filter(({ id }) =>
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
