import {
  selectBackgroundMode,
  selectBackgroundPreset,
} from './settings-helpers';
import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import {
  DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import {
  addCategory,
  addWebsite,
  deleteWebsite,
} from '../packages/core/src/favorite-catalog';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import {
  enterSettings,
  openWallpaperSettings,
  returnHome,
} from './settings-helpers';

const initial = JSON.stringify({
  ...DEFAULT_PREFERENCES,
  schemaVersion: 2,
  onlineSuggestions: false,
  futureField: { preserve: true },
});
function isolatedStore() {
  const records = new Map([
    [PREFERENCES_KEY, initial],
    [LEGACY_PREFERENCES_KEY, '{"backup":true}'],
  ]);
  let readFailure: string | null = null;
  let writeFailure: string | null = null;
  const store = createPreferencesStore(() => ({
    getItem(key) {
      if (readFailure) throw new DOMException('Read blocked', readFailure);
      return records.get(key) ?? null;
    },
    setItem(key, value) {
      if (writeFailure) throw new DOMException('Write blocked', writeFailure);
      records.set(key, value);
    },
  }));
  return {
    store,
    records,
    failRead: (name: string | null) => (readFailure = name),
    failWrite: (name: string | null) => (writeFailure = name),
  };
}

for (const name of ['QuotaExceededError', 'SecurityError', 'UnknownError']) {
  test(`${name} retains unsaved changes and a stable write error until a real successful retry`, () => {
    const { store, records, failWrite } = isolatedStore();
    expect(store.getSaveStatus().state).toBe('saved');
    failWrite(name);
    expect(store.update({ background: 'pine' })).toBe(false);
    const failure = store.getSaveStatus();
    expect(failure).toMatchObject({
      state: 'unsaved',
      hasUnsavedChanges: true,
      readError: null,
      writeError: { operation: 'write', name, key: PREFERENCES_KEY },
    });
    expect(store.getSnapshot().background).toBe('pine');
    expect(store.retry()).toBe(false);
    expect(store.getSaveStatus()).toBe(failure);
    expect(records.get(PREFERENCES_KEY)).toBe(initial);
    failWrite(null);
    expect(store.retry()).toBe(true);
    expect(store.getSaveStatus()).toMatchObject({
      state: 'saved',
      hasUnsavedChanges: false,
      writeError: null,
    });
    expect(JSON.parse(records.get(PREFERENCES_KEY)!).background).toBe('pine');
    expect(records.get(LEGACY_PREFERENCES_KEY)).toBe('{"backup":true}');
  });
}

test('read and write failures remain separate and a successful read never acknowledges an unsaved write', () => {
  const { store, failRead, failWrite } = isolatedStore();
  store.getSnapshot();
  failWrite('QuotaExceededError');
  store.update({ engine: 'bing' });
  failRead('SecurityError');
  expect(store.getSaveStatus()).toMatchObject({
    state: 'unsaved',
    readError: { operation: 'read', name: 'SecurityError' },
    writeError: { operation: 'write', name: 'QuotaExceededError' },
  });
  failRead(null);
  expect(store.getSaveStatus()).toMatchObject({
    state: 'unsaved',
    hasUnsavedChanges: true,
    readError: null,
    writeError: { name: 'QuotaExceededError' },
  });
  failWrite(null);
  expect(store.retry()).toBe(true);
  expect(store.getSaveStatus().state).toBe('saved');
});

test('unavailable storage without edits is distinct from unsaved changes and recovers without losing unread settings', () => {
  const { store, records, failRead } = isolatedStore();
  records.set(
    PREFERENCES_KEY,
    JSON.stringify({
      ...JSON.parse(initial),
      background: 'pine',
      engine: 'duckduckgo',
    }),
  );
  failRead('SecurityError');
  const blocked = store.getSaveStatus();
  expect(blocked).toMatchObject({
    state: 'unavailable',
    hasUnsavedChanges: false,
    readError: { operation: 'read' },
    writeError: null,
  });
  expect(store.getSaveStatus()).toBe(blocked);
  expect(store.update({ onlineSuggestions: true })).toBe(false);
  expect(store.getSaveStatus().state).toBe('unsaved');
  failRead(null);
  expect(store.getSnapshot()).toMatchObject({
    background: 'pine',
    engine: 'duckduckgo',
    onlineSuggestions: true,
  });
  expect(store.getSaveStatus().hasUnsavedChanges).toBe(true);
  expect(store.retry()).toBe(true);
  expect(store.getSaveStatus().state).toBe('saved');
});

test('other-tab updates merge unrelated preferences without erasing or acknowledging pending local changes', () => {
  const { store, records, failWrite } = isolatedStore();
  store.getSnapshot();
  failWrite('QuotaExceededError');
  store.update({ background: 'pine' });
  records.set(
    PREFERENCES_KEY,
    JSON.stringify({
      ...JSON.parse(initial),
      engine: 'bing',
      newFutureField: { untouched: ['yes'] },
    }),
  );
  expect(store.getSnapshot()).toMatchObject({
    background: 'pine',
    engine: 'bing',
  });
  expect(store.getSaveStatus()).toMatchObject({
    state: 'unsaved',
    hasUnsavedChanges: true,
  });
  failWrite(null);
  store.update({ onlineSuggestions: true });
  expect(store.getSaveStatus().state).toBe('saved');
  expect(JSON.parse(records.get(PREFERENCES_KEY)!)).toMatchObject({
    background: 'pine',
    engine: 'bing',
    onlineSuggestions: true,
    schemaVersion: 2,
    futureField: { preserve: true },
    newFutureField: { untouched: ['yes'] },
  });
});

test('navigation fields synchronize independently and same-field remote changes do not silently discard local edits', () => {
  const { store, records, failWrite } = isolatedStore();
  store.getSnapshot();
  failWrite('QuotaExceededError');
  store.update((current) => ({
    navigation: { ...current.navigation, openFolderIds: ['inspiration'] },
  }));
  const remote = JSON.parse(initial);
  remote.navigation.favoritesPercent = 43;
  remote.navigation.openFolderIds = ['reading'];
  remote.navigation.categoryOrder = ['daily', 'work'];
  records.set(PREFERENCES_KEY, JSON.stringify(remote));
  expect(store.getSnapshot().navigation).toMatchObject({
    favoritesPercent: 43,
    categoryOrder: ['daily', 'work'],
    openFolderIds: ['inspiration'],
  });
  expect(store.getSaveStatus().state).toBe('unsaved');
  failWrite(null);
  expect(store.retry()).toBe(true);
  expect(JSON.parse(records.get(PREFERENCES_KEY)!).navigation).toMatchObject({
    favoritesPercent: 43,
    categoryOrder: ['daily', 'work'],
    openFolderIds: ['inspiration'],
  });
});

test('online suggestions and catalog CRUD share the same pending status and survive a later successful save', () => {
  const { store, records, failWrite } = isolatedStore();
  store.getSnapshot();
  failWrite('QuotaExceededError');
  expect(store.update({ onlineSuggestions: true })).toBe(false);
  expect(
    store.update((current) => ({
      navigation: addCategory(current.navigation, 'unsaved', '暂存分类'),
    })),
  ).toBe(false);
  expect(
    store.update((current) => ({
      navigation: addWebsite(current.navigation, 'temporary', {
        name: '临时网站',
        url: 'https://example.com/docs',
        category: 'unsaved',
      }),
    })),
  ).toBe(false);
  expect(
    store
      .getSnapshot()
      .navigation.catalog!.sites.some((site) => site.id === 'temporary'),
  ).toBe(true);
  expect(
    store.update((current) => ({
      navigation: deleteWebsite(current.navigation, 'temporary'),
    })),
  ).toBe(false);
  expect(store.getSaveStatus().state).toBe('unsaved');
  expect(records.get(PREFERENCES_KEY)).toBe(initial);
  failWrite(null);
  expect(store.retry()).toBe(true);
  expect(store.getSaveStatus().state).toBe('saved');
  expect(
    JSON.parse(records.get(PREFERENCES_KEY)!).navigation.catalog.categories,
  ).toContainEqual({ id: 'unsaved', name: '暂存分类', order: 10 });
});

test('protected future or damaged data cannot be falsely acknowledged by retry', () => {
  for (const raw of [
    '{invalid',
    JSON.stringify({ ...JSON.parse(initial), schemaVersion: 3 }),
  ]) {
    const { store, records } = isolatedStore();
    records.set(PREFERENCES_KEY, raw);
    expect(store.getSaveStatus()).toMatchObject({
      state: 'unavailable',
      protectionError: { operation: 'protection' },
    });
    expect(store.update({ engine: 'bing' })).toBe(false);
    expect(store.retry()).toBe(false);
    expect(store.getSaveStatus().hasUnsavedChanges).toBe(true);
    expect(records.get(PREFERENCES_KEY)).toBe(raw);
  }
});

test('a migration write error is reported separately and retry keeps the original v1 backup', () => {
  const { store, records, failWrite } = isolatedStore();
  records.delete(PREFERENCES_KEY);
  records.set(LEGACY_PREFERENCES_KEY, initial);
  failWrite('QuotaExceededError');
  expect(store.getSaveStatus()).toMatchObject({
    state: 'unavailable',
    hasUnsavedChanges: false,
    writeError: { operation: 'migration', kind: 'quota' },
  });
  failWrite(null);
  expect(store.retry()).toBe(true);
  expect(store.getSaveStatus().state).toBe('saved');
  expect(records.get(LEGACY_PREFERENCES_KEY)).toBe(initial);
});

declare global {
  interface Window {
    fffTestStorageFailure: { read: string | null; write: string | null };
  }
}
async function installFailureControl(page: Page, read: string | null = null) {
  await page.addInitScript(
    ({ key, raw, read }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
      window.fffTestStorageFailure = { read, write: null };
      const get = Storage.prototype.getItem;
      const set = Storage.prototype.setItem;
      Storage.prototype.getItem = function (name) {
        if (name === key && window.fffTestStorageFailure.read)
          throw new DOMException(
            'Test read failure',
            window.fffTestStorageFailure.read,
          );
        return get.call(this, name);
      };
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.fffTestStorageFailure.write)
          throw new DOMException(
            'Test write failure',
            window.fffTestStorageFailure.write,
          );
        return set.call(this, name, value);
      };
    },
    { key: PREFERENCES_KEY, raw: initial, read },
  );
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
}
const notice = (page: Page) => page.getByTestId('preference-save-notice');
const stored = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );
async function failWrites(
  page: Page,
  name: string | null = 'QuotaExceededError',
) {
  await page.evaluate((name) => {
    window.fffTestStorageFailure.write = name;
  }, name);
}
async function assertWarning(page: Page) {
  await expect(notice(page)).toHaveCount(1);
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toHaveAttribute('data-save-state', 'unsaved');
  await expect(notice(page)).toContainText(
    '部分修改尚未保存，刷新页面后可能丢失。',
  );
}

test('wallpaper failure stays visible on settings and home, reserves content space, and retries the actual pending value', async ({
  page,
}) => {
  await installFailureControl(page);
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await openWallpaperSettings(page);
  await failWrites(page);
  await selectBackgroundPreset(page, '云白');
  await assertWarning(page);
  await expect(notice(page)).toContainText('浏览器存储空间不足。');
  expect((await stored(page)).background).toBe('ink');
  await mkdir('.output', { recursive: true });
  const browser = test.info().project.use.browserName ?? 'chromium';
  await page.screenshot({
    path: `.output/save-failure-settings-${browser}.png`,
  });
  const bounds = (await notice(page).boundingBox())!;
  const controls = (await page
    .getByRole('radio', { name: '使用云白背景' })
    .boundingBox())!;
  expect(controls.y + controls.height).toBeLessThanOrEqual(bounds.y);
  await returnHome(page);
  await assertWarning(page);
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeFocused();
  await page.screenshot({ path: `.output/save-failure-home-${browser}.png` });
  await failWrites(page, null);
  await notice(page).getByRole('button', { name: '重试保存' }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(
    page.getByRole('combobox', { name: '搜索或输入网址' }),
  ).toBeFocused();
  expect((await stored(page)).backgroundSettings).toMatchObject({
    color: '#eef0f2',
    followTheme: false,
  });
  await page.reload();
  expect((await stored(page)).backgroundSettings).toMatchObject({
    color: '#eef0f2',
    followTheme: false,
  });
  await expect(notice(page)).toHaveCount(0);
});

test('engine failures keep one persistent notice, preserve native input focus, and refresh restores only the saved engine', async ({
  page,
}) => {
  await installFailureControl(page);
  await page.goto('/');
  await failWrites(page, 'SecurityError');
  for (const engine of ['Bing', 'DuckDuckGo', 'Bing']) {
    await page.getByRole('button', { name: /^切换搜索引擎/ }).click();
    await page.getByRole('option', { name: engine, exact: true }).click();
    await assertWarning(page);
    await expect(
      page.getByRole('combobox', { name: '搜索或输入网址' }),
    ).toBeFocused();
  }
  expect((await stored(page)).engine).toBe('google');
  await expect(notice(page)).toContainText('浏览器阻止了本地存储访问。');
  await page.clock.install();
  await page.clock.runFor(60_000);
  await assertWarning(page);
  await page.reload();
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 Google' }),
  ).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('category reorder, split resizing and bookmark expansion all accumulate into one recoverable pending save', async ({
  page,
}) => {
  await installFailureControl(page);
  await page.goto('/');
  await failWrites(page);
  const from = (await page
    .getByRole('tab', { name: '日常', exact: true })
    .boundingBox())!;
  const to = (await page
    .getByRole('tab', { name: '工作', exact: true })
    .boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await assertWarning(page);
  await expect(
    page.getByRole('tablist', { name: '常用网站分类' }).getByRole('tab'),
  ).toHaveText(['日常', '工作', '设计']);
  const divider = page.getByRole('separator', {
    name: '调整网站与书签区域高度',
  });
  const before = (await divider.boundingBox())!.y;
  await divider.focus();
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => (await divider.boundingBox())!.y)
    .toBeLessThan(before);
  await page.getByRole('button', { name: '工作空间', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '工作空间', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  await assertWarning(page);
  expect((await stored(page)).navigation).toMatchObject({
    categoryOrder: [],
    favoritesPercent: null,
    openFolderIds: ['workspace'],
  });
  await failWrites(page, null);
  await notice(page).getByRole('button', { name: '重试保存' }).click();
  await expect(notice(page)).toHaveCount(0);
  expect((await stored(page)).navigation).toMatchObject({
    categoryOrder: ['daily', 'work', 'design'],
    openFolderIds: [],
  });
  expect((await stored(page)).navigation.favoritesPercent).toBeLessThan(60);
  await page.reload();
  await expect(
    page.getByRole('tab', { name: '日常', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('button', { name: '工作空间', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
});

test('management failures use the shared notice without a stale saved message and later save the catalog', async ({
  page,
}) => {
  await installFailureControl(page);
  await page.goto('/');
  await enterSettings(page);
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name: '网站与分类', exact: true })
    .click();
  await failWrites(page);
  await page.getByRole('button', { name: '新增分类', exact: true }).click();
  await page.getByLabel('分类名称', { exact: true }).fill('尚未保存的分类');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await assertWarning(page);
  await expect(page.getByRole('list', { name: '分类列表' })).toContainText(
    '尚未保存的分类',
  );
  await expect(page.getByText('已保存。', { exact: true })).toHaveCount(0);
  expect((await stored(page)).navigation.catalog).toBeUndefined();
  await page.getByRole('tab', { name: '网站管理', exact: true }).click();
  await page.getByRole('combobox', { name: '管理分类', exact: true }).click();
  await page.getByRole('option', { name: '工作', exact: true }).click();
  await page
    .getByRole('button', { name: '编辑网站 GitHub', exact: true })
    .click();
  await page.getByLabel('网站名称', { exact: true }).fill('未保存的仓库');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await assertWarning(page);
  await returnHome(page);
  await expect(
    page.getByRole('link', { name: '未保存的仓库', exact: true }),
  ).toBeVisible();
  await failWrites(page, null);
  await notice(page).getByRole('button', { name: '重试保存' }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(
    (await stored(page)).navigation.catalog.sites.find(
      (site: { id: string }) => site.id === 'github',
    ).name,
  ).toBe('未保存的仓库');
});

test('real other-tab storage events preserve local pending edits and never clear the warning prematurely', async ({
  page,
  context,
}) => {
  await installFailureControl(page);
  await page.goto('/');
  await openWallpaperSettings(page);
  await failWrites(page);
  await selectBackgroundPreset(page, '云白');
  await returnHome(page);
  const next = await context.newPage();
  await useNavigationFixture(next, compactNavigation);
  await mockSuggestions(next);
  await next.goto('/');
  await next.getByRole('button', { name: /^切换搜索引擎/ }).click();
  await next.getByRole('option', { name: 'Bing', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '切换搜索引擎，当前 Bing' }),
  ).toBeVisible();
  await assertWarning(page);
  expect((await stored(page)).background).toBe('ink');
  // Inspect the synchronized solid mode without changing the pending value.
  await enterSettings(page);
  await expect(
    page.getByRole('radio', { name: '使用云白背景' }),
  ).toHaveAttribute('aria-checked', 'true');
  await failWrites(page, null);
  await notice(page).getByRole('button', { name: '重试保存' }).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await stored(page)).toMatchObject({
    backgroundSettings: { color: '#eef0f2', followTheme: false },
    engine: 'bing',
  });
  await enterSettings(next);
  await expect(
    next.getByRole('radio', { name: '使用云白背景' }),
  ).toHaveAttribute('aria-checked', 'true');
  await next.close();
});

test('initial read blocking is reported as a read failure and recovers only after actual access succeeds', async ({
  page,
}) => {
  await installFailureControl(page, 'SecurityError');
  await page.goto('/');
  await expect(notice(page)).toHaveAttribute('data-save-state', 'unavailable');
  await expect(notice(page)).toHaveAttribute('data-error-operation', 'read');
  await expect(notice(page)).toContainText('读取失败');
  await notice(page).getByRole('button', { name: '重试', exact: true }).click();
  await expect(notice(page)).toBeVisible();
  await page.evaluate(() => {
    window.fffTestStorageFailure.read = null;
  });
  await notice(page).getByRole('button', { name: '重试', exact: true }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('the narrow layout keeps one notice and accessible settings controls without horizontal overflow', async ({
  page,
}) => {
  await installFailureControl(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: '打开资源导航', exact: true }).click();
  await openWallpaperSettings(page);
  await failWrites(page);
  await selectBackgroundMode(page, '纯色');
  const option = page.getByRole('radio', { name: '使用云白背景' });
  await option.click();
  await assertWarning(page);
  await option.scrollIntoViewIfNeeded();
  expect(
    await option.evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      return node.contains(
        document.elementFromPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        ),
      );
    }),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
