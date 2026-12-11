import { test as base, expect, type Page } from './app-test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
} from '../packages/core/src/preferences';
import {
  editWebsite,
  addWebsite,
  favoriteCatalog,
} from '../packages/core/src/favorite-catalog';
import { isWebsiteLogo } from '../packages/core/src/navigation';
import { compactNavigation } from './navigation-fixture';
import { enterSettings, returnHome } from './settings-helpers';

const test = base.extend({
  browser: [
    async ({ playwright, browserName }, use) => {
      const browser = await playwright[browserName].launch(
        browserName === 'chromium' ? { channel: 'chromium' } : {},
      );
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: 'worker' },
  ],
});
const manager = (page: Page) => page.locator('.website-management');
const row = (page: Page) => manager(page).locator('[data-site-id=github]');
const currentSite = async (page: Page) =>
  page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key)!).navigation.catalog.sites.find(
        (site: { id: string }) => site.id === 'github',
      ),
    PREFERENCES_KEY,
  );
async function section(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: '设置导航' })
    .getByRole('button', { name, exact: true })
    .click();
}
async function management(page: Page) {
  await enterSettings(page);
  await section(page, '网站与分类');
  await manager(page)
    .getByRole('tab', { name: '网站管理', exact: true })
    .click();
  await expect(row(page)).toBeVisible();
}
async function editor(page: Page, name = 'GitHub') {
  await manager(page)
    .getByRole('button', { name: `编辑网站 ${name}`, exact: true })
    .click();
  return page.getByRole('dialog', { name: '编辑网站', exact: true });
}
async function picker(page: Page) {
  await page.getByRole('button', { name: '更换图标', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '选择网站图标', exact: true });
  await expect(panel).toBeVisible();
  return panel;
}
async function assetCount(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('oripel');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const query = db
        .transaction('websiteIcons')
        .objectStore('websiteIcons')
        .count();
      return await new Promise<number>((resolve, reject) => {
        query.onsuccess = () => resolve(query.result);
        query.onerror = () => reject(query.error);
      });
    } finally {
      db.close();
    }
  });
}
async function picture(
  page: Page,
  mimeType = 'image/png',
  transparent = false,
) {
  const base64 = await page.evaluate(
    ({ type, transparent }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      if (!transparent) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, 256, 128);
      }
      ctx.fillStyle = '#c94e4e';
      ctx.fillRect(16, 16, 224, 96);
      return canvas.toDataURL(type).split(',')[1]!;
    },
    { type: mimeType, transparent },
  );
  return {
    name: 'logo.png',
    mimeType,
    buffer: Buffer.from(base64, 'base64'),
  };
}
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(6000);
  await page.addInitScript(
    ({ key, preferences }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(preferences));
    },
    {
      key: PREFERENCES_KEY,
      preferences: {
        ...DEFAULT_PREFERENCES,
        navigation: {
          ...DEFAULT_PREFERENCES.navigation,
          catalog: compactNavigation,
        },
      },
    },
  );
});

test('logo fields are optional, validate edits, preserve unknown data and never affect website order or target', () => {
  const pref = parsePreferences(
    JSON.stringify({
      navigation: {
        catalog: compactNavigation,
        categoryOrder: ['design', 'work'],
        siteOrder: { work: ['notion', 'github', 'vercel'] },
      },
    }),
  );
  const original = favoriteCatalog(pref.navigation).sites.find(
    (site) => site.id === 'github',
  )!;
  const changed = editWebsite(pref.navigation, 'github', {
    ...original,
    logo: { type: 'brand', id: 'github' },
  });
  expect(changed.siteOrder.work).toEqual(['notion', 'github', 'vercel']);
  expect(
    changed.catalog!.sites.find((site) => site.id === 'github'),
  ).toMatchObject({ url: original.url, logo: { type: 'brand', id: 'github' } });
  const renamed = editWebsite(changed, 'github', {
    name: '改名',
    url: original.url,
    category: 'work',
  });
  expect(
    renamed.catalog!.sites.find((site) => site.id === 'github')!.logo,
  ).toEqual({ type: 'brand', id: 'github' });
  const reset = editWebsite(renamed, 'github', {
    name: original.name,
    url: original.url,
    category: 'work',
    logo: null,
  });
  expect(
    reset.catalog!.sites.find((site) => site.id === 'github')!.logo,
  ).toBeNull();
  expect(isWebsiteLogo({ type: 'brand', id: '../../bad' })).toBe(false);
  expect(isWebsiteLogo({ type: 'brand', id: 'uniqlo_ja' })).toBe(true);
  expect(() =>
    addWebsite(pref.navigation, 'bad', {
      name: 'bad',
      url: 'https://example.com',
      category: 'work',
      logo: { type: 'brand', id: 'bad/path' },
    }),
  ).toThrow('图标');
  const future = parsePreferences(
    JSON.stringify({
      navigation: {
        catalog: {
          ...compactNavigation,
          sites: compactNavigation.sites.map((site) => ({
            ...site,
            logo: { type: 'future', payload: 42 },
          })),
        },
      },
    }),
  );
  expect(
    editWebsite(future.navigation, 'github', {
      name: 'Renamed',
      url: original.url,
      category: 'work',
    }).catalog!.sites[0]!.logo,
  ).toEqual({ type: 'future', payload: 42 });
});

test('local library is lazy, draft-only, keyboard accessible and synchronized across tabs and all four views', async ({
  page,
  context,
  browserName,
}) => {
  test.setTimeout(90000);
  await mkdir('.output/website-logos', { recursive: true });
  const requests: string[] = [];
  context.on('request', (request) => {
    if (request.url().startsWith('http')) requests.push(request.url());
  });
  await page.goto('/');
  await management(page);
  const original = await currentSite(page);
  expect(requests.some((url) => /oripel-brand-[a-z]-/.test(url))).toBe(false);
  const preview = page.locator('.management-navigation-island');
  await preview.evaluate((node) => {
    node.dataset.testInstance = 'stable';
  });
  let form = await editor(page);
  let panel = await picker(page);
  await expect(
    panel.getByRole('textbox', { name: '搜索图标', exact: true }),
  ).toBeFocused();
  await panel
    .getByRole('textbox', { name: '搜索图标', exact: true })
    .fill('github');
  const github = panel.getByRole('button', {
    name: '选择 GitHub 图标',
    exact: true,
  });
  await expect(
    github.locator('[data-website-logo="brand:github"]'),
  ).toBeVisible();
  await page.screenshot({
    path: `.output/website-logos/${browserName}-picker.png`,
  });
  await github.focus();
  await page.keyboard.press('Enter');
  await expect(
    form.locator('[data-website-logo="brand:github"]'),
  ).toBeVisible();
  expect(await currentSite(page)).toEqual(original);
  await form.getByRole('button', { name: '取消', exact: true }).click();
  expect(await currentSite(page)).toEqual(original);
  form = await editor(page);
  panel = await picker(page);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(form).toBeVisible();
  await expect(
    form.getByRole('button', { name: '更换图标', exact: true }),
  ).toBeFocused();
  panel = await picker(page);
  await panel
    .getByRole('textbox', { name: '搜索图标', exact: true })
    .fill('github');
  await panel
    .getByRole('button', { name: '选择 GitHub 图标', exact: true })
    .click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    row(page).locator('[data-website-logo="brand:github"]'),
  ).toBeVisible();
  await expect(
    preview.locator('[data-website-logo="brand:github"]'),
  ).toBeVisible();
  await expect(preview).toHaveAttribute('data-test-instance', 'stable');
  await section(page, '主题与布局');
  await expect(
    page.locator('.home-preview-navigation [data-website-logo="brand:github"]'),
  ).toBeVisible();
  await page.getByRole('radio', { name: '浅色', exact: true }).click();
  await section(page, '网站与分类');
  await expect(preview).toHaveAttribute('data-test-instance', 'stable');
  await returnHome(page);
  await expect(
    page
      .locator(
        '[data-slot=sidebar-container] [data-website-logo="brand:github"]',
      )
      .filter({ visible: true }),
  ).toBeVisible();
  const sibling = await context.newPage();
  await sibling.goto('/');
  await expect(
    sibling
      .locator(
        '[data-slot=sidebar-container] [data-website-logo="brand:github"]',
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await management(page);
  form = await editor(page);
  panel = await picker(page);
  await panel.getByRole('tab', { name: '通用图标', exact: true }).click();
  await panel
    .getByRole('button', { name: '选择 服务器 图标', exact: true })
    .click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    sibling
      .locator(
        '[data-slot=sidebar-container] [data-website-logo="icon:server"]',
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await sibling.close();
  await page.reload();
  await management(page);
  await expect(
    row(page).locator('[data-website-logo="icon:server"]'),
  ).toBeVisible();
  form = await editor(page);
  await form.getByRole('button', { name: '恢复默认', exact: true }).click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(row(page).locator('[data-website-icon=GitHub]')).toBeVisible();
  expect((await currentSite(page)).logo).toBeNull();
  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  expect(requests.some((url) => /oripel-brand-g/.test(url))).toBe(true);
  expect(requests.some((url) => /oripel-brand-z/.test(url))).toBe(false);
});

test('uploads normalize locally, cancellation leaves no assets and write failures preserve a retryable choice', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90000);
  await page.goto('/');
  await management(page);
  const before = await assetCount(page);
  let form = await editor(page);
  let panel = await picker(page);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  const file = await picture(page);
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles({
    name: 'bad.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  await expect(panel.getByRole('alert')).toContainText('PNG');
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles({
    name: 'fake.png',
    mimeType: 'image/png',
    buffer: Buffer.from('broken'),
  });
  await expect(panel.getByRole('alert')).toContainText('内容有效');
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles(file);
  await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  expect(await assetCount(page)).toBe(before);
  form = await editor(page);
  panel = await picker(page);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles(file);
  await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'websiteIcons')
        throw new DOMException('blocked', 'QuotaExceededError');
      return add.apply(this, args);
    };
    Object.assign(window, {
      restoreIconAdd: () => {
        IDBObjectStore.prototype.add = add;
      },
    });
  });
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('存储空间不足');
  expect(await assetCount(page)).toBe(before);
  expect((await currentSite(page)).logo).toBeUndefined();
  await page.evaluate(() =>
    (window as unknown as { restoreIconAdd: () => void }).restoreIconAdd(),
  );
  await form.getByRole('button', { name: '保存', exact: true }).click();
  const uploaded = row(page).locator('[data-website-logo^="upload:"]');
  await expect(uploaded).toBeVisible();
  expect(await assetCount(page)).toBe(before + 1);
  expect(
    await uploaded.evaluate((image) => [
      (image as HTMLImageElement).naturalWidth,
      (image as HTMLImageElement).naturalHeight,
    ]),
  ).toEqual([128, 64]);
  expect((await currentSite(page)).logo.type).toBe('upload');
  await expect(
    page.locator(
      '.management-navigation-island [data-website-logo^="upload:"]',
    ),
  ).toBeVisible();
  await section(page, '主题与布局');
  await expect(
    page.locator('.home-preview-navigation [data-website-logo^="upload:"]'),
  ).toBeVisible();
  await returnHome(page);
  const homeImage = page
    .locator('[data-slot=sidebar-container] [data-website-logo^="upload:"]')
    .filter({ visible: true });
  await expect(homeImage).toBeVisible();
  expect((await homeImage.boundingBox())!.width).toBe(16);
  await management(page);
  await page.screenshot({
    path: `.output/website-logos/${browserName}-upload.png`,
  });
  await page.reload();
  await management(page);
  await expect(row(page).locator('img')).toBeVisible();
  const previousId = (await currentSite(page)).logo.imageId;
  form = await editor(page);
  panel = await picker(page);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles(file);
  // The old saved image is already visible; wait for the replacement draft to decode.
  await expect(form.locator('[data-website-logo^="upload:"]')).toHaveCount(0);
  await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    Object.assign(window, {
      restoreIconStorage: () => {
        Storage.prototype.setItem = set;
      },
    });
  });
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    row(page).locator(`[data-website-logo="upload:${previousId}"]`),
  ).toHaveCount(0);
  await expect(
    row(page).locator('[data-website-logo^="upload:"]'),
  ).toBeVisible();
  await expect(
    page.getByText('部分修改尚未保存，刷新页面后可能丢失。', { exact: true }),
  ).toBeVisible();
  expect((await currentSite(page)).logo).toEqual({
    type: 'upload',
    imageId: previousId,
  });
  expect(await assetCount(page)).toBe(before + 2);
  await page.evaluate(() =>
    (
      window as unknown as { restoreIconStorage: () => void }
    ).restoreIconStorage(),
  );
  await page.getByRole('button', { name: /重试保存/ }).click();
  await expect(
    page.getByText('部分修改尚未保存，刷新页面后可能丢失。', { exact: true }),
  ).toHaveCount(0);
  expect((await currentSite(page)).logo.type).toBe('upload');
  expect((await currentSite(page)).logo.imageId).not.toBe(previousId);
  // Prior persisted binary data is intentionally retained across replacements.
  expect(await assetCount(page)).toBe(before + 2);
});

test('upload errors stay in the upload tab and a loaded library never offers retry', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90000);
  await mkdir('.output/website-logos', { recursive: true });
  await page.goto('/');
  await management(page);
  const original = await currentSite(page);
  const before = await assetCount(page);
  const form = await editor(page);
  const panel = await picker(page);
  await panel
    .getByRole('textbox', { name: '搜索图标', exact: true })
    .fill('github');
  const github = panel.getByRole('button', {
    name: '选择 GitHub 图标',
    exact: true,
  });
  await expect(github).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles({
    name: 'bad.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  });
  await expect(panel.getByRole('alert')).toContainText('PNG');
  await panel.getByRole('tab', { name: '品牌图标', exact: true }).click();
  await page.screenshot({
    path: `.output/website-logos/${browserName}-upload-error-attribution.png`,
  });
  await expect(github).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(
    panel.getByRole('button', { name: '重试加载', exact: true }),
  ).toHaveCount(0);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('PNG');
  await panel
    .getByLabel('上传网站图标', { exact: true })
    .setInputFiles(await picture(page));
  await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByLabel('上传网站图标', { exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await form.getByRole('button', { name: '取消', exact: true }).click();
  expect(await currentSite(page)).toEqual(original);
  expect(await assetCount(page)).toBe(before);
});

test('library load failure keeps its retry in the library tab while uploads stay usable', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90000);
  await mkdir('.output/website-logos', { recursive: true });
  // The injected failure is expected; it is recorded separately from any
  // other console, network or page error, which must stay empty.
  const pageErrors: string[] = [];
  const injectedConsoleErrors: string[] = [];
  const otherConsoleErrors: string[] = [];
  const injectedFailedRequests: string[] = [];
  const otherFailedRequests: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    const url = message.location()?.url ?? '';
    const entry = url ? `${url} — ${text}` : text;
    (text.includes('oripel-brand-index') || url.includes('oripel-brand-index')
      ? injectedConsoleErrors
      : otherConsoleErrors
    ).push(entry);
  });
  page.on('requestfailed', (request) => {
    const entry = `${request.url()} — ${
      request.failure()?.errorText ?? 'unknown'
    }`;
    (request.url().includes('oripel-brand-index')
      ? injectedFailedRequests
      : otherFailedRequests
    ).push(entry);
  });
  await page.route('**/*oripel-brand-index*', (route) => route.abort());
  await page.goto('/');
  await management(page);
  const before = await assetCount(page);
  const form = await editor(page);
  const panel = await picker(page);
  await expect(
    panel.getByRole('alert').filter({ hasText: '本地图标库' }),
  ).toBeVisible();
  const retry = panel.getByRole('button', { name: '重试加载', exact: true });
  await expect(retry).toBeVisible();
  await expect(
    panel.getByText('正在加载本地图标库…', { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: `.output/website-logos/${browserName}-library-failure.png`,
  });
  // The library failure must not block the independent local upload flow.
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  await page.screenshot({
    path: `.output/website-logos/${browserName}-library-failure-upload.png`,
  });
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await panel
    .getByLabel('上传网站图标', { exact: true })
    .setInputFiles(await picture(page));
  await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
  // Returning to the failed tab still shows the pending library error.
  await panel.getByRole('tab', { name: '品牌图标', exact: true }).click();
  await expect(
    panel.getByRole('alert').filter({ hasText: '本地图标库' }),
  ).toBeVisible();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(
    panel.getByRole('alert').filter({ hasText: '本地图标库' }),
  ).toBeVisible();
  expect(injectedFailedRequests.length).toBeGreaterThan(0);
  expect(otherFailedRequests).toEqual([]);
  expect(otherConsoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  await writeFile(
    `.output/website-logos/${browserName}-library-failure-records.json`,
    JSON.stringify(
      {
        consoleInjected: injectedConsoleErrors,
        consoleOther: otherConsoleErrors,
        requestFailedInjected: injectedFailedRequests,
        requestFailedOther: otherFailedRequests,
        pageErrors,
      },
      null,
      2,
    ),
  );
  expect(await assetCount(page)).toBe(before);
});

test('binary database upgrade preserves wallpaper data; oversized and cancelled decodes never alter a website', async ({
  page,
}) => {
  test.setTimeout(90000);
  // Open an inert page first, so an actual v2 database exists before app code runs.
  await page.route('**/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>isolated migration fixture</title>',
    }),
  );
  await page.goto('/');
  await page.unroute('**/');
  const file = await picture(page);
  await page.evaluate(async (bytes) => {
    const request = indexedDB.open('oripel', 20);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('settings', { keyPath: 'key' });
      request.result
        .createObjectStore('wallpapers', { keyPath: 'id' })
        .createIndex('createdAt', 'createdAt');
      request.result.createObjectStore('wallpaperImages', { keyPath: 'id' });
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction(
      ['settings', 'wallpapers', 'wallpaperImages'],
      'readwrite',
    );
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
    transaction
      .objectStore('settings')
      .put({ key: 'greeting', value: 'original greeting' });
    transaction.objectStore('wallpapers').put({
      id: 'old-wallpaper',
      name: 'original',
      createdAt: 1,
      size: blob.size,
      width: 256,
      height: 128,
      thumbnail: blob,
    });
    transaction
      .objectStore('wallpaperImages')
      .put({ id: 'old-wallpaper', blob });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, Array.from(file.buffer));
  await page.goto('/');
  await management(page);
  const migrated = await page.evaluate(async () => {
    const request = indexedDB.open('oripel');
    const db = await new Promise<IDBDatabase>((resolve) => {
      request.onsuccess = () => resolve(request.result);
    });
    const transaction = db.transaction([
      'settings',
      'wallpapers',
      'wallpaperImages',
    ]);
    const read = (store: string, id: string) =>
      new Promise<unknown>((resolve) => {
        const request = transaction.objectStore(store).get(id);
        request.onsuccess = () => resolve(request.result);
      });
    const [setting, wallpaper, image] = await Promise.all([
      read('settings', 'greeting'),
      read('wallpapers', 'old-wallpaper'),
      read('wallpaperImages', 'old-wallpaper'),
    ]);
    const result = {
      version: db.version,
      stores: [...db.objectStoreNames],
      setting,
      wallpaper: (wallpaper as { name: string }).name,
      bytes: (image as { blob: Blob }).blob.size,
    };
    db.close();
    return result;
  });
  // Dexie expresses version 3 as native IndexedDB version 30.
  expect(migrated.version).toBe(30);
  expect(migrated.stores).toContain('websiteIcons');
  expect(migrated.setting).toEqual({
    key: 'greeting',
    value: 'original greeting',
  });
  expect(migrated.wallpaper).toBe('original');
  expect(migrated.bytes).toBe(file.buffer.length);
  const form = await editor(page);
  const panel = await picker(page);
  await panel.getByRole('tab', { name: '图片与原站', exact: true }).click();
  const input = panel.getByLabel('上传网站图标', { exact: true });
  await input.setInputFiles({
    name: 'too-big.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
  });
  await expect(panel.getByRole('alert')).toContainText('2MB');
  const dimensions = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(dimensions);
  dimensions.writeUInt32BE(4001, 16);
  dimensions.writeUInt32BE(1000, 20);
  await input.setInputFiles({
    name: 'oversized.png',
    mimeType: 'image/png',
    buffer: dimensions,
  });
  await expect(panel.getByRole('alert')).toContainText('400 万');
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    const live = new Set<string>();
    const releases: (() => void)[] = [];
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      live.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      live.delete(url);
      revoke(url);
    };
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      await new Promise<void>((resolve) => releases.push(resolve));
    };
    Object.assign(window, {
      iconDecodeTest: {
        live,
        release: () => {
          HTMLImageElement.prototype.decode = decode;
          releases.forEach((resolve) => resolve());
        },
      },
    });
  });
  await input.setInputFiles(file);
  await expect(panel.getByRole('status')).toHaveText('正在处理图片…');
  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await page.evaluate(() =>
    (
      window as unknown as { iconDecodeTest: { release: () => void } }
    ).iconDecodeTest.release(),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { iconDecodeTest: { live: Set<string> } })
            .iconDecodeTest.live.size,
      ),
    )
    .toBe(0);
  expect(await assetCount(page)).toBe(0);
  expect((await currentSite(page)).logo).toBeUndefined();
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key)!);
    value.navigation.catalog.sites.find(
      (site: { id: string }) => site.id === 'github',
    ).logo = { type: 'upload', id: 'missing' };
    localStorage.setItem(key, JSON.stringify(value));
    dispatchEvent(new StorageEvent('storage', { key }));
  }, PREFERENCES_KEY);
  await expect(row(page).locator('[data-website-icon=GitHub]')).toBeVisible();
  await editor(page);
  await expect(
    page.getByText('图标暂不可用，已显示默认图标；原选择仍保留。', {
      exact: true,
    }),
  ).toBeVisible();
  expect((await currentSite(page)).logo).toEqual({
    type: 'upload',
    id: 'missing',
  });
});

test('catalog batches include underscore slugs, narrow reduced-motion picker fits and JPG/WebP decode as drafts', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/');
  await management(page);
  let form = await editor(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = await picker(page);
  const search = panel.getByRole('textbox', { name: '搜索图标', exact: true });
  await search.fill('');
  const choices = panel.getByRole('button', { name: /^选择 .+ 图标$/ });
  await expect(choices).toHaveCount(60);
  await panel.getByRole('button', { name: /显示更多/ }).click();
  await expect(choices).toHaveCount(120);
  const bounds = (await panel.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  expect(
    await panel.evaluate((node) => getComputedStyle(node).animationName),
  ).toBe('none');
  await search.fill('uniqlo_ja');
  const choice = choices.first();
  await expect(
    choice.locator('[data-website-logo="brand:uniqlo_ja"]'),
  ).toBeVisible();
  await choice.click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  expect((await currentSite(page)).logo).toEqual({
    type: 'brand',
    id: 'uniqlo_ja',
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  for (const type of ['image/jpeg', 'image/webp']) {
    form = await editor(page);
    const upload = await picker(page);
    await upload.getByRole('tab', { name: '图片与原站', exact: true }).click();
    await upload
      .getByLabel('上传网站图标', { exact: true })
      .setInputFiles(await picture(page, type));
    await expect(form.locator('[aria-label="当前图标预览"] img')).toBeVisible();
    await expect(upload.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await form.getByRole('button', { name: '取消', exact: true }).click();
  }
  expect(await assetCount(page)).toBe(0);
  expect((await currentSite(page)).logo).toEqual({
    type: 'brand',
    id: 'uniqlo_ja',
  });
});

test('Monochrome website logos: picker, same-origin favicon, and backup round-trip', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const native = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        location.href,
      );
      if (
        url.origin !== 'https://www.figma.com' &&
        url.origin !== 'https://unrelated.example'
      )
        return native(input, init);
      const calls = JSON.parse(
        sessionStorage.getItem('fixture-favicon-calls') ?? '[]',
      ) as string[];
      calls.push(
        url.origin === 'https://www.figma.com' ? url.pathname : 'cross-origin',
      );
      sessionStorage.setItem('fixture-favicon-calls', JSON.stringify(calls));
      if (
        init?.credentials !== 'omit' ||
        init.redirect !== 'follow' ||
        init.referrerPolicy !== 'no-referrer'
      )
        throw Error('Favicon fetch must omit credentials and referrers');
      function fixture(response: Response, finalUrl = url.href) {
        Object.defineProperty(response, 'url', { value: finalUrl });
        return response;
      }
      if (url.pathname === '/')
        return fixture(
          new Response(
            '<link rel="icon" href="https://unrelated.example/icon.png"><link rel="icon" href="/logo.png">',
            { headers: { 'content-type': 'text/html' } },
          ),
        );
      if (url.pathname !== '/logo.png')
        return new Response(null, { status: 404 });
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#c94e4e';
      ctx.fillRect(16, 16, 224, 96);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve),
      );
      return fixture(
        new Response(blob, { headers: { 'content-type': 'image/png' } }),
        'https://www.figma.com/redirected/logo.png',
      );
    };
  });
  await page.goto('/');
  await management(page);
  await expect(row(page).locator('[data-website-icon=GitHub]')).toHaveText('G');

  let form = await editor(page);
  let panel = await picker(page);
  await panel.getByRole('tab', { name: '通用图标' }).click();
  await panel.getByRole('button', { name: '选择 服务器 图标' }).click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    row(page).locator('[data-website-logo="icon:server"]'),
  ).toBeVisible();

  form = await editor(page, 'Notion');
  panel = await picker(page);
  await panel.getByRole('tab', { name: '首字徽章' }).click();
  await panel.getByLabel('徽章文字').fill('笔记');
  await panel.getByRole('button', { name: '使用首字徽章' }).click();
  await form.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    manager(page).locator(
      '[data-site-id="notion"] [data-website-logo="monogram"]',
    ),
  ).toHaveText('笔记');

  const requests = () =>
    page.evaluate(
      () =>
        JSON.parse(
          sessionStorage.getItem('fixture-favicon-calls') ?? '[]',
        ) as string[],
    );
  const file = await picture(page);
  async function showDesignSites() {
    await manager(page)
      .getByRole('tablist', { name: '管理分类', exact: true })
      .getByRole('tab', { name: '设计', exact: true })
      .click();
  }
  await showDesignSites();
  form = await editor(page, 'Figma');
  panel = await picker(page);
  await panel.getByRole('tab', { name: '图片与原站' }).click();
  await panel
    .getByLabel('上传网站图标', { exact: true })
    .evaluate((node, payload) => {
      const data = new DataTransfer();
      const raw = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
      data.items.add(new File([raw], 'paste.png', { type: 'image/png' }));
      node.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, file.buffer.toString('base64'));
  const preview = panel.locator('img[src^="blob:"]');
  const grayscale = panel.getByRole('radio', { name: '灰度', exact: true });
  const monochrome = panel.getByRole('radio', { name: '单色', exact: true });
  await expect(preview).toBeVisible();
  await expect(grayscale).toHaveAttribute('data-state', 'on');
  await expect(panel.getByRole('radio')).toHaveText(['灰度', '单色', '原彩']);

  const pasted = await preview.getAttribute('src');
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles(file);
  await expect(preview).not.toHaveAttribute('src', pasted!);
  await expect(grayscale).toHaveAttribute('data-state', 'on');

  const uploaded = await preview.getAttribute('src');
  expect(await requests()).toEqual([]);
  await panel.getByRole('button', { name: '获取原站图标' }).click();
  await expect(preview).not.toHaveAttribute('src', uploaded!);
  await expect(grayscale).toHaveAttribute('data-state', 'on');
  expect(await requests()).toEqual(['/favicon.ico', '/', '/logo.png']);
  const rgb = await preview.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return Array.from(
      ctx.getImageData(
        Math.floor(canvas.width / 2),
        Math.floor(canvas.height / 2),
        1,
        1,
      ).data,
    ).slice(0, 3);
  });
  expect(rgb[0]).toBeGreaterThan(0);
  expect(rgb[0]).toBeLessThan(255);
  expect(rgb).toEqual([rgb[0], rgb[0], rgb[0]]);

  await monochrome.click();
  await expect(monochrome).toHaveAttribute('data-state', 'on');
  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  const masked = manager(page).locator(
    '[data-site-id="figma"] [data-website-logo^="upload:"]',
  );
  await expect(masked).toBeVisible();
  await expect(masked).toHaveCSS('mask-image', /blob:/u);

  const state = await page.evaluate(async (key) => {
    const core = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup, inspectBackup, restoreBackup } = await import(
      core + 'backup.ts'
    );
    const { parsePreferences } = await import(core + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      core + 'preferences-storage.ts'
    );
    const readState = () => ({
      preferences: parsePreferences(localStorage.getItem(key)),
      status: DEFAULT_SAVE_STATUS,
    });
    const backup = await exportBackup(readState);
    const old = localStorage.getItem(key)!;
    const staged = JSON.parse(old);
    for (const site of staged.navigation.catalog.sites) delete site.logo;
    localStorage.setItem(key, JSON.stringify(staged));
    const summary = await inspectBackup(backup.blob);
    const afterInspect = JSON.parse(localStorage.getItem(key)!);
    await restoreBackup(backup.blob, { readState });
    const restored = JSON.parse(localStorage.getItem(key)!);
    const { db } = await import(core + 'storage.ts');
    const restoredIcon = await db.websiteIcons.get(
      restored.navigation.catalog.sites.find(
        (site: { id: string }) => site.id === 'figma',
      ).logo.imageId,
    );
    const image = await createImageBitmap(restoredIcon.blob);
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const alpha = [
      ctx.getImageData(0, 0, 1, 1).data[3],
      ctx.getImageData(
        Math.floor(canvas.width / 2),
        Math.floor(canvas.height / 2),
        1,
        1,
      ).data[3],
    ];
    image.close();
    const getLogos = (document: typeof restored) =>
      Object.fromEntries(
        document.navigation.catalog.sites
          .filter((site: { logo?: unknown }) => site.logo)
          .map((site: { id: string; logo: unknown }) => [site.id, site.logo]),
      );
    return {
      summary,
      inspectedLogos: getLogos(afterInspect),
      restoredLogos: getLogos(restored),
      alpha,
    };
  }, PREFERENCES_KEY);
  expect(state.inspectedLogos).toEqual({});
  expect(state.alpha).toEqual([0, 255]);
  expect(state.restoredLogos).toMatchObject({
    github: { type: 'icon', id: 'server' },
    notion: { type: 'monogram', text: '笔记' },
    figma: { type: 'upload', imageId: expect.any(String), monochrome: true },
  });
  await page.reload();
  await management(page);
  await showDesignSites();
  await expect(masked).toHaveCSS('mask-image', /blob:/u);
  expect(await requests()).toHaveLength(3);
});

test('Monochrome website logos: sidebar selected pill stays distinct from animated hover', async ({
  page,
}) => {
  await page.goto('/');
  await enterSettings(page);
  await section(page, '搜索设置');
  const nav = page.getByRole('navigation', { name: '设置导航' });
  const search = nav.getByRole('button', { name: '搜索设置', exact: true });
  const pel = nav.getByRole('button', { name: 'Pel', exact: true });
  const pill = nav.locator('[data-settings-nav-indicator]');
  await expect(search).toHaveAttribute('aria-current', 'page');
  const color = async (locator: typeof pill) =>
    locator.evaluate((node) => getComputedStyle(node).backgroundColor);
  const selected = await color(pill);
  const idle = await color(pel);
  await pel.hover();
  await expect.poll(() => color(pel)).not.toBe(idle);
  await pel.evaluate(async (node) => {
    await Promise.allSettled(
      node.getAnimations().map((animation) => animation.finished),
    );
  });
  expect(await color(pel)).not.toBe(selected);
  await expect(pel).toHaveCSS('transition-duration', '0.15s');
  await search.hover();
  expect(await color(pill)).toBe(selected);
  await expect(search).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(pel).toHaveCSS('transition-property', 'none');
});

test('v1.3.0 polish: brand empty state exposes fetch favicon shortcut and monochrome extracts solid-badge inner glyph without breaking line icons', async ({
  page,
}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const moduleUrl = '/@fs/root/fff-start/packages/core/src/website-icons.ts';
    const { styleWebsiteIcon } = (await import(
      /* @vite-ignore */ moduleUrl
    )) as typeof import('../packages/core/src/website-icons');
    async function render(
      draw: (ctx: CanvasRenderingContext2D, size: number) => void,
    ) {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      draw(ctx, size);
      const input = await new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b!), 'image/png'),
      );
      const output = await styleWebsiteIcon(input, 'monochrome');
      const img = await createImageBitmap(output);
      const outCanvas = document.createElement('canvas');
      outCanvas.width = size;
      outCanvas.height = size;
      const outCtx = outCanvas.getContext('2d')!;
      outCtx.drawImage(img, 0, 0);
      const pixels = outCtx.getImageData(0, 0, size, size).data;
      const alphaAt = (x: number, y: number) => pixels[(y * size + x) * 4 + 3]!;
      return {
        cornerAlpha: alphaAt(2, 2),
        badgeBgAlpha: alphaAt(18, 18),
        strokeAlpha: alphaAt(18, 32),
        centerAlpha: alphaAt(32, 32),
      };
    }

    // 1. Solid-badge favicon (transparent corners + red circle + white inner cross)
    const solidBadge = await render((ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#e60026';
      ctx.beginPath();
      ctx.arc(32, 32, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(28, 16, 8, 32);
      ctx.fillRect(16, 28, 32, 8);
    });

    // 2. Transparent-background line icon (low opaque ratio)
    const lineIcon = await render((ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, 28, 28);
    });

    return { solidBadge, lineIcon };
  });

  expect(result.solidBadge.cornerAlpha).toBe(0);
  expect(result.solidBadge.badgeBgAlpha).toBeLessThan(32);
  expect(result.solidBadge.centerAlpha).toBeGreaterThanOrEqual(200);
  expect(result.lineIcon.cornerAlpha).toBe(0);
  expect(result.lineIcon.centerAlpha).toBe(0);
  expect(result.lineIcon.strokeAlpha).toBeGreaterThanOrEqual(200);

  // Verify brand empty-state shortcut and renamed Image & Site tab in WebsiteLogoPicker
  await management(page);
  await manager(page)
    .getByRole('button', { name: /^编辑网站 / })
    .first()
    .click();
  const panel = await picker(page);
  await expect(
    panel.getByRole('tab', { name: '图片与原站', exact: true }),
  ).toBeVisible();
  await panel
    .locator('#website-logo-search')
    .fill('definitely-no-such-brand-xyz');
  await expect(
    panel.getByRole('button', { name: '获取原站图标', exact: true }),
  ).toBeVisible();
});

test('Lobe brands, Chinese aliases, stable picker and transparent icon inks', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await management(page);
  const form = await editor(page);
  const panel = await picker(page);
  const search = panel.getByRole('textbox', { name: '搜索图标', exact: true });
  const side = await panel.getAttribute('data-side');
  const bounds = (await panel.boundingBox())!;
  for (const [query, slug] of [
    ['Antigravity', 'antigravity'],
    ['深度求索', 'deepseek'],
    ['月之暗面', 'kimi'],
    ['千问', 'qwen'],
    ['Cursor', 'cursor'],
    ['豆包', 'doubao'],
  ]) {
    await search.fill(query!);
    await expect(
      panel.locator(`svg[data-website-logo="brand:${slug}"] path`).first(),
    ).toHaveAttribute('d', /^M/i);
  }
  await panel.getByRole('tab', { name: '通用图标' }).click();
  await expect(
    panel.getByRole('button', { name: '选择 硬盘 图标' }),
  ).toBeVisible();
  await panel.getByRole('tab', { name: '首字徽章' }).click();
  await expect(panel).toHaveAttribute('data-side', side!);
  expect(
    Math.abs((await panel.boundingBox())!.height - bounds.height),
  ).toBeLessThan(2);
  await panel.getByRole('tab', { name: '图片与原站' }).click();
  const upload = panel.getByRole('button', { name: '上传网站图标' });
  await upload.focus();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    upload.press('Enter'),
  ]);
  await chooser.setFiles(await picture(page, 'image/png', true));
  await expect(panel.locator('img[src^="blob:"]')).toBeVisible();
  await panel.getByRole('radio', { name: '单色', exact: true }).click();
  await expect(panel.locator('[style*="mask-image"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  const saved = row(page).locator('[data-website-logo^="upload:"]');
  await expect(saved).toHaveCSS('mask-image', /blob:/);
  expect((await currentSite(page)).logo.monochrome).toBe(true);
  await page.reload();
  await management(page);
  await expect(saved).toHaveCSS('mask-image', /blob:/);
  const paints = await saved.evaluate((icon) => {
    const root = document.documentElement;
    return [
      ['light', 'default'],
      ['dark', 'tokyo-night'],
      ['dark', 'gruvbox'],
    ].map(([mode, palette]) => {
      root.dataset.theme = mode;
      root.dataset.themePalette = palette;
      root.classList.toggle('dark', mode === 'dark');
      const paint = getComputedStyle(icon);
      return [paint.color, paint.backgroundColor];
    });
  });
  for (const [color, ink] of paints) expect(ink).toBe(color);
  expect(new Set(paints.map(([color]) => color)).size).toBe(3);
});

test('favicon discovery follows a redirect and reads HTTPS CDN links after same-origin candidates', async ({
  page,
}) => {
  await page.goto('/');
  const image = (await picture(page)).buffer;
  const calls: string[] = [];
  const cors = { 'access-control-allow-origin': '*' };
  const server = createServer((request, response) => {
    const path = request.url!;
    calls.push(path);
    if (path === '/') {
      response.writeHead(302, { ...cors, location: '/landing/' }).end();
    } else if (path === '/landing/') {
      response
        .writeHead(200, { ...cors, 'content-type': 'text/html' })
        .end(
          '<link rel="icon" href="https://cdn-fixture.example/icon.png"><link rel="icon" href="local.png">',
        );
    } else {
      response.writeHead(404, cors).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Fixture failed to listen');
  try {
    await page.route('https://cdn-fixture.example/icon.png', async (route) => {
      calls.push('cdn');
      await route.fulfill({
        headers: cors,
        contentType: 'image/png',
        body: image,
      });
    });
    const type = await page.evaluate(async (port) => {
      const url = '/@fs/root/fff-start/packages/ui/src/lib/website-favicon.ts';
      const { fetchWebsiteFavicon } = await import(/* @vite-ignore */ url);
      const blob = await fetchWebsiteFavicon(
        new URL(`http://127.0.0.1:${port}`),
        AbortSignal.timeout(5000),
      );
      return blob.type;
    }, address.port);
    expect(type).toBe('image/png');
    expect(calls.filter((path) => path !== '/favicon.ico')).toEqual([
      '/',
      '/landing/',
      '/landing/local.png',
      'cdn',
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('480px icon picker tabs fit and transparent badge pixels follow the chosen style', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await management(page);
  const form = await editor(page);
  await page.setViewportSize({ width: 480, height: 840 });
  const panel = await picker(page);
  const tabs = panel.getByRole('tab');
  const tablist = panel.getByRole('tablist');
  await expect(tabs).toHaveCount(4);
  const first = (await tabs.first().boundingBox())!;
  const third = (await tabs.nth(2).boundingBox())!;
  expect(third.y).toBeGreaterThanOrEqual(first.y + first.height);
  for (const tab of await tabs.all()) {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    const list = (await tablist.boundingBox())!;
    const item = (await tab.boundingBox())!;
    const content = (await panel.getByRole('tabpanel').boundingBox())!;
    expect(item.y + item.height).toBeLessThanOrEqual(list.y + list.height);
    expect(content.y).toBeGreaterThanOrEqual(list.y + list.height);
    expect(item.x).toBeGreaterThanOrEqual(0);
    expect(item.x + item.width).toBeLessThanOrEqual(480);
  }
  const badge = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#148648';
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(26, 26, 12, 12);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await panel.getByLabel('上传网站图标', { exact: true }).setInputFiles({
    name: 'badge.png',
    mimeType: 'image/png',
    buffer: Buffer.from(badge, 'base64'),
  });
  const preview = panel.locator('img[src^="blob:"]');
  const pixels = () =>
    preview.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 64, 64);
      return {
        corner: ctx.getImageData(0, 0, 1, 1).data[3],
        badge: [...ctx.getImageData(20, 32, 1, 1).data].slice(0, 3),
        glyph: [...ctx.getImageData(32, 32, 1, 1).data].slice(0, 3),
      };
    });
  await expect(preview).toBeVisible();
  const gray = await pixels();
  expect(gray.corner).toBe(0);
  expect(new Set(gray.badge).size).toBe(1);
  expect(gray.glyph).toEqual([255, 255, 255]);
  expect(gray.badge[0]).toBeLessThan(gray.glyph[0]!);
  const graySrc = await preview.getAttribute('src');
  await panel.getByRole('radio', { name: '原彩', exact: true }).click();
  await expect(preview).not.toHaveAttribute('src', graySrc!);
  const original = await pixels();
  expect(original.corner).toBe(0);
  expect(original.badge[1]).toBeGreaterThan(original.badge[0]!);
  expect(original.badge[1]).toBeGreaterThan(original.badge[2]!);
  expect(original.glyph).toEqual([255, 255, 255]);

  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: '保存', exact: true }).click();
  const saved = row(page).locator('img[data-website-logo^="upload:"]');
  await expect(saved).toBeVisible();
  await expect(saved).toHaveCSS('mask-image', 'none');
  await expect(saved).toHaveCSS('padding', '1px');
  await expect(saved).toHaveCSS('box-sizing', 'border-box');
});
