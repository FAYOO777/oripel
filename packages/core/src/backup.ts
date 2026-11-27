import { FAVICON_SIZES, parseIdentitySettings } from './identity';
import { favoriteCatalog } from './favorite-catalog';
import { PREFERENCES_KEY, type Preferences } from './preferences';
import type { PreferenceSaveStatus } from './preferences-storage';
import { assertDataIdle, dataRevision } from './data-activity';
import { decodeImage, inspectWallpaper } from './wallpapers';
import { aborted, digest, jsonBlob, openZip, packZip } from './backup-zip';
import corePackage from '../package.json';
import {
  BACKUP_LIMITS,
  record,
  requireValue,
  safeJson,
  validateManifest,
  validatePreferences,
  validateSettings,
  type BackupFile,
  type BackupManifest,
  type BackupSummary,
  type RecordValue,
} from './backup-format';
export { BACKUP_LIMITS } from './backup-format';
export type { BackupManifest, BackupSummary } from './backup-format';

type Tables = Record<
  'settings' | 'wallpapers' | 'wallpaperImages' | 'websiteIcons',
  RecordValue[]
>;
type ReadState = () => {
  preferences: Preferences;
  status: PreferenceSaveStatus;
};
const tableNames = [
  'settings',
  'wallpapers',
  'wallpaperImages',
  'websiteIcons',
] as const;

/** Native readonly connection: do not let Dexie create/upgrade an absent/old DB. */
async function readTables(): Promise<Tables> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('oripel');
    let absent = false;
    request.onupgradeneeded = () => {
      absent = true;
      request.transaction!.abort();
    };
    const result: Tables = {
      settings: [],
      wallpapers: [],
      wallpaperImages: [],
      websiteIcons: [],
    };
    request.onerror = () =>
      absent
        ? resolve(result)
        : reject(new Error('无法读取图片存储，请检查浏览器权限。'));
    request.onsuccess = () => {
      const db = request.result;
      if (
        db.version > 30 ||
        [...db.objectStoreNames].some(
          (name) => !tableNames.includes(name as (typeof tableNames)[number]),
        )
      ) {
        db.close();
        reject(new Error('图片数据库版本不兼容，无法完整导出。'));
        return;
      }
      const names = tableNames.filter((name) =>
        db.objectStoreNames.contains(name),
      );
      if (!names.length) {
        db.close();
        resolve(result);
        return;
      }
      const tx = db.transaction(names, 'readonly');
      for (const name of names) {
        const rows = tx
          .objectStore(name)
          .getAll(undefined, BACKUP_LIMITS.entries + 1);
        rows.onsuccess = () => {
          result[name] = rows.result as RecordValue[];
        };
      }
      tx.oncomplete = () => {
        db.close();
        if (
          Object.values(result).some(
            (rows) => rows.length > BACKUP_LIMITS.entries,
          )
        )
          reject(new Error('存储条目超过备份限制。'));
        else resolve(result);
      };
      tx.onabort = tx.onerror = () => {
        db.close();
        reject(new Error('读取图片快照失败，未生成备份。'));
      };
    };
  });
}

function portablePreferences(preferences: Preferences, raw: string | null) {
  const persisted =
    raw === null ? {} : record(safeJson(new TextEncoder().encode(raw)));
  requireValue(
    persisted.schemaVersion === undefined || persisted.schemaVersion === 2,
    '当前偏好版本不兼容，无法安全导出。',
  );
  // Fill absent historical fields, but do not silently repair explicitly invalid
  // persisted collections or URLs through the ordinary forgiving parser.
  const nav = {
    ...preferences.navigation,
    ...(persisted.navigation === undefined ? {} : record(persisted.navigation)),
  };
  const catalog =
    nav.catalog === undefined
      ? favoriteCatalog(preferences.navigation)
      : nav.catalog;
  const portable = {
    ...preferences,
    ...persisted,
    schemaVersion: 2,
    layout: {
      ...preferences.layout,
      ...(persisted.layout === undefined ? {} : record(persisted.layout)),
    },
    ...(persisted.backgroundSettings !== undefined
      ? {
          backgroundSettings: {
            ...preferences.backgroundSettings,
            ...record(persisted.backgroundSettings),
          },
        }
      : {}),
    navigation: { ...nav, catalog },
  } as RecordValue;
  delete record(portable.navigation).openFolderIds;
  delete portable.bookmarkProfileScope;
  return portable;
}

async function fingerprint(
  tables: Tables,
  raw: string | null,
  signal?: AbortSignal,
) {
  let binaryBytes = 0;
  for (const name of tableNames)
    for (const row of tables[name])
      for (const value of Object.values(row))
        if (value instanceof Blob) binaryBytes += value.size;
  requireValue(
    binaryBytes <= BACKUP_LIMITS.expandedBytes,
    '图片资源总量超过 256MiB。',
  );
  const normalized: RecordValue = { raw };
  for (const name of tableNames) {
    const rows: RecordValue[] = [];
    for (const row of tables[name]) {
      const fields: RecordValue = {};
      for (const [key, value] of Object.entries(row))
        fields[key] =
          value instanceof Blob
            ? {
                size: value.size,
                mime: value.type,
                sha256: await digest(value, signal),
              }
            : value;
      rows.push(fields);
    }
    normalized[name] = rows;
  }
  return digest(jsonBlob(normalized), signal);
}

async function describe(
  blob: Blob,
  path?: string,
  signal?: AbortSignal,
): Promise<BackupFile> {
  const sha256 = await digest(blob, signal);
  return {
    path: path ?? `assets/${sha256}.bin`,
    mime: blob.type,
    size: blob.size,
    sha256,
  };
}
function references(manifest: BackupManifest) {
  return [
    manifest.documents.preferences,
    manifest.documents.settings,
    ...manifest.wallpapers.flatMap((w) => [w.original, w.thumbnail]),
    ...manifest.logos.map((l) => l.image),
  ];
}
function fileMap(manifest: BackupManifest) {
  const files = new Map<string, BackupFile>();
  for (const ref of references(manifest)) {
    const previous = files.get(ref.path);
    requireValue(
      !previous ||
        (previous.sha256 === ref.sha256 &&
          previous.size === ref.size &&
          previous.mime === ref.mime),
      '资源描述冲突。',
    );
    files.set(ref.path, ref);
  }
  return files;
}

async function imageSize(
  blob: Blob,
  role: 'original' | 'thumbnail' | 'logo',
  signal?: AbortSignal,
) {
  aborted(signal);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = blob.type;
  const signature =
    type === 'image/png'
      ? [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)
      : type === 'image/jpeg'
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : type === 'image/webp' &&
          String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
          String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  requireValue(signature && bytes.length >= 24, '图片 MIME 与文件签名不符。');
  const pixels =
    role === 'original' ? 24_000_000 : role === 'logo' ? 128 * 128 : 360 * 240;
  inspectWallpaper(bytes, type, pixels);
  // Preflight basic WebP dimensions as well as VP8X/PNG/JPEG before decode.
  if (type === 'image/webp') {
    const view = new DataView(bytes.buffer),
      chunk = String.fromCharCode(...bytes.slice(12, 16));
    let width = 0,
      height = 0;
    if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 47) {
      const bits = view.getUint32(21, true);
      width = 1 + (bits & 0x3fff);
      height = 1 + ((bits >>> 14) & 0x3fff);
    } else if (chunk === 'VP8 ' && bytes.length >= 30) {
      width = view.getUint16(26, true) & 0x3fff;
      height = view.getUint16(28, true) & 0x3fff;
    }
    requireValue(width * height <= pixels, '图片像素超过限制。');
  }
  const image = await decodeImage(blob).catch(() => {
    throw new Error('备份图片损坏或无法解码。');
  });
  aborted(signal);
  const width = image.naturalWidth,
    height = image.naturalHeight;
  requireValue(
    width > 0 && height > 0 && width * height <= pixels,
    '图片尺寸超出限制。',
  );
  if (role === 'thumbnail')
    requireValue(width <= 360 && height <= 240, '壁纸缩略图尺寸无效。');
  if (role === 'logo')
    requireValue(
      width <= 128 && height <= 128 && type === 'image/png',
      '上传 Logo 尺寸或格式无效。',
    );
  return { width, height };
}
async function validateContents(
  manifest: BackupManifest,
  files: Map<string, Blob>,
  signal?: AbortSignal,
): Promise<BackupSummary> {
  const preferencesBlob = files.get('preferences.json')!,
    settingsBlob = files.get('settings.json')!;
  const preferences = safeJson(
    new Uint8Array(await preferencesBlob.arrayBuffer()),
  );
  const counts = validatePreferences(
    preferences,
    new Set(manifest.wallpapers.map((w) => w.id)),
    new Set(manifest.logos.map((l) => l.id)),
  );
  validateSettings(safeJson(new Uint8Array(await settingsBlob.arrayBuffer())));
  const decoded = new Map<string, { width: number; height: number }>();
  for (const w of manifest.wallpapers) {
    for (const role of ['original', 'thumbnail'] as const) {
      const ref = w[role],
        key = `${role}:${ref.path}`;
      if (!decoded.has(key))
        decoded.set(key, await imageSize(files.get(ref.path)!, role, signal));
      if (role === 'original') {
        const size = decoded.get(key)!;
        requireValue(
          size.width === w.width && size.height === w.height,
          '壁纸元数据与实际图片尺寸不符。',
        );
      }
    }
  }
  for (const l of manifest.logos) {
    const key = `logo:${l.image.path}`;
    if (!decoded.has(key))
      decoded.set(
        key,
        await imageSize(files.get(l.image.path)!, 'logo', signal),
      );
  }
  const favicon = parseIdentitySettings(record(preferences).identity).favicon;
  if (favicon)
    for (const size of FAVICON_SIZES) {
      const logo = manifest.logos.find((logo) => logo.id === favicon[size])!;
      const actual = decoded.get(`logo:${logo.image.path}`)!;
      requireValue(
        actual.width === size && actual.height === size,
        `标签页图标 ${size}×${size} 的实际尺寸不符。`,
      );
    }
  const resourceBytes = [...fileMap(manifest).values()]
    .filter((f) => f.path.startsWith('assets/'))
    .reduce((sum, f) => sum + f.size, 0);
  return {
    createdAt: manifest.createdAt,
    formatVersion: 1,
    ...counts,
    wallpapers: manifest.wallpapers.length,
    wallpaperBytes: manifest.wallpapers.reduce(
      (sum, w) => sum + w.original.size + w.thumbnail.size,
      0,
    ),
    logos: manifest.logos.length,
    logoBytes: manifest.logos.reduce((sum, l) => sum + l.image.size, 0),
    resourceBytes,
    warnings: [
      ...counts.warnings,
      '浏览器原生书签及其展开标识不包含在备份中。',
      '本次仅完成文件检查，未恢复或修改任何数据。',
      '跨浏览器迁移使用相同文件格式；当前版本尚不提供恢复。',
    ],
  };
}

async function assemble(
  tables: Tables,
  preferences: RecordValue,
  signal?: AbortSignal,
) {
  const files = new Map<string, Blob>();
  async function add(blob: unknown, path?: string) {
    requireValue(blob instanceof Blob, '图片资源缺失或格式错误。');
    const ref = await describe(blob, path, signal);
    files.set(ref.path, blob);
    return ref;
  }
  const images = new Map(tables.wallpaperImages.map((row) => [row.id, row]));
  requireValue(
    images.size === tables.wallpaperImages.length &&
      images.size === tables.wallpapers.length,
    '壁纸原图与元数据数量不一致。',
  );
  const wallpapers: BackupManifest['wallpapers'] = [];
  for (const row of tables.wallpapers) {
    const { thumbnail, ...metadata } = row;
    const original = await add(images.get(row.id)?.blob);
    const thumb = await add(thumbnail);
    wallpapers.push({
      ...metadata,
      original,
      thumbnail: thumb,
    } as BackupManifest['wallpapers'][number]);
  }
  const logos: BackupManifest['logos'] = [];
  for (const row of tables.websiteIcons) {
    const { blob, ...metadata } = row;
    logos.push({
      ...metadata,
      image: await add(blob),
    } as BackupManifest['logos'][number]);
  }
  const manifest = validateManifest({
    format: 'oripel-backup',
    formatVersion: 1,
    preferencesSchemaVersion: 2,
    createdAt: new Date().toISOString(),
    appVersion: corePackage.version,
    documents: {
      preferences: await add(jsonBlob(preferences), 'preferences.json'),
      settings: await add(jsonBlob(tables.settings), 'settings.json'),
    },
    wallpapers,
    logos,
  });
  const manifestDocument = jsonBlob(manifest);
  safeJson(new Uint8Array(await manifestDocument.arrayBuffer()));
  files.set('manifest.json', manifestDocument);
  const expanded = [...files.values()].reduce(
    (sum, blob) => sum + blob.size,
    0,
  );
  requireValue(
    files.size <= BACKUP_LIMITS.entries &&
      expanded <= BACKUP_LIMITS.expandedBytes,
    '备份资源总量超限。',
  );
  const summary = await validateContents(manifest, files, signal);
  return { manifest, files, summary };
}

/** Reads only. Refuses pending memory edits and checks the complete snapshot twice. */
export async function exportBackup(readState: ReadState, signal?: AbortSignal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    aborted(signal);
    await assertDataIdle();
    const revision = dataRevision();
    const state = readState();
    requireValue(
      state.status.state === 'saved',
      '当前修改尚未完整保存，请先处理保存错误再导出。',
    );
    const raw = localStorage.getItem(PREFERENCES_KEY);
    const tables = await readTables();
    const before = await fingerprint(tables, raw, signal);
    const { files, summary } = await assemble(
      tables,
      portablePreferences(state.preferences, raw),
      signal,
    );
    const blob = await packZip(files, signal);
    await assertDataIdle();
    const after = await fingerprint(
      await readTables(),
      localStorage.getItem(PREFERENCES_KEY),
      signal,
    );
    if (
      before === after &&
      raw === localStorage.getItem(PREFERENCES_KEY) &&
      revision === dataRevision() &&
      readState().status.state === 'saved'
    )
      return {
        blob,
        summary,
        filename: `oripel-${summary.createdAt.replaceAll(/[:.]/g, '-')}.oripelbackup`,
      };
  }
  throw new Error(
    '导出期间数据发生变化，请暂停编辑并关闭其他 Oripel 标签页后重试。',
  );
}

/** No database/localStorage access: analyze only the explicitly selected file. */
export async function inspectBackup(
  file: Blob,
  signal?: AbortSignal,
): Promise<BackupSummary> {
  const archive = await openZip(file, signal);
  const manifestBlob = await archive.read('manifest.json', 'application/json');
  const manifest = validateManifest(
    safeJson(new Uint8Array(await manifestBlob.arrayBuffer())),
  );
  const expected = fileMap(manifest);
  requireValue(
    archive.entries.size === expected.size + 1 &&
      [...archive.entries.keys()].every(
        (name) => name === 'manifest.json' || expected.has(name),
      ),
    '备份文件清单与 ZIP 内容不一致。',
  );
  const files = new Map<string, Blob>();
  for (const [name, ref] of expected) {
    requireValue(
      archive.entries.get(name)?.size === ref.size,
      '资源缺失或声明大小不符。',
    );
    const blob = await archive.read(name, ref.mime);
    requireValue(
      (await digest(blob, signal)) === ref.sha256,
      'SHA-256 完整性检查失败。',
    );
    files.set(name, blob);
  }
  return validateContents(manifest, files, signal);
}
