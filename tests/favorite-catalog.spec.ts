import { test, expect } from '@playwright/test';
import {
  addCategory,
  renameCategory,
  deleteCategory,
  addWebsite,
  editWebsite,
  deleteWebsite,
  favoriteCatalog,
  reorderWebsites,
  validateWebsiteUrl,
  parseFavoriteCatalog,
} from '../packages/core/src/favorite-catalog';
import {
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import {
  FAVORITES,
  FAVORITE_CATEGORIES,
  orderedCategories,
  visibleCategories,
  categorySites,
} from '../packages/core/src/navigation';
import { getSearchSuggestions } from '../packages/core/src/search';
import { compactNavigation, prototypeNavigation } from './navigation-fixture';

const legacy = () =>
  parsePreferences(
    JSON.stringify({
      engine: 'bing',
      background: 'pine',
      navigation: {
        categoryOrder: ['all', 'design', 'work'],
        siteOrder: { work: ['https://vercel.com/', 'github', 'notion'] },
        favoritesPercent: 45,
        openFolderIds: ['workspace', 'inspiration'],
      },
    }),
  );

test('legacy layout-only preferences retain their saved order and only materialize current defaults on edit', () => {
  const before = JSON.stringify({ FAVORITES, FAVORITE_CATEGORIES });
  const pref = legacy();
  expect(pref.navigation.catalog).toBeUndefined();
  expect(pref.navigation.siteOrder.work).toEqual([
    'https://vercel.com/',
    'github',
    'notion',
  ]);
  expect(favoriteCatalog(pref.navigation).sites).toBe(FAVORITES);
  const nav = addCategory(pref.navigation, 'new', '资料');
  expect(nav.catalog!.sites).toEqual(FAVORITES);
  expect(
    categorySites('work', nav.siteOrder.work, nav.catalog!.sites)
      .slice(0, 3)
      .map((s) => s.id),
  ).toEqual(['github', 'notion', 'youtube']);
  expect(nav.favoritesPercent).toBe(45);
  expect(nav.openFolderIds).toEqual(['workspace', 'inspiration']);
  expect(JSON.stringify({ FAVORITES, FAVORITE_CATEGORIES })).toBe(before);
  const withEditedUrl = editWebsite(pref.navigation, 'notion', {
    name: 'Notion',
    url: 'https://www.notion.so/docs?x=1',
    category: 'work',
  });
  expect(
    categorySites(
      'work',
      withEditedUrl.siteOrder.work,
      withEditedUrl.catalog!.sites,
    )
      .slice(0, 3)
      .map((s) => s.id),
  ).toEqual(['github', 'notion', 'youtube']);
});

test('upgrading preserves a saved older catalog, explicit customizations and order', () => {
  const catalog = structuredClone(prototypeNavigation);
  catalog.categories[0]!.name = '我的工作网站';
  catalog.sites[0] = {
    ...catalog.sites[0]!,
    name: '团队代码库',
    url: 'https://github.com/example/',
    logo: { type: 'brand', id: 'github' },
  };
  const navigation = { ...legacy().navigation, catalog };
  const record = { schemaVersion: 2, navigation };
  const restored = parsePreferences(JSON.stringify(record)).navigation;
  expect(restored).toEqual(navigation);
  expect(favoriteCatalog(restored)).toEqual(catalog);
});

test('category IDs survive renaming; empty categories stay configured; populated deletion is refused', () => {
  const initial = legacy().navigation;
  let nav = addCategory(initial, 'new', '资料');
  expect(
    visibleCategories(
      nav.categoryOrder,
      nav.catalog!.categories,
      nav.catalog!.sites,
    ).some((c) => c.id === 'new'),
  ).toBe(false);
  nav = renameCategory(nav, 'work', '工作项目');
  expect(nav.catalog!.sites.filter((s) => s.category === 'work')).toEqual(
    FAVORITES.filter((s) => s.category === 'work'),
  );
  expect(() => deleteCategory(nav, 'work')).toThrow('先');
  nav = deleteCategory(nav, 'new');
  expect(nav.catalog!.categories.some((c) => c.id === 'new')).toBe(false);
  expect(nav.catalog!.sites).toHaveLength(FAVORITES.length);
  expect(() => addCategory(nav, 'all', '全部')).toThrow();
  expect(() => addCategory(nav, 'new', '全部')).toThrow();
  expect(() => renameCategory(nav, 'work', '')).toThrow();
});

test('website edits retain exact URL, icon metadata and rank, and migrations append to the destination', () => {
  let nav: ReturnType<typeof legacy>['navigation'] = {
    ...legacy().navigation,
    catalog: compactNavigation,
  };
  const before = categorySites(
    'work',
    nav.siteOrder.work,
    compactNavigation.sites,
  );
  nav = editWebsite(nav, 'github', {
    name: '代码仓库',
    url: 'https://github.com/',
    category: 'work',
  });
  const github = nav.catalog!.sites.find((s) => s.id === 'github')!;
  expect(github).toMatchObject({
    mark: 'GH',
    tone: 'neutral',
    icon: 'GitHub',
    url: 'https://github.com/',
    order: FAVORITES.find((s) => s.id === 'github')!.order,
  });
  expect(
    categorySites('work', nav.siteOrder.work, nav.catalog!.sites).map(
      (s) => s.id,
    ),
  ).toEqual(before.map((s) => s.id));
  const destination = categorySites(
    'design',
    nav.siteOrder.design,
    nav.catalog!.sites,
  ).map((s) => s.id);
  nav = editWebsite(nav, 'github', {
    name: '代码仓库',
    url: 'https://github.com/',
    category: 'design',
  });
  expect(nav.siteOrder.work).not.toContain('github');
  expect(nav.siteOrder.design).toEqual([...destination, 'github']);
  nav = deleteWebsite(nav, 'github');
  expect(nav.siteOrder.design).not.toContain('github');
  expect(nav.catalog!.sites.some((s) => s.id === 'github')).toBe(false);
});

test('website validation accepts explicit web and local URLs without normalization and rejects invalid schemes', () => {
  for (const value of [
    'HTTPS://www.Example.com:443/docs/%2f?x=1#Top',
    'http://localhost:8080/docs',
    'http://192.168.5.112:5173/',
    'https://[::1]:8443/docs',
    'https://内部主机/docs',
  ])
    expect(validateWebsiteUrl(value)).toBe(value);
  expect(validateWebsiteUrl('example.com/docs')).toBe(
    'https://example.com/docs',
  );
  for (const value of [
    '',
    'hello world',
    'not-a-url',
    'javascript:alert(1)',
    'data:text/html,hello',
    'file:///etc/passwd',
    'https://',
    'https://999.999.999.999/',
  ])
    expect(() => validateWebsiteUrl(value)).toThrow();
});

test('reordering merges concurrent additions and ignores stale IDs; reload retains canonical custom order', () => {
  let nav = addCategory(legacy().navigation, 'new', '资料');
  nav = addWebsite(nav, 'a', {
    name: 'A',
    url: 'https://example.com/a',
    category: 'new',
  });
  nav = addWebsite(nav, 'b', {
    name: 'B',
    url: 'https://example.com/b',
    category: 'new',
  });
  nav = addWebsite(nav, 'c', {
    name: 'C',
    url: 'https://example.com/c',
    category: 'new',
  });
  nav = reorderWebsites(nav, 'new', ['b', 'removed', 'a', 'b']);
  const restored = parsePreferences(
    JSON.stringify({ ...legacy(), navigation: nav }),
  );
  expect(
    categorySites(
      'new',
      restored.navigation.siteOrder.new,
      restored.navigation.catalog!.sites,
    ).map((s) => s.id),
  ).toEqual(['b', 'a', 'c']);
  expect(restored.engine).toBe('bing');
  expect(restored.background).toBe('pine');
  expect(PREFERENCES_KEY).toBe('oripel:preferences:v2');
});

test('duplicate URLs remain distinct stored sites while search only deduplicates presentation', () => {
  let nav = addCategory(legacy().navigation, 'new', '资料');
  nav = addWebsite(nav, 'one', {
    name: '重复网址一',
    url: 'https://same.example/docs',
    category: 'new',
  });
  nav = addWebsite(nav, 'two', {
    name: '重复网址二',
    url: 'https://same.example/docs',
    category: 'new',
  });
  expect(
    nav.catalog!.sites.filter((s) => s.url === 'https://same.example/docs'),
  ).toHaveLength(2);
  expect(
    getSearchSuggestions('重复网址', {
      favorites: nav.catalog!.sites,
      bookmarks: [],
    })[0]!.items,
  ).toHaveLength(1);
});

test('explicit empty catalogs never resurrect defaults and legacy orphan URLs are retained in concrete categories', () => {
  const empty = parsePreferences(
    JSON.stringify({ navigation: { catalog: { categories: [], sites: [] } } }),
  );
  expect(favoriteCatalog(empty.navigation)).toEqual({
    categories: [],
    sites: [],
  });
  const imported = parseFavoriteCatalog({
    categories: [{ id: 'all', name: '全部', order: 0 }],
    sites: [
      {
        id: 'site',
        name: '保留',
        url: 'http://localhost:123/docs?q=1',
        category: 'all',
        mark: '保',
        tone: 'blue',
      },
      {
        id: 'site',
        name: '另一条',
        url: 'https://same.example/',
        category: 'missing',
      },
    ],
  })!;
  expect(imported.sites).toHaveLength(2);
  expect(imported.sites[0]!.url).toBe('http://localhost:123/docs?q=1');
  expect(new Set(imported.sites.map((s) => s.id)).size).toBe(2);
  expect(imported.categories.every((c) => c.id !== 'all')).toBe(true);
  expect(
    imported.sites.every((s) =>
      imported.categories.some((c) => c.id === s.category),
    ),
  ).toBe(true);
});

test('default category remains the first ordered nonempty category after edits and deletion', () => {
  let nav = addCategory(
    { ...legacy().navigation, catalog: compactNavigation },
    'empty',
    '空分类',
  );
  nav = { ...nav, categoryOrder: ['empty', 'daily', 'design', 'work'] };
  const catalog = favoriteCatalog(nav);
  expect(orderedCategories(nav.categoryOrder, catalog.categories)[0]!.id).toBe(
    'empty',
  );
  expect(
    visibleCategories(nav.categoryOrder, catalog.categories, catalog.sites)[0]!
      .id,
  ).toBe('daily');
  const sites = catalog.sites.filter((s) => s.category === 'daily');
  for (const site of sites) nav = deleteWebsite(nav, site.id);
  expect(
    visibleCategories(
      nav.categoryOrder,
      nav.catalog!.categories,
      nav.catalog!.sites,
    )[0]!.id,
  ).toBe('design');
});
