import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { enterSettings } from './settings-helpers';
import { createPreferencesStore } from '../packages/core/src/preferences-storage';
import { validatePreferences } from '../packages/core/src/backup-format';
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
} from '../packages/core/src/preferences';

// Hostile fixtures intentionally permit arbitrary fields and invalid types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MutableFixture = Record<string, any>;

test('backup state inspection never starts v1 migration or storage IO', () => {
  let reads = 0,
    writes = 0;
  const store = createPreferencesStore(() => ({
    getItem: () => {
      reads++;
      return null;
    },
    setItem: () => {
      writes++;
    },
  }));
  expect(store.peek().status.state).toBe('saved');
  expect(reads).toBe(0);
  expect(writes).toBe(0);
});

// All storage is in fresh Playwright contexts on a dedicated loopback origin.
// Import the same core modules used in both apps, never the user's preview.
async function fixture(page: Page) {
  await page.route('**/__backup_fixture__', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Isolated backup test</title>',
    }),
  );
  await page.goto('/__backup_fixture__');
  return page.evaluate(async () => {
    const modulePath = '/@fs/root/fff-start/packages/core/src/';
    const { DEFAULT_PREFERENCES } = await import(modulePath + 'preferences.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 60;
    canvas.getContext('2d')!.fillRect(0, 0, 100, 60);
    const png = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/png'),
    );
    const thumb = png;
    const firstEngines = ['bing', 'duckduckgo', 'google'];
    const p = {
      ...DEFAULT_PREFERENCES,
      schemaVersion: 2,
      onboardingCompleted: true,
      onlineSuggestions: false,
      engine: 'bing',
      enabledEngineIds: ['bing', 'google'],
      engineOrder: [
        ...firstEngines,
        ...DEFAULT_PREFERENCES.engineOrder.filter(
          (id: string) => !firstEngines.includes(id),
        ),
      ],
      searchOpenMode: 'new-tab',
      layout: {
        ...DEFAULT_PREFERENCES.layout,
        cardRadius: 16,
        navigationSide: 'right',
        mirrorRightLayout: true,
      },
      futureFeature: { intact: true },
      backgroundSettings: {
        mode: 'wallpaper',
        wallpaperId: 'wall-a',
        color: '#151819',
        wallpaperOverlay: 50,
        wallpaperBlur: 0,
      },
      navigation: {
        categoryOrder: ['b', 'a'],
        siteOrder: { a: ['site-b', 'site-a'] },
        favoritesPercent: 62,
        openFolderIds: ['native:private-profile:123'],
        catalog: {
          categories: [
            { id: 'a', name: '资料', order: -0.5 },
            { id: 'b', name: '空分类', order: 1 },
          ],
          sites: [
            {
              id: 'site-a',
              category: 'a',
              name: '资料 A',
              url: 'https://example.org:8443/?raw=%2f#A',
              mark: 'A',
              tone: 'neutral',
              order: 1,
              logo: { type: 'upload', id: 'logo-a' },
              futureSite: { intact: true },
            },
            {
              id: 'site-b',
              category: 'a',
              name: '资料 B',
              url: 'https://example.org:8443/?raw=%2f#A',
              mark: 'B',
              tone: 'neutral',
              order: 0,
            },
          ],
        },
      },
    };
    localStorage.setItem('oripel:preferences:v2', JSON.stringify(p));
    localStorage.setItem(
      'oripel:preferences:v1',
      'untouched historical backup',
    );
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('oripel', 30);
      open.onupgradeneeded = () => {
        for (const name of [
          'settings',
          'wallpapers',
          'wallpaperImages',
          'websiteIcons',
        ]) {
          const store = open.result.createObjectStore(name, {
            keyPath: name === 'settings' ? 'key' : 'id',
          });
          if (name === 'wallpapers')
            store.createIndex('createdAt', 'createdAt');
        }
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(
          ['settings', 'wallpapers', 'wallpaperImages', 'websiteIcons'],
          'readwrite',
        );
        tx.objectStore('settings').put({
          key: 'greeting',
          value: '保留兼容欢迎语',
        });
        tx.objectStore('wallpapers').put({
          id: 'wall-a',
          name: '专用测试壁纸.png',
          createdAt: 1,
          width: 100,
          height: 60,
          size: png.size,
          thumbnail: thumb,
        });
        tx.objectStore('wallpaperImages').put({ id: 'wall-a', blob: png });
        tx.objectStore('websiteIcons').put({ id: 'logo-a', blob: png });
        tx.objectStore('websiteIcons').put({ id: 'logo-history', blob: png });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
    return { pngBytes: png.size };
  });
}

async function exportFixture(page: Page) {
  return page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup, inspectBackup } = await import(path + 'backup.ts');
    const { parsePreferences } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    const result = await exportBackup(() => ({
      preferences: parsePreferences(
        localStorage.getItem('oripel:preferences:v2'),
      ),
      status: DEFAULT_SAVE_STATUS,
    }));
    const open = IDBFactory.prototype.open,
      get = Storage.prototype.getItem,
      set = Storage.prototype.setItem;
    // Preflight must not even read the live application database/preferences.
    IDBFactory.prototype.open = () => {
      throw new Error('Unexpected IDB access');
    };
    Storage.prototype.getItem = Storage.prototype.setItem = () => {
      throw new Error('Unexpected storage access');
    };
    let summary;
    try {
      summary = await inspectBackup(result.blob);
    } finally {
      IDBFactory.prototype.open = open;
      Storage.prototype.getItem = get;
      Storage.prototype.setItem = set;
    }
    return {
      bytes: Array.from(new Uint8Array(await result.blob.arrayBuffer())),
      summary,
    };
  });
}

async function fingerprint(page: Page) {
  return page.evaluate(async () => {
    const rows: Record<string, unknown> = { local: { ...localStorage } };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('oripel');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    rows.version = db.version;
    for (const name of [...db.objectStoreNames]) {
      const data = await new Promise<Record<string, unknown>[]>((resolve) => {
        const tx = db.transaction(name, 'readonly');
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => resolve(request.result);
      });
      rows[name] = await Promise.all(
        data.map(async (row) =>
          Object.fromEntries(
            await Promise.all(
              Object.entries(row).map(async ([key, value]) => [
                key,
                value instanceof Blob
                  ? {
                      mime: value.type,
                      bytes: Array.from(
                        new Uint8Array(await value.arrayBuffer()),
                      ),
                    }
                  : value,
              ]),
            ),
          ),
        ),
      );
    }
    db.close();
    return rows;
  });
}

test('complete export, deduplication, SHA-256, unknown fields and zero storage writes', async ({
  page,
}) => {
  const image = await fixture(page),
    before = await fingerprint(page);
  const result = await exportFixture(page);
  expect(result.summary).toMatchObject({
    categories: 2,
    websites: 2,
    wallpapers: 1,
    logos: 2,
    resourceBytes: image.pngBytes,
  });
  const verification = await page.evaluate(async (bytes) => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { openZip } = await import(path + 'backup-zip.ts');
    const archive = await openZip(new Blob([new Uint8Array(bytes)]));
    const manifest = JSON.parse(
      await (await archive.read('manifest.json', 'application/json')).text(),
    );
    const p = JSON.parse(
      await (await archive.read('preferences.json', 'application/json')).text(),
    );
    const sha = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          await (
            await archive.read(
              manifest.wallpapers[0].original.path,
              'image/png',
            )
          ).arrayBuffer(),
        ),
      ),
      (b) => b.toString(16).padStart(2, '0'),
    ).join('');
    return { manifest, p, sha, entries: [...archive.entries.keys()] };
  }, result.bytes);
  expect(verification.sha).toBe(
    verification.manifest.wallpapers[0].original.sha256,
  );
  expect(verification.manifest.logos.map((l: { id: string }) => l.id)).toEqual([
    'logo-a',
    'logo-history',
  ]);
  expect(verification.entries).toHaveLength(4);
  expect(verification.p).toMatchObject({
    onboardingCompleted: true,
    engine: 'bing',
    enabledEngineIds: ['bing', 'google'],
    searchOpenMode: 'new-tab',
    onlineSuggestions: false,
    layout: {
      cardRadius: 16,
      navigationSide: 'right',
      mirrorRightLayout: true,
    },
  });
  const firstEngines = ['bing', 'duckduckgo', 'google'];
  expect(verification.p.engineOrder).toEqual([
    ...firstEngines,
    ...DEFAULT_PREFERENCES.engineOrder!.filter(
      (id) => !firstEngines.includes(id),
    ),
  ]);
  expect(verification.p.futureFeature).toEqual({ intact: true });
  expect(verification.p.navigation.catalog.categories[0].order).toBe(-0.5);
  expect(verification.p.navigation.catalog.sites[0].url).toBe(
    'https://example.org:8443/?raw=%2f#A',
  );
  expect(verification.p.navigation.openFolderIds).toBeUndefined();
  expect(await fingerprint(page)).toEqual(before);
  await writeFile(
    '.output/backup/sample.oripelbackup',
    Buffer.from(result.bytes),
  );
  await writeFile(
    '.output/backup/sample-summary.json',
    JSON.stringify(
      { archiveBytes: result.bytes.length, ...result.summary },
      null,
      2,
    ),
  );
});

test('strict preflight rejects malformed archives, references, IDs, images, hashes and limits without writes', async ({
  page,
}) => {
  await fixture(page);
  const backup = await exportFixture(page),
    before = await fingerprint(page);
  const results = await page.evaluate(async (bytes) => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { inspectBackup } = await import(path + 'backup.ts');
    const { openZip, packZip, jsonBlob, digest } = await import(
      path + 'backup-zip.ts'
    );
    const archive = await openZip(new Blob([new Uint8Array(bytes)]));
    const original = new Map<string, Blob>();
    for (const name of archive.entries.keys())
      original.set(
        name,
        await archive.read(
          name,
          name.endsWith('.json') ? 'application/json' : 'image/png',
        ),
      );
    const errors: Record<string, string> = {};
    const check = async (name: string, file: Blob) => {
      try {
        await inspectBackup(file);
        errors[name] = 'ACCEPTED';
      } catch (error) {
        errors[name] = String(error);
      }
    };
    await check('truncated', new Blob([new Uint8Array(bytes).slice(0, -30)]));
    await check('notZip', new Blob(['{}']));
    const tooBig = new Blob([new Uint8Array(1024 * 1024)]);
    await check('archiveLimit', new Blob(Array(257).fill(tooBig)));
    const change = async (
      name: string,
      edit: (
        m: MutableFixture,
        p: MutableFixture,
        files: Map<string, Blob>,
      ) => void | Promise<void>,
    ) => {
      const files = new Map(original);
      const m = JSON.parse(await files.get('manifest.json')!.text()),
        p = JSON.parse(await files.get('preferences.json')!.text());
      await edit(m, p, files);
      const preferences = jsonBlob(p);
      files.set('preferences.json', preferences);
      m.documents.preferences.size = preferences.size;
      m.documents.preferences.sha256 = await digest(preferences);
      files.set('manifest.json', jsonBlob(m));
      await check(name, await packZip(files));
    };
    await change('futureVersion', (m) => {
      m.formatVersion = 99;
    });
    await change('missingAsset', (m, _p, f) => {
      f.delete(m.wallpapers[0].original.path);
    });
    await change('missingLogoRef', (_m, p) => {
      p.navigation.catalog.sites[0].logo.id = 'missing';
    });
    await change('duplicateCategory', (_m, p) => {
      p.navigation.catalog.categories.push(p.navigation.catalog.categories[0]);
    });
    await change('duplicateWebsite', (_m, p) => {
      p.navigation.catalog.sites.push(p.navigation.catalog.sites[0]);
    });
    await change('duplicateLogo', (m) => {
      m.logos.push(m.logos[0]);
    });
    await change('badCategoryRef', (_m, p) => {
      p.navigation.catalog.sites[0].category = 'missing';
    });
    await change('badOrder', (_m, p) => {
      p.navigation.siteOrder.a.push('site-a');
    });
    await change('noAll', (_m, p) => {
      p.navigation.catalog.categories[0].id = 'all';
    });
    await change('invalidUrl', (_m, p) => {
      p.navigation.catalog.sites[0].url = 'javascript:alert(1)';
    });
    for (const radius of [-1, 17, 10.5, '10', null]) {
      await change(`cardRadius=${JSON.stringify(radius)}`, (_m, p) => {
        p.layout.cardRadius = radius;
      });
    }
    await change('invalidNavigationSide', (_m, p) => {
      p.layout.navigationSide = 'center';
    });
    await change('invalidLayoutMirror', (_m, p) => {
      p.layout.mirrorRightLayout = 'true';
    });
    await change('oldLayout', (_m, p) => {
      delete p.layout.cardRadius;
      delete p.layout.navigationSide;
      delete p.layout.mirrorRightLayout;
    });
    await change('squareLayout', (_m, p) => {
      p.layout.cardRadius = 0;
      p.layout.navigationSide = 'left';
      p.layout.mirrorRightLayout = false;
    });
    await change('wrongHash', (m) => {
      m.documents.settings.sha256 = '0'.repeat(64);
    });
    await change('wrongImageMime', (m) => {
      for (const w of m.wallpapers) {
        w.original.mime = 'image/jpeg';
        w.thumbnail.mime = 'image/jpeg';
      }
      for (const l of m.logos) l.image.mime = 'image/jpeg';
    });
    await change('unsafePath', (_m, _p, f) => {
      f.set('../outside', new Blob(['unsafe']));
    });
    await change('invalidJson', async (m, _p, f) => {
      const settings = new Blob(['[broken']);
      f.set('settings.json', settings);
      m.documents.settings.size = settings.size;
      m.documents.settings.sha256 = await digest(settings);
    });
    await change('badImageSignature', async (m, _p, f) => {
      const bad = new Blob([new Uint8Array(40)], { type: 'image/png' });
      const sha256 = await digest(bad),
        asset = `assets/${sha256}.bin`;
      f.delete(m.wallpapers[0].original.path);
      f.set(asset, bad);
      const ref = { path: asset, sha256, size: bad.size, mime: 'image/png' };
      m.wallpapers[0].size = bad.size;
      m.wallpapers[0].original = ref;
      m.wallpapers[0].thumbnail = ref;
      for (const logo of m.logos) logo.image = ref;
    });
    await change('undecodableImage', async (m, _p, f) => {
      const old = m.wallpapers[0].original.path;
      const raw = new Uint8Array(await f.get(old)!.arrayBuffer());
      // Keep valid PNG signature/IHDR dimensions, remove all pixel data.
      const bad = new Blob([raw.slice(0, 33)], { type: 'image/png' });
      const sha256 = await digest(bad),
        asset = `assets/${sha256}.bin`;
      f.delete(old);
      f.set(asset, bad);
      const ref = { path: asset, sha256, size: bad.size, mime: 'image/png' };
      m.wallpapers[0].original = ref;
      m.wallpapers[0].thumbnail = ref;
      m.wallpapers[0].size = bad.size;
      for (const logo of m.logos) logo.image = ref;
    });
    await change('wrongDimensions', (m) => {
      m.wallpapers[0].width = 99;
    });
    const fflatePath =
      '/@fs/root/fff-start/packages/core/node_modules/fflate/esm/browser.js';
    const { zipSync } = await import(fflatePath);
    const stored: Record<string, Uint8Array> = {};
    for (const [name, blob] of original)
      stored[name] = new Uint8Array(await blob.arrayBuffer());
    const deflated = zipSync(stored, { level: 6 });
    await inspectBackup(new Blob([new Uint8Array(deflated)]));
    const bomb = new Uint8Array(deflated),
      view = new DataView(bomb.buffer);
    const end = bomb.length - 22;
    let directory = view.getUint32(end + 16, true);
    for (let i = 0; i < view.getUint16(end + 10, true); i++) {
      const nameLength = view.getUint16(directory + 28, true);
      const name = new TextDecoder().decode(
        bomb.slice(directory + 46, directory + 46 + nameLength),
      );
      if (name === 'manifest.json') {
        view.setUint32(directory + 24, 1, true);
        view.setUint32(view.getUint32(directory + 42, true) + 22, 1, true);
      }
      directory +=
        46 +
        nameLength +
        view.getUint16(directory + 30, true) +
        view.getUint16(directory + 32, true);
    }
    await check('actualInflationLimit', new Blob([bomb]));
    const mutateDirectory = (
      edit: (d: DataView, offset: number, index: number) => void,
    ) => {
      const copy = new Uint8Array(bytes),
        view = new DataView(copy.buffer);
      const end = copy.length - 22,
        count = view.getUint16(end + 10, true);
      let offset = view.getUint32(end + 16, true);
      for (let index = 0; index < count; index++) {
        edit(view, offset, index);
        offset +=
          46 +
          view.getUint16(offset + 28, true) +
          view.getUint16(offset + 30, true) +
          view.getUint16(offset + 32, true);
      }
      return new Blob([copy]);
    };
    await check(
      'jsonLimit',
      mutateDirectory((v, o, i) => {
        if (i === 1) v.setUint32(o + 24, 11 * 1024 * 1024, true);
      }),
    );
    await check(
      'expandedLimit',
      mutateDirectory((v, o, i) => {
        if (i === 0) v.setUint32(o + 24, 257 * 1024 * 1024, true);
      }),
    );
    await check(
      'duplicateEntry',
      mutateDirectory((v, o, i) => {
        if (i === 2) {
          const name = new TextEncoder().encode('manifest.json');
          new Uint8Array(v.buffer).set(name, o + 46);
          v.setUint16(o + 28, name.length, true);
        }
      }),
    );
    return errors;
  }, backup.bytes);
  for (const [name, result] of Object.entries(results)) {
    if (name === 'oldLayout' || name === 'squareLayout')
      expect(result, name).toBe('ACCEPTED');
    else expect(result, name).not.toBe('ACCEPTED');
  }
  expect(await fingerprint(page)).toEqual(before);
  await writeFile(
    '.output/backup/rejected.json',
    JSON.stringify(
      Object.fromEntries(
        Object.entries(results).filter(([, result]) => result !== 'ACCEPTED'),
      ),
      null,
      2,
    ),
  );
});

test('readonly export materializes defaults, retains old DB schema and refuses pending writes', async ({
  page,
}) => {
  await fixture(page);
  const result = await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup } = await import(path + 'backup.ts');
    const { openZip } = await import(path + 'backup-zip.ts');
    const { beginDataWrite } = await import(path + 'data-activity.ts');
    const { parsePreferences } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    const p = JSON.parse(localStorage.getItem('oripel:preferences:v2')!);
    delete p.navigation.catalog;
    localStorage.setItem('oripel:preferences:v2', JSON.stringify(p));
    const state = () => ({
      preferences: parsePreferences(
        localStorage.getItem('oripel:preferences:v2'),
      ),
      status: DEFAULT_SAVE_STATUS,
    });
    const backup = await exportBackup(state);
    const archive = await openZip(backup.blob);
    const prefs = JSON.parse(
      await (await archive.read('preferences.json', 'application/json')).text(),
    );
    const finish = beginDataWrite();
    let busy = '';
    try {
      await exportBackup(state);
    } catch (error) {
      busy = String(error);
    } finally {
      finish();
    }
    let unsaved = '';
    try {
      await exportBackup(() => ({
        ...state(),
        status: {
          ...DEFAULT_SAVE_STATUS,
          state: 'unsaved',
          hasUnsavedChanges: true,
        },
      }));
    } catch (error) {
      unsaved = String(error);
    }
    return {
      categories: prefs.navigation.catalog.categories.length,
      sites: prefs.navigation.catalog.sites.length,
      busy,
      unsaved,
    };
  });
  expect(result.categories).toBe(1);
  expect(result.sites).toBeGreaterThan(2);
  expect(result.busy).toContain('正在写入');
  expect(result.unsaved).toContain('尚未完整保存');
});

test('About and backup UI restore custom engines, preferences and images after read-only preflight', async ({
  page,
  context,
}) => {
  // Give the settings container room for its two-column margin notes.
  await page.setViewportSize({ width: 2560, height: 1440 });
  await fixture(page);
  await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/storage.ts';
    const { db } = await import(path);
    const favicon: Record<string, string> = {};
    for (const size of [16, 32, 48]) {
      const image = document.createElement('canvas');
      image.width = image.height = size;
      image.getContext('2d')!.fillRect(0, 0, size, size);
      const blob = await new Promise<Blob>((done) =>
        image.toBlob((value) => done(value!)),
      );
      const id = `favicon-${size}`;
      await db.websiteIcons.add({ id, blob });
      favicon[size] = id;
    }
    const key = 'oripel:preferences:v2';
    const preferences = JSON.parse(localStorage.getItem(key)!);
    preferences.identity = { tabTitle: '备份中的主页', wordmark: '', favicon };
    preferences.customSearchEngines = [
      {
        id: 'custom:docs',
        name: '文档搜索',
        urlTemplate: 'https://docs.example/?q=%s',
      },
    ];
    preferences.backgroundSettings.pattern = 'dashed-grid';
    preferences.backgroundSettings.patternOpacity = 24;
    preferences.habits = ['书签标题用简短中文'];
    preferences.autoLearnHabits = false;
    preferences.engine = 'custom:docs';
    preferences.enabledEngineIds.unshift('custom:docs');
    preferences.engineOrder.unshift('custom:docs');
    localStorage.setItem(key, JSON.stringify(preferences));
  });
  await page.goto('/');
  await enterSettings(page);
  await page.getByRole('button', { name: '通用', exact: true }).click();
  const about = page.getByRole('region', { name: '关于', exact: true });
  const { version } = JSON.parse(
    await readFile('packages/ui/package.json', 'utf8'),
  );
  await expect(about).toContainText(`v${version}`);
  await expect(about).toContainText('MIT');
  const repository = about.getByRole('link', { name: '开源仓库' });
  await expect(repository).toHaveAttribute(
    'href',
    'https://github.com/FAYOO777/oripel',
  );
  await expect(repository).toHaveAttribute('target', '_blank');
  await expect(repository).toHaveAttribute('rel', 'noreferrer');
  await expect(about.getByRole('link', { name: '问题反馈' })).toHaveAttribute(
    'href',
    'https://github.com/FAYOO777/oripel/issues',
  );
  const navigation = page.getByRole('navigation', { name: '设置导航' });
  await expect(
    navigation.getByRole('button', { name: '数据与备份', exact: true }),
  ).toHaveCount(0);
  const backupSection = page.getByRole('region', {
    name: '数据与备份',
    exact: true,
  });
  const backupNote = backupSection.getByRole('complementary');
  const backupControls = backupSection.locator('.settings-group');
  await expect(backupNote).toContainText(
    '浏览器原生书签和 Pel 密钥不在备份里。',
  );
  await expect(backupNote).toHaveCSS('border-inline-start-width', '1px');
  const controlsBounds = (await backupControls.boundingBox())!;
  expect((await backupNote.boundingBox())!.x).toBeGreaterThan(
    controlsBounds.x + controlsBounds.width,
  );
  const exportButton = backupSection.getByRole('button', {
    name: '导出完整备份',
    exact: true,
  });
  await expect(exportButton).toBeVisible();
  // Startup may write the daily greeting cache; inspect backup writes only after
  // that initialization, retaining the full storage fingerprint assertion.
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem('oripel:greeting:daily')),
    )
    .not.toBeNull();
  const original = await fingerprint(page);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 12_000 }),
    exportButton.click(),
  ]);
  const backup = await readFile((await download.path())!);
  expect(backup.length).toBeGreaterThan(500);
  await expect(exportButton).toBeEnabled();

  await page.evaluate(async () => {
    const mock = {
      calls: [] as string[],
      bookmarks: [{ id: 'kept-bookmark', title: '浏览器书签' }],
      storage: {
        'oripel:deepseek-key:v1': 'fixture-key',
        'oripel:ai-history:v1': { sessions: ['kept-session'] },
        'oripel:ai-usage:v1': { requests: 2 },
      },
    };
    Object.assign(window, { restoreFixture: mock });
    const intercept = {
      get: (_target: object, key: string) => () => mock.calls.push(key),
    };
    Object.assign(globalThis, {
      chrome: {
        runtime: {
          getManifest: () => ({
            version: '1.2.1',
            version_name: '1.2.1 (fixture)',
          }),
        },
        bookmarks: new Proxy({}, intercept),
        storage: { local: new Proxy({}, intercept) },
      },
    });
    localStorage.setItem('oripel:dev-deepseek-key:v1', 'local-fixture-key');
    const key = 'oripel:preferences:v2';
    const preferences = JSON.parse(localStorage.getItem(key)!);
    preferences.themeMode = 'light';
    preferences.backgroundSettings.pattern = 'none';
    preferences.engine = 'google';
    preferences.customSearchEngines = [];
    preferences.enabledEngineIds = preferences.enabledEngineIds.filter(
      (id: string) => id !== 'custom:docs',
    );
    preferences.engineOrder = preferences.engineOrder.filter(
      (id: string) => id !== 'custom:docs',
    );
    preferences.futureFeature = { intact: false };
    preferences.currentOnly = true;
    preferences.identity.tabTitle = '当前主页';
    preferences.navigation.openFolderIds = ['native:current-profile:456'];
    preferences.navigation.catalog.categories[0].name = '已修改分类';
    preferences.navigation.catalog.sites[0].name = '已修改网站';
    localStorage.setItem(key, JSON.stringify(preferences));
    window.dispatchEvent(new StorageEvent('storage', { key }));

    const path = '/@fs/root/fff-start/packages/core/src/storage.ts';
    const { db } = await import(path);
    await db.transaction(
      'rw',
      [db.wallpapers, db.wallpaperImages, db.websiteIcons, db.settings],
      async () => {
        await db.wallpapers.clear();
        await db.wallpaperImages.clear();
        await db.websiteIcons.delete('logo-a');
        await db.settings.put({ key: 'greeting', value: '当前兼容设置' });
      },
    );
  });

  const peer = await context.newPage();
  await peer.goto('/');
  await expect(peer).toHaveTitle('当前主页');
  await expect(peer.locator('html')).not.toHaveClass(/\bdark\b/);
  const peerIcon = peer.locator('link[rel="icon"][sizes="16x16"]');
  await expect(peerIcon).toHaveAttribute('href', /^blob:/);
  const previousIcon = (await peerIcon.getAttribute('href'))!;
  await expect(
    peer.getByRole('link', { name: '已修改网站', exact: true }),
  ).toBeVisible();
  const before = await fingerprint(page);
  const selected = {
    name: 'sample.oripelbackup',
    mimeType: 'application/zip',
    buffer: backup,
  };
  const picker = page.getByLabel('选择备份文件');
  await picker.setInputFiles(selected);
  const dialog = page.getByRole('dialog', { name: '备份检查通过' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('检查通过，尚未恢复备份。');
  await expect(dialog).toContainText('2 个');
  expect(await fingerprint(page)).toEqual(before);
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await picker.setInputFiles({
    name: 'bad.oripelbackup',
    mimeType: 'application/zip',
    buffer: Buffer.from('broken'),
  });
  await expect(page.getByRole('alert')).toContainText('无效');
  expect(await fingerprint(page)).toEqual(before);

  await picker.setInputFiles(selected);
  await dialog.getByRole('button', { name: '恢复此备份', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('status').filter({ hasText: '备份已恢复' }),
  ).toBeVisible();
  await expect(page).toHaveTitle('备份中的主页');
  expect(
    await page.evaluate(() => {
      const { autoLearnHabits, habits } = JSON.parse(
        localStorage.getItem('oripel:preferences:v2')!,
      );
      return { autoLearnHabits, habits };
    }),
  ).toEqual({ autoLearnHabits: false, habits: ['书签标题用简短中文'] });
  await expect(peer).toHaveTitle('备份中的主页');
  await expect(
    peer.getByRole('button', {
      name: '切换搜索引擎，当前 文档搜索',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(peer.locator('html')).toHaveClass(/\bdark\b/);
  await expect(
    peer.locator('.start-page > [data-home-wallpaper]'),
  ).toBeVisible();
  const restoredSite = peer.getByRole('link', { name: '资料 A', exact: true });
  await expect(
    restoredSite.locator('[data-website-logo="upload:logo-a"]'),
  ).toBeVisible();
  await expect(peerIcon).not.toHaveAttribute('href', previousIcon);
  await expect(peerIcon).toHaveAttribute('href', /^blob:/);
  await expect
    .poll(() =>
      peer.evaluate(
        async (url) =>
          fetch(url).then(
            () => false,
            () => true,
          ),
        previousIcon,
      ),
    )
    .toBe(true);

  const restored = await fingerprint(page);
  for (const table of [
    'wallpapers',
    'wallpaperImages',
    'websiteIcons',
    'settings',
  ])
    expect(restored[table]).toEqual(original[table]);
  const local = restored.local as Record<string, string>;
  const preferences = JSON.parse(local['oripel:preferences:v2']!);
  expect(preferences).toMatchObject({
    engine: 'custom:docs',
    customSearchEngines: [
      {
        id: 'custom:docs',
        name: '文档搜索',
        urlTemplate: 'https://docs.example/?q=%s',
      },
    ],
    enabledEngineIds: ['custom:docs', 'bing', 'google'],
    futureFeature: { intact: true },
    backgroundSettings: { pattern: 'dashed-grid', patternOpacity: 24 },
    navigation: {
      openFolderIds: ['native:current-profile:456'],
      catalog: {
        categories: [{ name: '资料' }, { name: '空分类' }],
        sites: [
          { name: '资料 A', futureSite: { intact: true } },
          { name: '资料 B' },
        ],
      },
    },
  });
  expect(preferences.engineOrder[0]).toBe('custom:docs');
  expect(preferences).not.toHaveProperty('currentOnly');
  expect(local['oripel:preferences:v1']).toBe('untouched historical backup');
  expect(local['oripel:dev-deepseek-key:v1']).toBe('local-fixture-key');
  expect(
    await page.evaluate(() => Reflect.get(window, 'restoreFixture')),
  ).toEqual({
    calls: [],
    bookmarks: [{ id: 'kept-bookmark', title: '浏览器书签' }],
    storage: {
      'oripel:deepseek-key:v1': 'fixture-key',
      'oripel:ai-history:v1': { sessions: ['kept-session'] },
      'oripel:ai-usage:v1': { requests: 2 },
    },
  });
  await page.getByRole('button', { name: '通用', exact: true }).click();
  await expect(about).toContainText('v1.2.1 (fixture)');
  await page.locator('[data-language-option="en"]').click();
  await expect(
    page.getByRole('region', { name: 'About', exact: true }),
  ).toContainText('MIT license');
});

test('restore rejects invalid archives and busy peers and rolls back on preference write failure', async ({
  page,
  context,
}) => {
  await fixture(page);
  const backup = await exportFixture(page);
  await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/storage.ts';
    const { db } = await import(path);
    await db.websiteIcons.delete('logo-a');
    await db.settings.put({ key: 'greeting', value: 'keep this setting' });
  });
  const before = await fingerprint(page);
  const peer = await context.newPage();
  await peer.route('**/__backup_fixture__', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Busy peer</title>',
    }),
  );
  await peer.goto('/__backup_fixture__');
  await peer.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/data-activity.ts';
    const { beginDataWrite } = await import(path);
    beginDataWrite();
  });

  async function attempt(kind: 'invalid' | 'busy' | 'quota') {
    return page.evaluate(
      async ({ bytes, kind }) => {
        const path = '/@fs/root/fff-start/packages/core/src/';
        const { restoreBackup } = await import(path + 'backup.ts');
        const { DEFAULT_PREFERENCES } = await import(path + 'preferences.ts');
        const { DEFAULT_SAVE_STATUS } = await import(
          path + 'preferences-storage.ts'
        );
        let file = new Blob([new Uint8Array(bytes)]);
        if (kind === 'invalid') {
          const { openZip, packZip, jsonBlob } = await import(
            path + 'backup-zip.ts'
          );
          const archive = await openZip(file);
          const manifest = await archive.read(
            'manifest.json',
            'application/json',
          );
          file = await packZip(
            new Map([
              [
                'manifest.json',
                jsonBlob({
                  ...JSON.parse(await manifest.text()),
                  formatVersion: 99,
                }),
              ],
              [
                'preferences.json',
                await archive.read('preferences.json', 'application/json'),
              ],
              [
                'settings.json',
                await archive.read('settings.json', 'application/json'),
              ],
            ]),
          );
        }
        const write = Storage.prototype.setItem;
        if (kind === 'quota') {
          Storage.prototype.setItem = function (key, value) {
            if (key === 'oripel:preferences:v2')
              throw new DOMException('fixture quota', 'QuotaExceededError');
            return write.call(this, key, value);
          };
        }
        try {
          await restoreBackup(file, {
            readState: () => ({
              preferences: DEFAULT_PREFERENCES,
              status: DEFAULT_SAVE_STATUS,
            }),
          });
          return 'ACCEPTED';
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        } finally {
          Storage.prototype.setItem = write;
        }
      },
      { bytes: backup.bytes, kind },
    );
  }

  expect(await attempt('invalid')).toContain('不支持的备份格式或版本');
  expect(await attempt('busy')).toContain('其他标签页');
  expect(await fingerprint(page)).toEqual(before);
  await peer.close();
  expect(await attempt('quota')).toContain('已还原原有图片与设置');
  expect(await fingerprint(page)).toEqual(before);
});

test('no database creation or upgrade; export detects peers and changing snapshots', async ({
  page,
  context,
}) => {
  await page.route('**/__backup_fixture__', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Isolated blank origin</title>',
    }),
  );
  await page.goto('/__backup_fixture__');
  const absent = await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup } = await import(path + 'backup.ts');
    const { DEFAULT_PREFERENCES } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    const before = await indexedDB.databases();
    const result = await exportBackup(() => ({
      preferences: DEFAULT_PREFERENCES,
      status: DEFAULT_SAVE_STATUS,
    }));
    return {
      before,
      after: await indexedDB.databases(),
      summary: result.summary,
      prefs: localStorage.getItem('oripel:preferences:v2'),
    };
  });
  expect(absent.after).toEqual(absent.before);
  expect(absent.prefs).toBeNull();
  expect(absent.summary.websites).toBeGreaterThan(0);
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const open = indexedDB.open('oripel', 10);
      open.onupgradeneeded = () =>
        open.result.createObjectStore('settings', { keyPath: 'key' });
      open.onsuccess = () => {
        open.result.close();
        resolve();
      };
    });
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup } = await import(path + 'backup.ts');
    const { DEFAULT_PREFERENCES } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    await exportBackup(() => ({
      preferences: DEFAULT_PREFERENCES,
      status: DEFAULT_SAVE_STATUS,
    }));
  });
  expect(
    await page.evaluate(
      async () =>
        (await indexedDB.databases()).find((db) => db.name === 'oripel')
          ?.version,
    ),
  ).toBe(10);
  const peer = await context.newPage();
  await peer.route('**/__backup_fixture__', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Peer</title>' }),
  );
  await peer.goto('/__backup_fixture__');
  await peer.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/data-activity.ts';
    const { registerBackupGuard } = await import(path);
    registerBackupGuard(() => true);
  });
  const busy = await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup } = await import(path + 'backup.ts');
    const { DEFAULT_PREFERENCES } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    try {
      await exportBackup(() => ({
        preferences: DEFAULT_PREFERENCES,
        status: DEFAULT_SAVE_STATUS,
      }));
      return 'ACCEPTED';
    } catch (error) {
      return String(error);
    }
  });
  expect(busy).toContain('其他标签页');
  await peer.close();
  const consistency = await page.evaluate(async () => {
    const path = '/@fs/root/fff-start/packages/core/src/';
    const { exportBackup } = await import(path + 'backup.ts');
    const { parsePreferences } = await import(path + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      path + 'preferences-storage.ts'
    );
    const original = Blob.prototype.arrayBuffer;
    let changes = 0;
    Blob.prototype.arrayBuffer = async function () {
      const result = await original.call(this);
      if (
        this.type === '' &&
        new TextDecoder().decode(result).includes('"format":"oripel-backup"')
      ) {
        changes++;
        localStorage.setItem(
          'oripel:preferences:v2',
          JSON.stringify({ schemaVersion: 2, testRevision: changes }),
        );
      }
      return result;
    };
    try {
      await exportBackup(() => ({
        preferences: parsePreferences(
          localStorage.getItem('oripel:preferences:v2'),
        ),
        status: DEFAULT_SAVE_STATUS,
      }));
      return { changes, error: 'ACCEPTED' };
    } catch (error) {
      return { changes, error: String(error) };
    } finally {
      Blob.prototype.arrayBuffer = original;
    }
  });
  expect(consistency.changes).toBe(2);
  expect(consistency.error).toContain('数据发生变化');
});

test('backup validation accepts valid or omitted layout.aiSize and rejects invalid values (P0-06)', () => {
  const portableNavigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete portableNavigation.openFolderIds;
  const base = {
    ...DEFAULT_PREFERENCES,
    navigation: portableNavigation,
    schemaVersion: 2,
  };
  expect(() =>
    validatePreferences(
      {
        ...base,
        layout: {
          navigationWidth: 'standard',
          searchWidth: 'standard',
          aiSize: 'large',
        },
      },
      new Set(),
      new Set(),
    ),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      {
        ...base,
        layout: { navigationWidth: 'standard', searchWidth: 'standard' },
      },
      new Set(),
      new Set(),
    ),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      {
        ...base,
        layout: {
          navigationWidth: 'standard',
          searchWidth: 'standard',
          aiSize: 'invalid',
        },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow();
});

test('backup validation accepts explicit onboarding choices and older backups without the field', () => {
  const navigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete navigation.openFolderIds;
  const previousBackup = {
    ...DEFAULT_PREFERENCES,
    schemaVersion: 2,
    navigation,
  };
  for (const record of [
    previousBackup,
    { ...previousBackup, onboardingCompleted: false },
    { ...previousBackup, onboardingCompleted: true },
  ])
    expect(() =>
      validatePreferences(record, new Set(), new Set()),
    ).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...previousBackup, onboardingCompleted: 'false' },
      new Set(),
      new Set(),
    ),
  ).toThrow('使用引导状态无效。');
});

test('backup validation accepts supported or omitted language values and rejects unknown values', () => {
  const navigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete navigation.openFolderIds;
  const base = {
    ...DEFAULT_PREFERENCES,
    schemaVersion: 2,
    navigation,
  };
  const withoutLanguage: Record<string, unknown> = { ...base };
  delete withoutLanguage.language;
  for (const record of [
    withoutLanguage,
    { ...base, language: 'system' },
    { ...base, language: 'zh-CN' },
    { ...base, language: 'en' },
  ])
    expect(() =>
      validatePreferences(record, new Set(), new Set()),
    ).not.toThrow();
  expect(() =>
    validatePreferences({ ...base, language: 'zh-TW' }, new Set(), new Set()),
  ).toThrow('备份包含不支持的设置值。');
});

test('backup validation accepts boolean or omitted backgroundSettings.followTheme and rejects non-boolean values', () => {
  const portableNavigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete portableNavigation.openFolderIds;
  const base = {
    ...DEFAULT_PREFERENCES,
    navigation: portableNavigation,
    schemaVersion: 2,
  };
  const bg = {
    mode: 'solid',
    wallpaperId: null,
    color: '#151819',
    wallpaperOverlay: 50,
    wallpaperBlur: 0,
  };
  expect(() =>
    validatePreferences(
      { ...base, backgroundSettings: { ...bg, followTheme: true } },
      new Set(),
      new Set(),
    ),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...base, backgroundSettings: { ...bg, followTheme: 'yes' } },
      new Set(),
      new Set(),
    ),
  ).toThrow();
});

test('backup validation accepts valid or omitted background pattern/opacity and rejects invalid values', () => {
  const portableNavigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete portableNavigation.openFolderIds;
  const base = {
    ...DEFAULT_PREFERENCES,
    navigation: portableNavigation,
    schemaVersion: 2,
  };
  const bg = {
    mode: 'solid',
    wallpaperId: null,
    color: '#151819',
    wallpaperOverlay: 50,
    wallpaperBlur: 0,
  };
  for (const pattern of [
    undefined,
    'circuit',
    'wiggle',
    'cross',
    'dashed-grid',
  ])
    expect(() =>
      validatePreferences(
        {
          ...base,
          backgroundSettings: {
            ...bg,
            ...(pattern ? { pattern, patternOpacity: 24 } : {}),
          },
        },
        new Set(),
        new Set(),
      ),
    ).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...base, backgroundSettings: { ...bg, pattern: 'leopard' } },
      new Set(),
      new Set(),
    ),
  ).toThrow();
  expect(() =>
    validatePreferences(
      {
        ...base,
        backgroundSettings: { ...bg, pattern: 'dots', patternOpacity: 2 },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow();
  expect(() =>
    validatePreferences(
      {
        ...base,
        backgroundSettings: { ...bg, pattern: 'dots', patternOpacity: 41 },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow();
  expect(() =>
    validatePreferences(
      {
        ...base,
        backgroundSettings: { ...bg, pattern: 'dots', patternOpacity: 12.5 },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow();
});

test('backup validation accepts valid or omitted identity.wordmarkFont and rejects invalid values', () => {
  const portableNavigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete portableNavigation.openFolderIds;
  const base = {
    ...DEFAULT_PREFERENCES,
    navigation: portableNavigation,
    schemaVersion: 2,
  };
  const identity = {
    tabTitle: '',
    wordmark: '',
    wordmarkColor: '',
    favicon: null,
  };
  expect(() =>
    validatePreferences(
      { ...base, identity: { ...identity, wordmarkFont: 'orbitron' } },
      new Set(),
      new Set(),
    ),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...base, identity: { ...identity, wordmarkFont: '' } },
      new Set(),
      new Set(),
    ),
  ).not.toThrow();
  expect(() =>
    validatePreferences(
      { ...base, identity: { ...identity, wordmarkFont: 'comic-sans' } },
      new Set(),
      new Set(),
    ),
  ).toThrow();
  expect(() =>
    validatePreferences(
      { ...base, identity: { ...identity, wordmarkFont: 123 } },
      new Set(),
      new Set(),
    ),
  ).toThrow();
});

test('bookmarkFolderIcons validates whitelist/limit and is excluded from portable backups', async ({
  page,
}) => {
  const oversized: Record<string, string> = {};
  for (let i = 0; i < 510; i++) oversized[`scope:f${i}`] = 'code';
  oversized['scope:invalid-icon'] = 'not-a-valid-icon';
  oversized[''] = 'globe';
  const parsed = parsePreferences(
    JSON.stringify({
      ...DEFAULT_PREFERENCES,
      bookmarkFolderIcons: oversized,
    }),
  );
  expect(Object.keys(parsed.bookmarkFolderIcons ?? {})).toHaveLength(500);
  expect(parsed.bookmarkFolderIcons?.['scope:invalid-icon']).toBeUndefined();
  expect(parsed.bookmarkFolderIcons?.['']).toBeUndefined();

  const portableNavigation: Record<string, unknown> = {
    ...DEFAULT_PREFERENCES.navigation,
    catalog: { categories: [], sites: [] },
  };
  delete portableNavigation.openFolderIds;
  expect(() =>
    validatePreferences(
      {
        ...DEFAULT_PREFERENCES,
        navigation: portableNavigation,
        schemaVersion: 2,
        bookmarkFolderIcons: { 'isolated:work': 'code' },
      },
      new Set(),
      new Set(),
    ),
  ).toThrow();

  await page.route('**/__backup_folder_icons__', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Isolated folder icon backup test</title>',
    }),
  );
  await page.goto('/__backup_folder_icons__');
  const result = await page.evaluate(async () => {
    const core = '/@fs/root/fff-start/packages/core/src/';
    const { DEFAULT_PREFERENCES, PREFERENCES_KEY, parsePreferences } =
      await import(core + 'preferences.ts');
    const { DEFAULT_SAVE_STATUS } = await import(
      core + 'preferences-storage.ts'
    );
    const { exportBackup, restoreBackup } = await import(core + 'backup.ts');
    const { openZip } = await import(core + 'backup-zip.ts');

    const localIcons = { 'local-scope:folder-1': 'sparkles' };
    const stored = JSON.stringify({
      ...DEFAULT_PREFERENCES,
      schemaVersion: 2,
      bookmarkFolderIcons: localIcons,
    });
    localStorage.setItem(PREFERENCES_KEY, stored);
    const { blob } = await exportBackup(() => ({
      preferences: parsePreferences(localStorage.getItem(PREFERENCES_KEY)),
      status: DEFAULT_SAVE_STATUS,
    }));
    const archive = await openZip(blob);
    const exportedPrefs = JSON.parse(
      await (await archive.read('preferences.json', 'application/json')).text(),
    ) as Record<string, unknown>;

    // Replace local icons before restore, then verify restore preserves current local icons.
    const currentWithDifferentIcons = JSON.stringify({
      ...DEFAULT_PREFERENCES,
      schemaVersion: 2,
      bookmarkFolderIcons: { 'local-scope:folder-9': 'terminal' },
    });
    localStorage.setItem(PREFERENCES_KEY, currentWithDifferentIcons);
    await restoreBackup(blob, {
      readState: () => ({
        preferences: parsePreferences(localStorage.getItem(PREFERENCES_KEY)),
        status: DEFAULT_SAVE_STATUS,
      }),
    });
    const restoredRaw = localStorage.getItem(PREFERENCES_KEY) ?? '';
    return {
      hasExportedIcons: Object.hasOwn(exportedPrefs, 'bookmarkFolderIcons'),
      restoredIcons: JSON.parse(restoredRaw).bookmarkFolderIcons,
    };
  });
  expect(result.hasExportedIcons).toBe(false);
  expect(result.restoredIcons).toEqual({ 'local-scope:folder-9': 'terminal' });
});
