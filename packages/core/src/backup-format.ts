import { normalizeAiHabits } from './ai-habits';
import {
  BACKGROUND_PATTERNS,
  PATTERN_OPACITY_MAX,
  PATTERN_OPACITY_MIN,
} from './background';
import {
  FAVICON_SIZES,
  IDENTITY_TEXT_LIMITS,
  isFaviconReference,
  isValidWordmarkColor,
  isValidWordmarkFont,
  validateIdentityText,
} from './identity';
import { isWebsiteLogo, websiteLogoImageId } from './navigation';
import { CARD_RADIUS_MAX } from './preferences';
import {
  isAiModelId,
  isAiProviderId,
  normalizeAiBaseUrl,
  usesAiBaseUrl,
} from './ai-providers';
import {
  MAX_CUSTOM_SEARCH_ENGINES,
  SEARCH_ENGINES,
  isCustomSearchEngine,
} from './search';
import { THEME_PALETTES } from './theme';

export const BACKUP_LIMITS = {
  archiveBytes: 256 * 1024 * 1024,
  expandedBytes: 256 * 1024 * 1024,
  jsonBytes: 10 * 1024 * 1024,
  entries: 10_000,
  directoryBytes: 4 * 1024 * 1024,
} as const;
export type RecordValue = Record<string, unknown>;
export interface BackupFile {
  path: string;
  mime: string;
  size: number;
  sha256: string;
}
export interface BackupWallpaper {
  id: string;
  name: string;
  createdAt: number;
  size: number;
  width: number;
  height: number;
  original: BackupFile;
  thumbnail: BackupFile;
  [key: string]: unknown;
}
export interface BackupManifest {
  format: 'oripel-backup';
  formatVersion: 1;
  preferencesSchemaVersion: 2;
  createdAt: string;
  appVersion: string;
  documents: { preferences: BackupFile; settings: BackupFile };
  wallpapers: BackupWallpaper[];
  logos: { id: string; image: BackupFile; [key: string]: unknown }[];
}
export interface BackupSummary {
  createdAt: string;
  formatVersion: number;
  categories: number;
  websites: number;
  wallpapers: number;
  wallpaperBytes: number;
  logos: number;
  logoBytes: number;
  resourceBytes: number;
  warnings: string[];
}
export function requireValue(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export function record(value: unknown): RecordValue {
  requireValue(
    value && typeof value === 'object' && !Array.isArray(value),
    '备份对象结构无效。',
  );
  return value as RecordValue;
}
export function text(value: unknown, max = 200): string {
  requireValue(
    typeof value === 'string' && value.length > 0 && value.length <= max,
    '备份文字或标识无效。',
  );
  return value;
}
export function integer(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  requireValue(
    typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= max,
    '备份数值无效或超出限制。',
  );
  return value;
}
export function array(value: unknown): unknown[] {
  requireValue(
    Array.isArray(value) && value.length <= BACKUP_LIMITS.entries,
    '备份列表无效或条目过多。',
  );
  return value;
}
function unique(values: string[]) {
  requireValue(
    new Set(values).size === values.length,
    '备份存在重复 ID 或排序项。',
  );
  return values;
}
export function safeJson(bytes: Uint8Array): unknown {
  requireValue(
    bytes.length <= BACKUP_LIMITS.jsonBytes,
    'JSON 超过 10MiB 限制。',
  );
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('备份 JSON 无效。');
  }
  let nodes = 0;
  function visit(item: unknown, depth: number) {
    requireValue(++nodes <= 200_000 && depth <= 64, 'JSON 结构过于复杂。');
    if (typeof item === 'number')
      requireValue(Number.isFinite(item), 'JSON 数值无效。');
    if (!item || typeof item !== 'object') return;
    for (const [key, child] of Object.entries(item)) {
      requireValue(
        !['__proto__', 'prototype', 'constructor'].includes(key),
        'JSON 包含不安全属性。',
      );
      visit(child, depth + 1);
    }
  }
  visit(value, 0);
  return value;
}
function rank(value: unknown) {
  requireValue(
    typeof value === 'number' && Number.isFinite(value),
    '分类或网站排序值无效。',
  );
}
function member(value: unknown, choices: readonly string[]) {
  requireValue(
    typeof value === 'string' && choices.includes(value),
    '备份包含不支持的设置值。',
  );
}
export function validatePreferences(
  value: unknown,
  wallpaperIds: Set<string>,
  logoIds: Set<string>,
) {
  const p = record(value);
  requireValue(p.schemaVersion === 2, '偏好 schemaVersion 不兼容。');
  if (Object.hasOwn(p, 'onboardingCompleted'))
    requireValue(
      typeof p.onboardingCompleted === 'boolean',
      '使用引导状态无效。',
    );
  if (p.language !== undefined) member(p.language, ['system', 'zh-CN', 'en']);
  member(p.themeMode, ['dark', 'light', 'system']);
  if (p.themePalette !== undefined) member(p.themePalette, THEME_PALETTES);
  member(p.sidebarMode, ['pinned', 'hover', 'collapsed']);
  member(p.background, ['lake', 'ink', 'slate', 'pine']);
  requireValue(typeof p.onlineSuggestions === 'boolean', '在线建议设置无效。');
  const custom =
    p.customSearchEngines === undefined ? [] : array(p.customSearchEngines);
  requireValue(
    custom.length <= MAX_CUSTOM_SEARCH_ENGINES &&
      custom.every(isCustomSearchEngine),
    '自定义搜索引擎设置无效。',
  );
  const registered = unique([
    ...SEARCH_ENGINES.map(({ id }) => id),
    ...custom.map(({ id }) => id),
  ]);
  const engines = unique(array(p.enabledEngineIds).map((v) => text(v)));
  requireValue(
    engines.length &&
      engines.every((id) => registered.includes(id)) &&
      engines.includes(text(p.engine)),
    '搜索引擎设置无效。',
  );
  if (p.aiDefaultMode !== undefined)
    member(p.aiDefaultMode, ['plan', 'single']);
  if (p.aiProvider !== undefined)
    requireValue(isAiProviderId(p.aiProvider), 'Pel 服务商设置无效。');
  if (p.aiModels !== undefined)
    requireValue(
      Object.entries(record(p.aiModels)).every(
        ([id, model]) => isAiProviderId(id) && isAiModelId(model),
      ),
      'Pel 模型设置无效。',
    );
  if (p.aiBaseUrls !== undefined)
    requireValue(
      Object.entries(record(p.aiBaseUrls)).every(
        ([id, base]) =>
          usesAiBaseUrl(id) && normalizeAiBaseUrl(base) !== undefined,
      ),
      'Pel 接口地址无效。',
    );
  if (p.autoLearnHabits !== undefined)
    requireValue(typeof p.autoLearnHabits === 'boolean', 'Pel 习惯设置无效。');
  if (p.habits !== undefined)
    requireValue(
      Array.isArray(p.habits) &&
        JSON.stringify(normalizeAiHabits(p.habits)) ===
          JSON.stringify(p.habits),
      'Pel 习惯列表无效。',
    );
  if (p.aiShareCatalog !== undefined)
    requireValue(
      typeof p.aiShareCatalog === 'boolean',
      'Pel 目录共享设置无效。',
    );
  if (p.searchOpenMode !== undefined)
    member(p.searchOpenMode, ['current', 'new-tab']);
  if (p.engineOrder !== undefined) {
    const order = unique(array(p.engineOrder).map((v) => text(v)));
    requireValue(
      order.length === registered.length &&
        registered.every((id) => order.includes(id)),
      '搜索引擎顺序无效。',
    );
  }
  const layout = record(p.layout);
  member(layout.navigationWidth, ['compact', 'standard', 'spacious']);
  member(layout.searchWidth, ['compact', 'standard', 'spacious']);
  if (layout.aiSize !== undefined)
    member(layout.aiSize, ['medium', 'large', 'max']);
  if (layout.cardRadius !== undefined)
    integer(layout.cardRadius, CARD_RADIUS_MAX);
  if (layout.navigationSide !== undefined)
    member(layout.navigationSide, ['left', 'right']);
  if (layout.mirrorRightLayout !== undefined)
    requireValue(
      typeof layout.mirrorRightLayout === 'boolean',
      '布局镜像设置无效。',
    );
  if (p.backgroundSettings !== undefined) {
    const bg = record(p.backgroundSettings);
    member(bg.mode, ['wallpaper', 'solid']);
    if (bg.followTheme !== undefined)
      requireValue(
        typeof bg.followTheme === 'boolean',
        '主题联动画布设置无效。',
      );
    if (bg.pattern !== undefined) member(bg.pattern, BACKGROUND_PATTERNS);
    if (bg.patternOpacity !== undefined) {
      integer(bg.patternOpacity, PATTERN_OPACITY_MAX);
      requireValue(
        (bg.patternOpacity as number) >= PATTERN_OPACITY_MIN,
        '底纹强度超出范围。',
      );
    }
    requireValue(
      typeof bg.color === 'string' &&
        /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(bg.color),
      '纯色背景无效。',
    );
    integer(bg.wallpaperOverlay, 80);
    integer(bg.wallpaperBlur, 20);
    requireValue(
      bg.wallpaperId === null || wallpaperIds.has(text(bg.wallpaperId)),
      '壁纸引用缺失。',
    );
    requireValue(
      bg.mode !== 'wallpaper' || bg.wallpaperId !== null,
      '壁纸模式没有有效图片。',
    );
  }
  if (p.identity !== undefined) {
    const identity = record(p.identity);
    for (const key of ['tabTitle', 'wordmark'] as const)
      requireValue(
        typeof identity[key] === 'string' &&
          validateIdentityText(identity[key], IDENTITY_TEXT_LIMITS[key]).valid,
        '名称与图标文字设置无效。',
      );
    if (identity.wordmarkColor !== undefined) {
      requireValue(
        isValidWordmarkColor(identity.wordmarkColor),
        '导航岛字标颜色设置无效。',
      );
    }
    if (identity.wordmarkFont !== undefined) {
      requireValue(
        isValidWordmarkFont(identity.wordmarkFont),
        '导航岛字标字体设置无效。',
      );
    }
    if (identity.favicon !== null) {
      requireValue(
        isFaviconReference(identity.favicon),
        '标签页图标引用无效。',
      );
      for (const size of FAVICON_SIZES)
        requireValue(
          logoIds.has(identity.favicon[size]),
          `标签页图标 ${size}×${size} 资源缺失。`,
        );
    }
  }
  requireValue(
    (!Object.hasOwn(p, 'bookmarkWorkspace') ||
      p.bookmarkWorkspace === 'native' ||
      p.bookmarkWorkspace === 'oripel') &&
      (!Object.hasOwn(p, 'bookmarkWorkspaceDismissed') ||
        typeof p.bookmarkWorkspaceDismissed === 'boolean'),
    '书签空间设置无效。',
  );
  const nav = record(p.navigation);
  requireValue(
    !Object.hasOwn(nav, 'openFolderIds') &&
      !Object.hasOwn(p, 'bookmarkProfileScope') &&
      !Object.hasOwn(p, 'bookmarkWorkspaceFolderId') &&
      !Object.hasOwn(p, 'bookmarkFolderIcons'),
    '可移植备份不能包含原生书签配置标识。',
  );
  requireValue(
    nav.favoritesPercent === null ||
      (typeof nav.favoritesPercent === 'number' &&
        Number.isFinite(nav.favoritesPercent) &&
        nav.favoritesPercent > 0 &&
        nav.favoritesPercent < 100),
    '网站／书签比例无效。',
  );
  const catalog = record(nav.catalog);
  const categories = array(catalog.categories).map(record);
  const sites = array(catalog.sites).map(record);
  const catIds = new Set(unique(categories.map((c) => text(c.id))));
  for (const c of categories) {
    requireValue(
      c.id !== 'all' && text(c.name, 10_000).trim() && c.name !== '全部',
      '分类无效或包含「全部」。',
    );
    rank(c.order);
  }
  unique(sites.map((s) => text(s.id)));
  const siteIds = new Map(sites.map((s) => [String(s.id), s]));
  for (const s of sites) {
    text(s.name, 10_000);
    text(s.mark, 10_000);
    text(s.url, 100_000);
    rank(s.order);
    let url: URL;
    try {
      url = new URL(String(s.url));
    } catch {
      throw new Error('网站 URL 无效。');
    }
    requireValue(
      ['http:', 'https:'].includes(url.protocol) &&
        url.hostname &&
        !/\s/u.test(String(s.url)),
      '网站必须使用 HTTP／HTTPS URL。',
    );
    requireValue(catIds.has(text(s.category)), '网站所属分类不存在。');
    member(s.tone, ['neutral', 'violet', 'red', 'blue']);
    if (s.icon !== undefined) text(s.icon, 10_000);
    if (s.logo !== undefined && s.logo !== null) {
      const logo = s.logo;
      requireValue(isWebsiteLogo(logo), '网站 Logo 无效。');
      if (logo.type === 'upload')
        requireValue(
          logoIds.has(websiteLogoImageId(logo)),
          '网站引用的上传 Logo 缺失。',
        );
    }
  }
  const categoryOrder = unique(array(nav.categoryOrder).map((v) => text(v)));
  requireValue(!categoryOrder.includes('all'), '分类排序包含「全部」。');
  let legacyOrder = categoryOrder.some((id) => !catIds.has(id));
  for (const [cat, ranks] of Object.entries(record(nav.siteOrder))) {
    const keys = unique(array(ranks).map((v) => text(v)));
    if (!catIds.has(cat)) legacyOrder = true;
    for (const key of keys) {
      const site = siteIds.get(key);
      requireValue(
        !site || site.category === cat,
        '网站排序引用了其他分类的网站。',
      );
      if (!site) legacyOrder = true;
    }
  }
  return {
    categories: categories.length,
    websites: sites.length,
    warnings: legacyOrder ? ['保留了历史 URL 排序或暂未匹配的排序配置。'] : [],
  };
}
export function validateSettings(value: unknown) {
  const items = array(value).map(record);
  unique(items.map((s) => text(s.key)));
  for (const item of items)
    requireValue(
      typeof item.value === 'string',
      '兼容 settings 的值必须为文字。',
    );
  return items;
}
export function validateManifest(value: unknown): BackupManifest {
  const m = record(value);
  requireValue(
    m.format === 'oripel-backup' &&
      m.formatVersion === 1 &&
      m.preferencesSchemaVersion === 2,
    '不支持的备份格式或版本。',
  );
  requireValue(
    typeof m.createdAt === 'string' &&
      /^\d{4}-\d\d-\d\dT/.test(m.createdAt) &&
      Number.isFinite(Date.parse(m.createdAt)),
    '导出时间无效。',
  );
  text(m.appVersion);
  function file(value: unknown, path?: string) {
    const f = record(value);
    const hash = text(f.sha256);
    requireValue(/^[a-f0-9]{64}$/.test(hash), 'SHA-256 无效。');
    requireValue(
      f.path === (path ?? `assets/${hash}.bin`),
      '资源路径或哈希不匹配。',
    );
    requireValue(
      integer(f.size, BACKUP_LIMITS.expandedBytes) > 0,
      '资源不能为空。',
    );
    member(
      f.mime,
      path ? ['application/json'] : ['image/jpeg', 'image/png', 'image/webp'],
    );
  }
  const docs = record(m.documents);
  file(docs.preferences, 'preferences.json');
  file(docs.settings, 'settings.json');
  const wallpapers = array(m.wallpapers).map(record);
  requireValue(wallpapers.length <= 20, '壁纸数量超过 20 张。');
  unique(wallpapers.map((w) => text(w.id)));
  let total = 0;
  for (const w of wallpapers) {
    text(w.name, 180);
    integer(w.createdAt);
    integer(w.width, 24_000_000);
    integer(w.height, 24_000_000);
    requireValue(
      Number(w.width) > 0 &&
        Number(w.height) > 0 &&
        Number(w.width) * Number(w.height) <= 24_000_000,
      '壁纸尺寸无效。',
    );
    total += integer(w.size, 10 * 1024 * 1024);
    file(w.original);
    file(w.thumbnail);
    requireValue(
      record(w.original).size === w.size &&
        Number(record(w.thumbnail).size) <= 2 * 1024 * 1024,
      '壁纸大小或缩略图无效。',
    );
    requireValue(
      !Object.hasOwn(w, 'blob') && !Object.hasOwn(w, 'thumbnailBlob'),
      '壁纸元数据不能包含二进制内容。',
    );
  }
  requireValue(total <= 100 * 1024 * 1024, '壁纸总量超过 100MiB。');
  const logos = array(m.logos).map(record);
  unique(logos.map((l) => text(l.id, 100)));
  for (const l of logos) {
    requireValue(
      /^[a-z0-9_-]{1,100}$/i.test(String(l.id)),
      '上传 Logo ID 无效。',
    );
    file(l.image);
    requireValue(
      record(l.image).mime === 'image/png' &&
        Number(record(l.image).size) <= 2 * 1024 * 1024,
      '上传 Logo 必须为处理后的 PNG。',
    );
  }
  return m as unknown as BackupManifest;
}
