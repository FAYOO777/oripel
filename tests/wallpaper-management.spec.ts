import { expect, test, type Page } from './app-test';
import { mkdir } from 'node:fs/promises';
import {
  backgroundSettings,
  normalizeHex,
  solidForeground,
} from '../packages/core/src/background';
import {
  parsePreferences,
  PREFERENCES_KEY,
} from '../packages/core/src/preferences';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import { compactNavigation, useNavigationFixture } from './navigation-fixture';
import { mockSuggestions } from './suggestion-fixture';
import {
  enterSettings,
  openWallpaperSettings,
  returnHome,
  selectBackgroundMode,
} from './settings-helpers';

const home = (page: Page) => page.locator('.start-page');
const preview = (page: Page) => page.locator('.home-preview-canvas');
const fileInput = (page: Page) => page.getByLabel('上传壁纸文件');
const saved = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PREFERENCES_KEY,
  );

async function fixtureImage(page: Page, type = 'image/png', color = '#334d68') {
  const data = await page.evaluate(
    ({ type, color }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const context = canvas.getContext('2d')!;
      context.fillStyle = color;
      context.fillRect(0, 0, 640, 360);
      return canvas.toDataURL(type).split(',')[1]!;
    },
    { type, color },
  );
  return Buffer.from(data, 'base64');
}
async function upload(page: Page, name: string, type = 'image/png') {
  await fileInput(page).setInputFiles({
    name,
    mimeType: type,
    buffer: await fixtureImage(page, type),
  });
  await expect(
    page.getByRole('radio', { name: `使用壁纸 ${name}`, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '上传并保存壁纸', exact: true }),
  ).toBeEnabled();
}
async function databaseCounts(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('oripel');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await Promise.all(
        ['wallpapers', 'wallpaperImages'].map(
          (name) =>
            new Promise<number>((resolve, reject) => {
              const request = db.transaction(name).objectStore(name).count();
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            }),
        ),
      );
    } finally {
      db.close();
    }
  });
}

test.beforeEach(async ({ page }) => {
  await useNavigationFixture(page, compactNavigation);
  await mockSuggestions(page);
});

test('legacy bundled backgrounds fall back to solid colors and personal backgrounds retain their appearance and new preferences retain unknown fields and original collections', () => {
  for (const [legacy, mode, color] of [
    ['lake', 'solid', '#151819'],
    ['pine', 'solid', '#1d2924'],
    ['slate', 'solid', '#1b252e'],
    ['ink', 'solid', '#151819'],
  ]) {
    expect(
      backgroundSettings(
        parsePreferences(JSON.stringify({ background: legacy })),
      ),
    ).toMatchObject({ mode, color, wallpaperId: null });
  }
  const original = {
    schemaVersion: 2,
    background: 'lake',
    future: { keep: true },
    backgroundSettings: {
      mode: 'solid',
      color: '#abc',
      wallpaperId: 'personal',
      future: 'retain',
    },
    navigation: {
      catalog: compactNavigation,
      favoritesPercent: 68,
      openFolderIds: ['workspace'],
    },
  };
  const records = new Map([[PREFERENCES_KEY, JSON.stringify(original)]]);
  const store = createPreferencesStore(() => ({
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => {
      records.set(key, value);
    },
  }));
  const before = store.getSnapshot();
  store.update({
    backgroundSettings: { ...before.backgroundSettings!, mode: 'wallpaper' },
  });
  expect(JSON.parse(records.get(PREFERENCES_KEY)!)).toMatchObject({
    future: original.future,
    navigation: original.navigation,
    backgroundSettings: {
      color: '#aabbcc',
      future: 'retain',
      mode: 'wallpaper',
    },
  });
  expect(normalizeHex('#aBc')).toBe('#aabbcc');
  expect(normalizeHex('#A1B2C3')).toBe('#a1b2c3');
  for (const color of ['#abcd', '#12345g', 'red', 'url(foo)', '#12345678'])
    expect(normalizeHex(color)).toBeNull();
  expect(solidForeground('#ffffff')).toBe('#000000');
  expect(solidForeground('#000000')).toBe('#ffffff');
});

test('solid presets, color picker and HEX remember their value independently of wallpaper; preview stays mounted', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await openWallpaperSettings(page);
  const original = await page.getByTestId('home-preview').elementHandle();
  await selectBackgroundMode(page, '纯色');
  await page.getByRole('radio', { name: '使用云白背景' }).click();
  await expect(home(page)).toHaveCSS('background-color', 'rgb(238, 240, 242)');
  await expect(preview(page)).toHaveCSS(
    'background-color',
    'rgb(238, 240, 242)',
  );
  await expect(preview(page).locator('.search-greeting')).toHaveCSS(
    'color',
    'rgb(0, 0, 0)',
  );
  const hex = page
    .locator('#settings-page-appearance')
    .getByLabel('HEX', { exact: true });
  await hex.fill('#abc');
  await hex.press('Enter');
  await expect(preview(page)).toHaveCSS(
    'background-color',
    'rgb(170, 187, 204)',
  );
  await hex.fill('#zzzzzz');
  await hex.press('Enter');
  await expect(
    page.getByText('请输入有效的颜色代码，如 #18181b。'),
  ).toBeVisible();
  expect((await saved(page)).backgroundSettings.color).toBe('#aabbcc');
  await hex.fill('#aabbcc');
  await hex.press('Enter');
  await page.getByRole('button', { name: '选择背景颜色' }).click();
  const pickerHex = page
    .getByRole('dialog', { name: '选择背景颜色' })
    .getByRole('textbox', { name: 'HEX' });
  await pickerHex.fill('#f2e4ce');
  await pickerHex.press('Enter');
  await pickerHex.press('Escape');
  await expect(preview(page)).toHaveCSS(
    'background-color',
    'rgb(242, 228, 206)',
  );
  await selectBackgroundMode(page, '壁纸');
  await upload(page, 'remembered.png');
  await selectBackgroundMode(page, '壁纸');
  await expect(preview(page).locator('[data-home-wallpaper]')).toHaveCount(1);
  await selectBackgroundMode(page, '纯色');
  await expect(preview(page)).toHaveCSS(
    'background-color',
    'rgb(242, 228, 206)',
  );
  expect(
    await page
      .getByTestId('home-preview')
      .evaluate((node, original) => node === original, original),
  ).toBe(true);
  await mkdir('.output/wallpaper-management', { recursive: true });
  await page.screenshot({
    path: `.output/wallpaper-management/solid-${test.info().project.use.browserName ?? 'chromium'}.png`,
  });
  await page.reload();
  // Inspect the persisted mode without changing it through the wallpaper helper.
  await enterSettings(page);
  await expect(
    page.getByRole('radio', { name: '纯色', exact: true }),
  ).toBeChecked();
  await expect(page.locator('#background-hex')).toHaveValue('#f2e4ce');
});

test('JPG, PNG, WebP persist in IndexedDB, share decoded resources, survive refresh and can be selected/deleted safely', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto('/');
  await openWallpaperSettings(page);
  for (const [name, type] of [
    ['test.jpg', 'image/jpeg'],
    ['test.png', 'image/png'],
    ['test.webp', 'image/webp'],
  ])
    await upload(page, name!, type!);
  expect(await databaseCounts(page)).toEqual([3, 3]);
  await page
    .getByRole('radio', { name: '使用壁纸 test.png', exact: true })
    .click();
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  expect(
    await preview(page)
      .locator('[data-home-wallpaper]')
      .evaluate((node) => getComputedStyle(node).backgroundImage),
  ).toBe(
    await page
      .getByTestId('canvas-background')
      .evaluate((node) => getComputedStyle(node).backgroundImage),
  );
  const backgroundLayout = await page
    .getByTestId('canvas-background')
    .evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        sizes: style.backgroundSize.split(',').map((s) => s.trim()),
        positions: style.backgroundPosition.split(',').map((s) => s.trim()),
      };
    });
  expect(backgroundLayout.sizes.every((value) => value === 'cover')).toBe(true);
  expect(backgroundLayout.positions.every((value) => value === '50% 50%')).toBe(
    true,
  );
  const id = (await saved(page)).backgroundSettings.wallpaperId;
  expect(JSON.stringify(await saved(page))).not.toMatch(/data:image|blob:/);
  await selectBackgroundMode(page, '纯色');
  await selectBackgroundMode(page, '壁纸');
  await expect(
    page.getByRole('radio', { name: '使用壁纸 test.png', exact: true }),
  ).toBeChecked();
  await mkdir('.output/wallpaper-management', { recursive: true });
  await page.screenshot({
    path: `.output/wallpaper-management/library-${test.info().project.use.browserName ?? 'chromium'}.png`,
  });
  await page.reload();
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  await openWallpaperSettings(page);
  expect((await saved(page)).backgroundSettings.wallpaperId).toBe(id);
  await page
    .getByRole('button', { name: '删除壁纸 test.png', exact: true })
    .click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(await databaseCounts(page)).toEqual([3, 3]);
  await page
    .getByRole('button', { name: '删除壁纸 test.png', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect(
    page.getByRole('radio', { name: '使用壁纸 test.png', exact: true }),
  ).toHaveCount(0);
  expect(await databaseCounts(page)).toEqual([2, 2]);
  expect((await saved(page)).backgroundSettings.wallpaperId).toBeNull();
  await returnHome(page);
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
});

test('invalid, damaged and oversized uploads do not add records or change the current selection', async ({
  page,
}) => {
  await page.goto('/');
  await openWallpaperSettings(page);
  for (const [name, type, buffer, text] of [
    [
      'bad.svg',
      'image/svg+xml',
      Buffer.from('<svg></svg>'),
      '仅支持 JPG、PNG、WebP 图片。',
    ],
    [
      'bad.png',
      'image/png',
      Buffer.from('not an image'),
      '图片格式与内容不符，未保存。',
    ],
    [
      'damaged.png',
      'image/png',
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      '图片损坏或无法解码，未保存。',
    ],
    [
      'large.jpg',
      'image/jpeg',
      Buffer.alloc(10 * 1024 * 1024 + 1),
      '请选择不超过 10MB 的图片。',
    ],
  ] as const) {
    await fileInput(page).setInputFiles({ name, mimeType: type, buffer });
    await expect(page.getByText(text)).toBeVisible();
    expect(await databaseCounts(page)).toEqual([0, 0]);
    await expect(home(page)).toHaveCSS('background-color', 'rgb(21, 24, 25)');
  }
});

test('IndexedDB quota failure is explicit and transactional; preference failures still use the global warning', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (
        this.name === 'wallpaperImages' &&
        Reflect.get(window, 'failWallpaper')
      )
        throw new DOMException('quota', 'QuotaExceededError');
      return original.apply(this, args);
    };
  });
  await page.goto('/');
  await openWallpaperSettings(page);
  await page.evaluate(() => Reflect.set(window, 'failWallpaper', true));
  await fileInput(page).setInputFiles({
    name: 'quota.png',
    mimeType: 'image/png',
    buffer: await fixtureImage(page),
  });
  await expect(
    page.getByText('浏览器存储空间不足，图片未保存。'),
  ).toBeVisible();
  expect(await databaseCounts(page)).toEqual([0, 0]);
  await page.evaluate(() => Reflect.set(window, 'failWallpaper', false));
  await upload(page, 'recovered.png');
  await selectBackgroundMode(page, '纯色');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'oripel:preferences:v2')
        throw new DOMException('quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await selectBackgroundMode(page, '壁纸');
  await expect(page.locator('.persistence-notice')).toContainText(
    '部分修改尚未保存',
  );
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  expect((await saved(page)).backgroundSettings.mode).toBe('solid');
  expect((await saved(page)).backgroundSettings.wallpaperId).toBeTruthy();
  expect(await databaseCounts(page)).toEqual([1, 1]);
});

test('library and selection sync across tabs; remote deletion falls back without destroying preferences', async ({
  page,
  context,
}) => {
  await page.addInitScript(
    ({ key, catalog }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ schemaVersion: 2, navigation: { catalog } }),
        );
    },
    { key: PREFERENCES_KEY, catalog: compactNavigation },
  );
  await page.goto('/');
  await openWallpaperSettings(page);
  await upload(page, 'shared.png');
  await page
    .getByRole('radio', { name: '使用壁纸 shared.png', exact: true })
    .click();
  const other = await context.newPage();
  await mockSuggestions(other);
  try {
    await other.goto('/');
    await expect(other.getByTestId('canvas-background')).toHaveCSS(
      'background-image',
      /blob:/,
    );
    await openWallpaperSettings(other);
    await expect(
      other.getByRole('radio', { name: '使用壁纸 shared.png', exact: true }),
    ).toBeChecked();
    await other
      .getByRole('button', { name: '删除壁纸 shared.png', exact: true })
      .click();
    await other.getByRole('button', { name: '确认删除', exact: true }).click();
    await expect(
      page.getByRole('radio', { name: '使用壁纸 shared.png', exact: true }),
    ).toHaveCount(0);
    await expect(page.getByTestId('canvas-background')).toHaveCount(0);
    expect((await saved(page)).navigation.catalog).toEqual(compactNavigation);
  } finally {
    await other.close();
  }
});

for (const viewport of [
  { width: 1200, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`wallpaper controls retain bounded scrolling and preview geometry at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    if (viewport.width < 768)
      await page.getByRole('button', { name: '打开资源导航' }).click();
    await openWallpaperSettings(page);
    await expect(
      page.getByRole('button', { name: /^(上传壁纸|上传并保存壁纸)$/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
    const frame = await page.locator('.home-preview-frame').boundingBox();
    if (frame && frame.width > 0)
      expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
    await selectBackgroundMode(page, '纯色');
    await page.getByRole('radio', { name: '使用云白背景' }).click();
    await expect(preview(page)).toHaveCSS(
      'background-color',
      'rgb(238, 240, 242)',
    );
  });
}

test('database upgrade preserves old settings; missing binary records use a visible fallback', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('oripel', 10);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('settings', { keyPath: 'key' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('settings', 'readwrite');
        transaction
          .objectStore('settings')
          .put({ key: 'greeting', value: 'existing data' });
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  });
  await openWallpaperSettings(page);
  expect(await databaseCounts(page)).toEqual([0, 0]);
  expect(
    await page.evaluate(async () => {
      const request = indexedDB.open('oripel');
      return new Promise((resolve) => {
        request.onsuccess = () => {
          const db = request.result;
          const get = db
            .transaction('settings')
            .objectStore('settings')
            .get('greeting');
          get.onsuccess = () => {
            resolve({ version: db.version, setting: get.result });
            db.close();
          };
        };
      });
    }),
  ).toEqual({
    version: 30,
    setting: { key: 'greeting', value: 'existing data' },
  });
  await page.evaluate((key) => {
    const preferences = JSON.parse(localStorage.getItem(key)!);
    preferences.backgroundSettings = {
      mode: 'wallpaper',
      color: '#151819',
      wallpaperId: 'missing',
    };
    localStorage.setItem(key, JSON.stringify(preferences));
  }, PREFERENCES_KEY);
  await page.reload();
  await expect
    .poll(async () => (await saved(page)).backgroundSettings.wallpaperId)
    .toBeNull();
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
  expect((await saved(page)).backgroundSettings.wallpaperId).toBeNull();
});

test('oversized dimensions and animated images are rejected before decoding; library limits do not evict existing records', async ({
  page,
}) => {
  await page.goto('/');
  await openWallpaperSettings(page);
  const huge = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(huge);
  huge.writeUInt32BE(10000, 16);
  huge.writeUInt32BE(10000, 20);
  await fileInput(page).setInputFiles({
    name: 'huge.png',
    mimeType: 'image/png',
    buffer: huge,
  });
  await expect(
    page.getByText('图片尺寸过大，请使用不超过 2400 万像素的图片。'),
  ).toBeVisible();
  const animated = Buffer.alloc(30);
  animated.write('RIFF', 0);
  animated.write('WEBP', 8);
  animated.write('VP8X', 12);
  animated[20] = 2;
  await fileInput(page).setInputFiles({
    name: 'animated.webp',
    mimeType: 'image/webp',
    buffer: animated,
  });
  await expect(
    page.getByText('暂不支持动态图片，请上传静态壁纸。'),
  ).toBeVisible();
  await page.evaluate(async () => {
    const request = indexedDB.open('oripel');
    await new Promise<void>((resolve) => {
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('wallpapers', 'readwrite');
        for (let i = 0; i < 20; i++)
          transaction.objectStore('wallpapers').put({
            id: `seed-${i}`,
            name: `seed-${i}`,
            size: 1,
            createdAt: i,
            width: 1,
            height: 1,
            thumbnail: new Blob(),
          });
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  });
  await fileInput(page).setInputFiles({
    name: 'extra.png',
    mimeType: 'image/png',
    buffer: await fixtureImage(page),
  });
  await expect(
    page.getByText('最多保存 20 张自定义壁纸，请先删除不需要的图片。'),
  ).toBeVisible();
  expect(await databaseCounts(page)).toEqual([20, 0]);
});

test('failed deletion retains image and selection and can be retried', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (...args) {
      if (this.name === 'wallpaperImages' && Reflect.get(window, 'failDelete'))
        throw new DOMException('blocked', 'SecurityError');
      return original.apply(this, args);
    };
  });
  await page.goto('/');
  await openWallpaperSettings(page);
  await upload(page, 'keep.png');
  await page
    .getByRole('radio', { name: '使用壁纸 keep.png', exact: true })
    .click();
  const selected = (await saved(page)).backgroundSettings.wallpaperId;
  await page.evaluate(() => Reflect.set(window, 'failDelete', true));
  await page.getByRole('button', { name: '删除壁纸 keep.png' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByText('浏览器阻止了图片存储，请检查站点权限。'),
  ).toBeVisible();
  expect(await databaseCounts(page)).toEqual([1, 1]);
  expect((await saved(page)).backgroundSettings.wallpaperId).toBe(selected);
  await page.evaluate(() => Reflect.set(window, 'failDelete', false));
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await databaseCounts(page)).toEqual([0, 0]);
});

test('out-of-order image decodes cannot replace the latest choice and obsolete object URLs are revoked', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL;
    Reflect.set(window, 'revokedWallpapers', []);
    URL.revokeObjectURL = (url) => {
      Reflect.get(window, 'revokedWallpapers').push(url);
      revoke(url);
    };
  });
  await page.goto('/');
  await openWallpaperSettings(page);
  await upload(page, 'first.png');
  await upload(page, 'latest.png');
  await page.evaluate(() => {
    Reflect.set(window, 'pendingWallpaperDecodes', []);
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return decode.call(this).then(
        () =>
          new Promise<void>((resolve) => {
            Reflect.get(window, 'pendingWallpaperDecodes').push({
              url: this.src,
              resolve,
            });
          }),
      );
    };
  });
  const initialBackground = await page
    .getByTestId('canvas-background')
    .evaluate((node) => getComputedStyle(node).backgroundImage);
  await page
    .getByRole('radio', { name: '使用壁纸 first.png', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => Reflect.get(window, 'pendingWallpaperDecodes').length,
      ),
    )
    .toBe(1);
  await page
    .getByRole('radio', { name: '使用壁纸 latest.png', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => Reflect.get(window, 'pendingWallpaperDecodes').length,
      ),
    )
    .toBe(2);
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    initialBackground,
  );
  const latest = await page.evaluate(() => {
    const latest = Reflect.get(window, 'pendingWallpaperDecodes')[1];
    latest.resolve();
    return latest.url as string;
  });
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    new RegExp(latest),
  );
  const obsolete = await page.evaluate(() => {
    const first = Reflect.get(window, 'pendingWallpaperDecodes')[0];
    first.resolve();
    return first.url as string;
  });
  await expect
    .poll(() =>
      page.evaluate(
        (url) => Reflect.get(window, 'revokedWallpapers').includes(url),
        obsolete,
      ),
    )
    .toBe(true);
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    new RegExp(latest),
  );
  await page.getByRole('radio', { name: '纯色', exact: true }).click();
  await expect(page.getByTestId('canvas-background')).toHaveCount(0);
  // The remembered selection retains its decoded resource for a later return.
  expect(
    await page.evaluate(
      (url) => Reflect.get(window, 'revokedWallpapers').includes(url),
      latest,
    ),
  ).toBe(false);
  await selectBackgroundMode(page, '壁纸');
  await page
    .getByRole('button', { name: '删除壁纸 latest.png', exact: true })
    .click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (url) => Reflect.get(window, 'revokedWallpapers').includes(url),
        latest,
      ),
    )
    .toBe(true);
});

test('blocked IndexedDB reads are visible and a real retry recovers without resetting preferences', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    Reflect.set(window, 'denyWallpaperRead', true);
    IDBFactory.prototype.open = function (...args) {
      if (args[0] === 'oripel' && Reflect.get(window, 'denyWallpaperRead'))
        throw new DOMException('blocked', 'SecurityError');
      return open.apply(this, args);
    };
  });
  await page.goto('/');
  await openWallpaperSettings(page);
  await expect(page.getByText(/无法读取壁纸库/)).toBeVisible();
  await expect(home(page)).toHaveCSS('background-color', 'rgb(21, 24, 25)');
  await page.evaluate(() => Reflect.set(window, 'denyWallpaperRead', false));
  await page.getByRole('button', { name: '重新读取' }).click();
  await expect(page.getByText(/无法读取壁纸库/)).toHaveCount(0);
  await upload(page, 'retry.png');
  expect(await databaseCounts(page)).toEqual([1, 1]);
});

test('saved custom wallpaper read failure has a visible home retry and recovers the same image', async ({
  page,
}) => {
  await page.goto('/');
  await openWallpaperSettings(page);
  await upload(page, 'home-retry.png');
  await page
    .getByRole('radio', { name: '使用壁纸 home-retry.png', exact: true })
    .click();
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  const id = (await saved(page)).backgroundSettings.wallpaperId;
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    Reflect.set(window, 'denyHomeWallpaperRead', true);
    IDBFactory.prototype.open = function (...args) {
      if (args[0] === 'oripel' && Reflect.get(window, 'denyHomeWallpaperRead'))
        throw new DOMException('blocked', 'SecurityError');
      return open.apply(this, args);
    };
  });
  await page.reload();
  await expect(
    page.getByText('自定义壁纸存储暂不可用，已显示纯色背景。'),
  ).toBeVisible();
  expect((await saved(page)).backgroundSettings.wallpaperId).toBe(id);
  await page.evaluate(() =>
    Reflect.set(window, 'denyHomeWallpaperRead', false),
  );
  await page.getByRole('button', { name: '重试读取壁纸', exact: true }).click();
  await expect(page.getByTestId('canvas-background')).toHaveCSS(
    'background-image',
    /blob:/,
  );
  await expect(page.locator('.background-load-notice')).toHaveCount(0);
  expect((await saved(page)).backgroundSettings.wallpaperId).toBe(id);
});

test('wallpaper effects follow the resolved theme without restarting backgrounds or changing solid contrast', async ({
  page,
}) => {
  test.setTimeout(60000);
  await mkdir('.output/wallpaper-theme', { recursive: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await openWallpaperSettings(page);
  await upload(page, 'theme-wallpaper.png');
  await page.waitForFunction(() => {
    const layers = document.querySelectorAll('[data-background-layer]');
    return (
      layers.length === 2 &&
      [...layers].every((node) => getComputedStyle(node).opacity === '1')
    );
  });
  const original = await preview(page).elementHandle();
  const layerIds = await page
    .locator('[data-background-layer]')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-background-layer-id')),
    );
  await page.evaluate(() => {
    const stats = { urls: 0, decodes: 0, layers: 0 };
    Object.assign(window, { wallpaperThemeAudit: stats });
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      stats.urls++;
      return create(blob);
    };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      stats.decodes++;
      return decode.call(this);
    };
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (
            node instanceof Element &&
            node.matches('[data-background-layer]')
          )
            stats.layers++;
    });
    for (const canvas of document.querySelectorAll(
      '.start-page,.home-preview-canvas',
    ))
      observer.observe(canvas, { childList: true });
  });
  const overlay = page.getByRole('slider', { name: '遮罩强度', exact: true });
  const theme = page.getByRole('radiogroup', { name: '主题模式', exact: true });
  const greetings = [
    page.locator('[data-search-background] > .search-greeting'),
    preview(page).locator('.search-greeting'),
  ];
  for (const [label, mode, rgb, endpoint] of [
    ['深色', 'dark', '0, 0, 0', '较暗'],
    ['浅色', 'light', '255, 255, 255', '较亮'],
  ] as const) {
    await theme.getByRole('radio', { name: label, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode!);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.hasAttribute('data-theme-reveal'),
        ),
      )
      .toBe(false);
    await expect(page.getByText(endpoint!, { exact: true })).toBeVisible();
    for (const strength of [0, 50, 80]) {
      await overlay.focus();
      await page.keyboard.press(strength === 80 ? 'End' : 'Home');
      if (strength === 50)
        for (let step = 0; step < 5; step++)
          await page.keyboard.press('PageUp');
      await expect(overlay).toHaveAttribute('aria-valuenow', String(strength));
      for (const canvas of [home(page), preview(page)]) {
        await expect(
          canvas.locator(':scope > [data-home-wallpaper]'),
        ).toHaveCSS(
          'background-image',
          new RegExp(`rgba\\(${rgb}, ${strength / 100}\\)`),
        );
      }
      for (const greeting of greetings)
        await expect(greeting).toHaveCSS(
          'color',
          mode === 'light' && strength > 0
            ? 'rgb(0, 0, 0)'
            : 'rgb(255, 255, 255)',
        );
      if (strength === 50)
        await page.screenshot({ path: `.output/wallpaper-theme/${mode}.png` });
    }
  }
  await theme.getByRole('radio', { name: '跟随系统', exact: true }).click();
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme,
    );
    await expect(preview(page).locator('.search-greeting')).toHaveCSS(
      'color',
      colorScheme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)',
    );
  }
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(preview(page).locator('.search-greeting')).toHaveCSS(
    'color',
    'rgb(255, 255, 255)',
  );
  expect(
    await page
      .locator('[data-background-layer]')
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-background-layer-id')),
      ),
  ).toEqual(layerIds);
  expect(
    await page.evaluate(
      () =>
        (
          window as unknown as {
            wallpaperThemeAudit: {
              urls: number;
              decodes: number;
              layers: number;
            };
          }
        ).wallpaperThemeAudit,
    ),
  ).toEqual({ urls: 0, decodes: 0, layers: 0 });
  expect(
    await original!.evaluate(
      (node) => node === document.querySelector('.home-preview-canvas'),
    ),
  ).toBe(true);
  await selectBackgroundMode(page, '纯色');
  for (const [label, foreground] of [
    ['使用云白背景', 'rgb(0, 0, 0)'],
    ['使用墨黑背景', 'rgb(255, 255, 255)'],
  ] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    for (const greeting of greetings) {
      await expect(greeting).toHaveCSS('color', foreground);
      await expect(greeting).toHaveCSS('text-shadow', 'none');
    }
  }
  await selectBackgroundMode(page, '壁纸');
  await page.getByRole('button', { name: '恢复原图', exact: true }).click();
  expect((await saved(page)).backgroundSettings).toMatchObject({
    wallpaperOverlay: 0,
    wallpaperBlur: 0,
  });
  await expect(preview(page).locator('[data-home-wallpaper]')).toHaveCSS(
    'filter',
    'none',
  );
  expect((await saved(page)).schemaVersion).toBe(2);
});
