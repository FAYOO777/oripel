import { test, expect, type Page } from '@playwright/test';
import {
  DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
  parseLayoutPreferences,
  parsePreferences,
} from '../packages/core/src/preferences';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import { renameCategory } from '../packages/core/src/favorite-catalog';
import { categorySites } from '../packages/core/src/navigation';
import { enterSettings, returnHome } from './settings-helpers';
import { useBookmarkFixture } from './navigation-fixture';

const legacy = {
  sidebarMode: 'hover',
  background: 'pine',
  engine: 'bing',
  enabledEngineIds: ['duckduckgo', 'bing'],
  onlineSuggestions: false,
  futureFeature: { enabled: true, options: ['keep', 'these'] },
  navigation: {
    categoryOrder: ['empty', 'projects', 'research'],
    siteOrder: { projects: ['project-b', 'project-a'], research: ['guide'] },
    favoritesPercent: 47,
    openFolderIds: ['workspace', 'inspiration'],
    futureTree: { version: 'next', indentation: 20 },
    catalog: {
      metadata: { importedFrom: 'user-backup', revision: 7 },
      categories: [
        { id: 'research', name: '自定义资料', order: 0, colorHint: 'quiet' },
        { id: 'projects', name: '工作项目', order: 1 },
        { id: 'empty', name: '保留空分类', order: 2 },
      ],
      sites: [
        {
          id: 'project-a',
          category: 'projects',
          name: '个人项目',
          url: 'https://www.example.com:8443/docs/guide?q=a%20b&lang=zh#intro',
          icon: 'GitHub',
          mark: '项',
          tone: 'violet',
          order: 5,
          futureIcon: { source: 'local', checksum: 'abc' },
        },
        {
          id: 'project-b',
          category: 'projects',
          name: '团队仓库',
          url: 'https://github.com/example/team/',
          mark: '团',
          tone: 'neutral',
          order: 3,
        },
        {
          id: 'guide',
          category: 'research',
          name: '学习指南',
          url: 'https://react.dev/learn',
          mark: '学',
          tone: 'blue',
          order: 0,
        },
      ],
    },
  },
};
const legacyRaw = JSON.stringify(legacy, null, 2);

// No browser/user storage is touched by the data-layer tests.
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: { key: string; value: string }[] = [];
  let failReads = false;
  let failWrites = false;
  const storage = {
    getItem(key: string) {
      if (failReads) throw new Error('Storage unavailable');
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (failWrites) throw new Error('Quota exceeded');
      data.set(key, value);
      writes.push({ key, value });
    },
  };
  return {
    data,
    writes,
    store: () => createPreferencesStore(() => storage),
    failReads: (value: boolean) => (failReads = value),
    failWrites: (value: boolean) => (failWrites = value),
  };
}

test('v1 migration copies all custom collections and preferences without rewriting its raw backup', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  const store = storage.store();
  const snapshot = store.getSnapshot();
  expect(snapshot).toEqual({
    ...legacy,
    onboardingCompleted: true,
    language: 'system',
    themeMode: 'dark',
    themePalette: 'default',
    aiShareCatalog: false,
    aiShareBookmarks: false,
    aiThinking: true,
    aiProvider: 'deepseek',
    aiModels: {},
    aiBaseUrls: {},
    identity: {
      favicon: null,
      tabTitle: '',
      wordmark: '',
      wordmarkColor: '',
      wordmarkFont: '',
    },
    engineOrder: [
      'duckduckgo',
      'bing',
      ...(DEFAULT_PREFERENCES.engineOrder ?? []).filter(
        (id) => id !== 'duckduckgo' && id !== 'bing',
      ),
    ],
    searchOpenMode: 'current',
    customSearchEngines: [],
    layout: {
      navigationWidth: 'standard',
      searchWidth: 'standard',
      aiSize: 'medium',
      cardRadius: 10,
      navigationSide: 'left',
      mirrorRightLayout: false,
    },
  });
  expect(
    categorySites(
      'projects',
      snapshot.navigation.siteOrder.projects,
      snapshot.navigation.catalog!.sites,
    ).map((site) => site.id),
  ).toEqual(['project-b', 'project-a']);
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
  expect(JSON.parse(storage.data.get(PREFERENCES_KEY)!)).toEqual({
    ...legacy,
    schemaVersion: 2,
  });
  expect(storage.writes.map((write) => write.key)).toEqual([PREFERENCES_KEY]);
  expect(store.getSnapshot()).toBe(snapshot);
});

test('layout preferences preserve unknown fields and normalize invalid radius, side and mirror values', () => {
  for (const cardRadius of [-1, 17, 10.5, '10', null, NaN])
    expect(
      parseLayoutPreferences({
        cardRadius,
        navigationSide: 'center',
        mirrorRightLayout: 'true',
        future: { enabled: true },
      }),
    ).toEqual({ ...DEFAULT_PREFERENCES.layout, future: { enabled: true } });
  for (const cardRadius of [0, 16])
    expect(
      parseLayoutPreferences({
        cardRadius,
        navigationSide: 'right',
        mirrorRightLayout: true,
      }),
    ).toMatchObject({
      cardRadius,
      navigationSide: 'right',
      mirrorRightLayout: true,
    });
});

test('repeated startup and stale v1 writes never migrate again or overwrite edited v2', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  const store = storage.store();
  expect(store.update({ background: 'ink' })).toBe(true);
  const v2 = storage.data.get(PREFERENCES_KEY);
  const count = storage.writes.length;
  storage.data.set(
    LEGACY_PREFERENCES_KEY,
    JSON.stringify({ engine: 'google' }),
  );
  for (let i = 0; i < 3; i++) {
    const restored = storage.store().getSnapshot();
    expect(restored.background).toBe('ink');
    expect(restored.navigation.catalog).toEqual(legacy.navigation.catalog);
  }
  expect(storage.data.get(PREFERENCES_KEY)).toBe(v2);
  expect(storage.writes).toHaveLength(count);
});

test('an existing empty v2 catalog takes priority over a populated legacy backup', () => {
  const v2 = JSON.stringify({
    schemaVersion: 2,
    navigation: { catalog: { categories: [], sites: [] } },
  });
  const storage = memoryStorage({
    [PREFERENCES_KEY]: v2,
    [LEGACY_PREFERENCES_KEY]: legacyRaw,
  });
  expect(storage.store().getSnapshot().navigation.catalog).toEqual({
    categories: [],
    sites: [],
  });
  expect(storage.data.get(PREFERENCES_KEY)).toBe(v2);
  expect(storage.writes).toEqual([]);
});

test('fresh installations initialize v2 once without creating a legacy record', () => {
  const storage = memoryStorage();
  const first = storage.store().getSnapshot();
  expect(first.navigation.catalog).toBeUndefined();
  expect(first.onboardingCompleted).toBe(false);
  const reopened = storage.store().getSnapshot();
  expect(reopened.navigation.catalog).toBeUndefined();
  expect(reopened.onboardingCompleted).toBe(false);
  expect(JSON.parse(storage.data.get(PREFERENCES_KEY)!)).toEqual({
    schemaVersion: 2,
    onboardingCompleted: false,
  });
  expect(storage.data.has(LEGACY_PREFERENCES_KEY)).toBe(false);
  expect(storage.writes.map(({ key }) => key)).toEqual([PREFERENCES_KEY]);
});

test('an unreadable v2 at startup is preserved instead of being replaced with a legacy backup', () => {
  const storage = memoryStorage({
    [PREFERENCES_KEY]: '{broken-v2',
    [LEGACY_PREFERENCES_KEY]: legacyRaw,
  });
  const store = storage.store();
  store.getSnapshot();
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(storage.data.get(PREFERENCES_KEY)).toBe('{broken-v2');
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
  expect(storage.writes).toEqual([]);
});

test('a v2 created by another page during migration wins the final legacy recheck', () => {
  let v2: string | null = null;
  let reads = 0;
  const winner = JSON.stringify({
    ...legacy,
    background: 'slate',
    schemaVersion: 2,
  });
  const store = createPreferencesStore(() => ({
    getItem(key) {
      if (key === LEGACY_PREFERENCES_KEY) return legacyRaw;
      if (++reads === 2) v2 = winner;
      return v2;
    },
    setItem() {
      throw new Error('Must not overwrite the winner');
    },
  }));
  expect(store.getSnapshot().background).toBe('slate');
  expect(v2).toBe(winner);
});

test('new stores synchronize through v2 and functional updates read the latest other-tab data', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  const first = storage.store();
  const second = storage.store();
  first.getSnapshot();
  second.getSnapshot();
  first.update((current) => ({
    navigation: renameCategory(current.navigation, 'projects', '进行中的项目'),
  }));
  second.update({ engine: 'duckduckgo' });
  expect(first.getSnapshot().engine).toBe('duckduckgo');
  expect(second.getSnapshot().navigation.catalog!.categories[1]!.name).toBe(
    '进行中的项目',
  );
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
});

test('ordinary preferences and collection edits retain unknown root, navigation, catalog and record fields', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  const store = storage.store();
  store.update({ onlineSuggestions: true });
  store.update((current) => ({
    navigation: renameCategory(current.navigation, 'research', '阅读资料'),
  }));
  const saved = JSON.parse(storage.data.get(PREFERENCES_KEY)!);
  expect(saved.futureFeature).toEqual(legacy.futureFeature);
  expect(saved.navigation.futureTree).toEqual(legacy.navigation.futureTree);
  expect(saved.navigation.catalog.metadata).toEqual(
    legacy.navigation.catalog.metadata,
  );
  expect(saved.navigation.catalog.categories[0].colorHint).toBe('quiet');
  expect(saved.navigation.catalog.sites).toEqual(
    legacy.navigation.catalog.sites,
  );
  expect(storage.store().getSnapshot()).toEqual(
    parsePreferences(JSON.stringify(saved)),
  );
});

for (const key of [LEGACY_PREFERENCES_KEY, PREFERENCES_KEY]) {
  for (const raw of ['{bad json', 'null', '[]', '42']) {
    test(`${key} unreadable record ${raw} is preserved and blocks destructive writes`, () => {
      const storage = memoryStorage({ [key]: raw });
      const store = storage.store();
      store.getSnapshot();
      expect(store.update({ engine: 'bing' })).toBe(false);
      expect(storage.data.get(key)).toBe(raw);
      expect(storage.writes).toEqual([]);
    });
  }
}

test('malformed existing v2 never falls back to v1; later corruption retains the last readable collection', () => {
  const storage = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ ...legacy, schemaVersion: 2 }),
    [LEGACY_PREFERENCES_KEY]: JSON.stringify({ engine: 'google' }),
  });
  const store = storage.store();
  const good = store.getSnapshot();
  storage.data.set(PREFERENCES_KEY, '{broken');
  expect(store.getSnapshot()).toBe(good);
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  expect(storage.data.get(PREFERENCES_KEY)).toBe('{broken');
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(
    JSON.stringify({ engine: 'google' }),
  );
  expect(storage.writes).toEqual([]);
});

test('missing legacy fields get compatible defaults without materializing or reordering websites', () => {
  const raw = JSON.stringify({
    engine: 'bing',
    navigation: { categoryOrder: ['design', 'work'] },
  });
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: raw });
  const preferences = storage.store().getSnapshot();
  expect(preferences.engine).toBe('bing');
  expect(preferences.background).toBe('ink');
  expect(preferences.navigation.categoryOrder).toEqual(['design', 'work']);
  expect(preferences.navigation.catalog).toBeUndefined();
  expect(JSON.parse(storage.data.get(PREFERENCES_KEY)!)).toEqual({
    schemaVersion: 2,
    engine: 'bing',
    navigation: { categoryOrder: ['design', 'work'] },
  });
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(raw);
});

test('incomplete collection shapes are write-protected instead of being saved as defaults', () => {
  for (const catalog of [
    { sites: legacy.navigation.catalog.sites },
    { categories: [], sites: [null] },
  ]) {
    const raw = JSON.stringify({ navigation: { catalog } });
    const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: raw });
    const store = storage.store();
    store.getSnapshot();
    expect(store.update({ engine: 'bing' })).toBe(false);
    expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(raw);
    expect(storage.data.has(PREFERENCES_KEY)).toBe(false);
    expect(storage.writes).toEqual([]);
  }
});

test('later structural corruption retains the last readable collection just like invalid JSON', () => {
  const storage = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ ...legacy, schemaVersion: 2 }),
  });
  const store = storage.store();
  const good = store.getSnapshot();
  const broken = JSON.stringify({
    ...legacy,
    navigation: { catalog: { sites: legacy.navigation.catalog.sites } },
  });
  storage.data.set(PREFERENCES_KEY, broken);
  expect(store.getSnapshot()).toBe(good);
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  expect(storage.data.get(PREFERENCES_KEY)).toBe(broken);
  expect(storage.writes).toEqual([]);
});

test('future schema versions remain readable where possible but cannot be overwritten or migrated', () => {
  for (const key of [PREFERENCES_KEY, LEGACY_PREFERENCES_KEY]) {
    const raw = JSON.stringify({
      ...legacy,
      schemaVersion: 3,
      futureFeature: { opaque: ['new schema'] },
    });
    const storage = memoryStorage({ [key]: raw });
    const store = storage.store();
    expect(store.getSnapshot().navigation.catalog).toEqual(
      legacy.navigation.catalog,
    );
    expect(store.update({ background: 'ink' })).toBe(false);
    expect(storage.data.get(key)).toBe(raw);
    expect(storage.writes).toEqual([]);
  }
});

test('migration quota failure retains collections in memory and retries v2 without touching v1', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  storage.failWrites(true);
  const store = storage.store();
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(store.getSnapshot().background).toBe('ink');
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
  expect(storage.data.has(PREFERENCES_KEY)).toBe(false);
  // Even a stale old-page write cannot remove this page's retained snapshot.
  storage.data.set(LEGACY_PREFERENCES_KEY, '{}');
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  storage.failWrites(false);
  expect(store.update({ engine: 'duckduckgo' })).toBe(true);
  expect(
    JSON.parse(storage.data.get(PREFERENCES_KEY)!).navigation.catalog,
  ).toEqual(legacy.navigation.catalog);
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe('{}');
});

test('read failures and later write failures never discard the last good collection or overwrite unread data', () => {
  const storage = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ ...legacy, schemaVersion: 2 }),
  });
  const initial = storage.data.get(PREFERENCES_KEY);
  storage.failReads(true);
  const store = storage.store();
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(storage.data.get(PREFERENCES_KEY)).toBe(initial);
  storage.failReads(false);
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  storage.failReads(true);
  expect(store.update({ engine: 'duckduckgo' })).toBe(false);
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  storage.failReads(false);
  storage.failWrites(true);
  expect(store.update({ background: 'slate' })).toBe(false);
  expect(store.getSnapshot().background).toBe('slate');
  expect(storage.data.get(PREFERENCES_KEY)).toBe(initial);
  storage.failWrites(false);
  expect(store.update({ onlineSuggestions: true })).toBe(true);
  expect(storage.store().getSnapshot()).toMatchObject({
    engine: 'duckduckgo',
    background: 'slate',
    navigation: { catalog: legacy.navigation.catalog },
  });
});

test('recovering from an initial storage access failure reads and migrates v1 before any save', () => {
  const storage = memoryStorage({ [LEGACY_PREFERENCES_KEY]: legacyRaw });
  storage.failReads(true);
  const store = storage.store();
  expect(store.update({ background: 'ink' })).toBe(false);
  expect(storage.writes).toEqual([]);
  storage.failReads(false);
  expect(store.getSnapshot().navigation.catalog).toEqual(
    legacy.navigation.catalog,
  );
  expect(store.update({ background: 'slate' })).toBe(true);
  expect(
    JSON.parse(storage.data.get(PREFERENCES_KEY)!).navigation.catalog,
  ).toEqual(legacy.navigation.catalog);
  expect(storage.data.get(LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
});

async function seedLegacy(page: Page) {
  await page.addInitScript(
    ({ key, next, raw }) => {
      if (
        localStorage.getItem(key) === null &&
        localStorage.getItem(next) === null
      )
        localStorage.setItem(key, raw);
    },
    { key: LEGACY_PREFERENCES_KEY, next: PREFERENCES_KEY, raw: legacyRaw },
  );
}
async function openManager(page: Page) {
  await enterSettings(page);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
}
const readRaw = (page: Page, key: string) =>
  page.evaluate((key) => localStorage.getItem(key), key);

test('browser migration keeps home, management and local search on the same catalog across refresh and stale v1 writes', async ({
  page,
  context,
}) => {
  await seedLegacy(page);
  await page.goto('/');
  await expect(
    page
      .getByRole('tabpanel', { name: '工作项目', exact: true })
      .getByRole('link')
      .locator('> span:last-child'),
  ).toHaveText(['团队仓库', '个人项目']);
  await expect(
    page.getByRole('tab', { name: '保留空分类', exact: true }),
  ).toHaveCount(0);
  const v2 = await readRaw(page, PREFERENCES_KEY);
  expect(JSON.parse(v2!)).toEqual({ ...legacy, schemaVersion: 2 });
  expect(await readRaw(page, LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
  const input = page.getByRole('combobox', { name: '搜索或输入网址' });
  await input.fill('个人项目');
  await expect(
    page.getByRole('option', {
      name: /个人项目 example.com:8443\/docs\/guide/,
    }),
  ).toHaveAttribute('href', legacy.navigation.catalog.sites[0]!.url);
  await input.fill('');
  await openManager(page);
  await page.getByRole('tab', { name: '分类管理', exact: true }).click();
  await expect(page.getByRole('list', { name: '分类列表' })).toContainText(
    '保留空分类',
  );
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page
    .getByRole('tablist', { name: '管理分类', exact: true })
    .getByRole('tab', { name: '工作项目', exact: true })
    .click();
  await expect(
    page.getByRole('list', { name: '网站列表' }).getByRole('link'),
  ).toHaveText(['团队仓库', '个人项目']);
  await expect(
    page
      .getByRole('list', { name: '网站列表' })
      .getByRole('link', { name: '个人项目', exact: true }),
  ).toHaveAttribute('href', legacy.navigation.catalog.sites[0]!.url);
  // A separate old page performs a real storage write; the new page hears its event.
  const old = await context.newPage();
  await old.goto('/');
  await old.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          engine: 'google',
          navigation: { categoryOrder: ['work'] },
        }),
      ),
    LEGACY_PREFERENCES_KEY,
  );
  await returnHome(page);
  await expect(
    page.getByRole('link', { name: '个人项目', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 Bing' }),
  ).toBeVisible();
  expect(await readRaw(page, PREFERENCES_KEY)).toBe(v2);
  await page.reload();
  await expect(
    page.getByRole('link', { name: '个人项目', exact: true }),
  ).toBeVisible();
  expect(await readRaw(page, PREFERENCES_KEY)).toBe(v2);
  await old.close();
});

test('browser v2 storage events synchronize live edits and retain unknown fields and the legacy backup', async ({
  page,
  context,
}) => {
  await seedLegacy(page);
  await useBookmarkFixture(page);
  await page.goto('/');
  const next = await context.newPage();
  await useBookmarkFixture(next);
  await next.goto('/');
  await openManager(page);
  await page
    .getByRole('button', { name: '重命名分类 工作项目', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('共享项目');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    next.getByRole('tab', { name: '共享项目', exact: true }),
  ).toBeVisible();
  await returnHome(page);
  await next.getByRole('button', { name: '工作空间', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '工作空间', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  const saved = JSON.parse((await readRaw(page, PREFERENCES_KEY))!);
  expect(saved.futureFeature).toEqual(legacy.futureFeature);
  expect(saved.navigation.futureTree).toEqual(legacy.navigation.futureTree);
  expect(saved.navigation.catalog.metadata).toEqual(
    legacy.navigation.catalog.metadata,
  );
  expect(saved.navigation.catalog.sites).toEqual(
    legacy.navigation.catalog.sites,
  );
  expect(saved.navigation.favoritesPercent).toBe(47);
  expect(saved.navigation.siteOrder).toEqual(legacy.navigation.siteOrder);
  expect(await readRaw(page, LEGACY_PREFERENCES_KEY)).toBe(legacyRaw);
  await next.reload();
  await expect(
    next.getByRole('tab', { name: '共享项目', exact: true }),
  ).toBeVisible();
  await expect(
    next.getByRole('button', { name: '工作空间', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  await next.close();
});

test('browser future schema prevents saves without erasing collections and reports the existing memory-only notice', async ({
  page,
}) => {
  const raw = JSON.stringify({ ...legacy, schemaVersion: 3 });
  await page.addInitScript(({ key, raw }) => localStorage.setItem(key, raw), {
    key: PREFERENCES_KEY,
    raw,
  });
  await page.goto('/');
  await openManager(page);
  await page
    .getByRole('button', { name: '重命名分类 工作项目', exact: true })
    .click();
  await page.getByLabel('分类名称', { exact: true }).fill('临时修改');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    page.getByText('部分修改尚未保存，刷新页面后可能丢失。'),
  ).toBeVisible();
  expect(await readRaw(page, PREFERENCES_KEY)).toBe(raw);
  await returnHome(page);
  await expect(
    page.getByRole('link', { name: '个人项目', exact: true }),
  ).toBeVisible();
});
