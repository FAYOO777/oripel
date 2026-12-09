import {
  BACKGROUND_PATTERNS,
  DEFAULT_PATTERN,
  SOLID_BACKGROUNDS,
  backgroundSettings,
  legacyBackground,
  normalizeHex,
  type BackgroundPatternId,
  type BackgroundSettings,
} from './background';
import {
  MAX_CUSTOM_LENGTH,
  MAX_NICKNAME_LENGTH,
  countGraphemes,
  parseGreetingSettings,
  validateCustomText,
  validateNickname,
  type GreetingMode,
  type GreetingSettings,
} from './greeting';
import {
  DEFAULT_TAB_TITLE,
  DEFAULT_WORDMARK,
  DEFAULT_WORDMARK_FONT,
  IDENTITY_TEXT_LIMITS,
  WORDMARK_COLOR_AUTO,
  WORDMARK_FONTS,
  WORDMARK_FONT_PRESETS,
  parseIdentitySettings,
  resolveWordmarkFont,
  validateIdentityText,
  validateWordmark,
  type WordmarkFontId,
} from './identity';
import { AiNoChangeError } from './ai-no-change';
import { resolveLanguage, type AppLanguage } from './i18n';
import {
  parseLayoutPreferences,
  parseSearchEnginePreferences,
  type AiIslandSize,
  type BackgroundId,
  type LanguagePreference,
  type NavigationSide,
  type Preferences,
  type WidthPreset,
} from './preferences';
import {
  MAX_CUSTOM_SEARCH_ENGINES,
  SEARCH_ENGINES,
  findSearchEngine,
  isSearchEngineName,
  isSearchUrlTemplate,
  type CustomSearchEngine,
  type SearchEngineId,
} from './search';
import { THEME_PALETTES, type ThemeMode, type ThemePalette } from './theme';

export type SolidPresetId = (typeof SOLID_BACKGROUNDS)[number]['id'] | 'follow';

export interface AiCustomSearchEngineInput {
  name: string;
  urlTemplate: string;
  setAsDefault?: boolean;
}

export interface AiSettingsPatch {
  themeMode?: ThemeMode;
  themePalette?: ThemePalette;
  background?: SolidPresetId;
  backgroundCustomColor?: string;
  backgroundPattern?: BackgroundPatternId;
  searchWidth?: WidthPreset;
  navigationWidth?: WidthPreset;
  navigationSide?: NavigationSide;
  aiSize?: AiIslandSize;
  language?: LanguagePreference;
  tabTitle?: string;
  wordmark?: string;
  wordmarkFont?: WordmarkFontId;
  wordmarkColor?: string | null;
  engine?: string;
  addCustomSearchEngines?: AiCustomSearchEngineInput[];
  deleteCustomSearchEngines?: string[];
  enableSearchEngines?: string[];
  disableSearchEngines?: string[];
  searchOpenMode?: 'current' | 'new-tab';
  onlineSuggestions?: boolean;
  greetingEnabled?: boolean;
  greetingMode?: GreetingMode;
  greetingCustomText?: string;
  greetingNickname?: string;
  greetingTimeOfDayEnabled?: boolean;
}

export interface AiSettingsPlanItem {
  id?: string;
  key: keyof AiSettingsPatch;
  label: string;
  from: string;
  to: string;
  fromSwatch?: string;
  toSwatch?: string;
  detail?: string;
  destructive?: boolean;
}

export interface AiSettingsPlan {
  patch: AiSettingsPatch;
  baseSettings: string;
  changes: string[];
  items: AiSettingsPlanItem[];
}

export const AI_SETTINGS_CONTEXT_BYTES = 4096;

const SETTINGS_KEYS = [
  'themeMode',
  'themePalette',
  'background',
  'backgroundCustomColor',
  'backgroundPattern',
  'searchWidth',
  'navigationWidth',
  'navigationSide',
  'aiSize',
  'language',
  'tabTitle',
  'wordmark',
  'wordmarkFont',
  'wordmarkColor',
  'engine',
  'addCustomSearchEngines',
  'deleteCustomSearchEngines',
  'enableSearchEngines',
  'disableSearchEngines',
  'searchOpenMode',
  'onlineSuggestions',
  'greetingEnabled',
  'greetingMode',
  'greetingCustomText',
  'greetingNickname',
  'greetingTimeOfDayEnabled',
] as const;

const THEME_MODES = ['dark', 'light', 'system'] as const;
const WIDTH_PRESETS = ['compact', 'standard', 'spacious'] as const;
const NAVIGATION_SIDES = ['left', 'right'] as const;
const AI_SIZE_PRESETS = ['medium', 'large', 'max'] as const;
const LANGUAGES = ['system', 'zh-CN', 'en'] as const;
const BACKGROUND_IDS = [
  'follow',
  ...SOLID_BACKGROUNDS.map((item) => item.id),
] as readonly SolidPresetId[];
const SEARCH_OPEN_MODES = ['current', 'new-tab'] as const;
const GREETING_MODES = ['daily', 'custom'] as const;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

export const AI_SETTINGS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    themeMode: { type: 'string', enum: [...THEME_MODES] },
    themePalette: { type: 'string', enum: [...THEME_PALETTES] },
    background: {
      type: 'string',
      enum: [...BACKGROUND_IDS],
      description:
        '预设纯色或跟随主题；若需自定义 Hex 色值请改用 backgroundCustomColor。',
    },
    backgroundCustomColor: {
      type: 'string',
      description:
        '自定义纯色背景的十六进制色值（#RRGGBB 或 #RGB）。设置后会切换为纯色模式，勿与 background 同时传入。',
    },
    backgroundPattern: { type: 'string', enum: [...BACKGROUND_PATTERNS] },
    searchWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    navigationWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    navigationSide: {
      type: 'string',
      enum: [...NAVIGATION_SIDES],
      description: '导航岛停靠在屏幕左侧或右侧。',
    },
    aiSize: { type: 'string', enum: [...AI_SIZE_PRESETS] },
    language: {
      type: 'string',
      enum: [...LANGUAGES],
      description: '界面语言：system 跟随系统、zh-CN 简体中文、en 英文。',
    },
    tabTitle: {
      type: 'string',
      description: '浏览器标签页标题，传入空字符串表示恢复默认。',
    },
    wordmark: {
      type: 'string',
      description:
        '导航岛字标文字（仅限英文字母和普通空格，最多 24 字符），传入空字符串恢复默认。',
    },
    wordmarkFont: {
      type: 'string',
      enum: [...WORDMARK_FONTS],
      description: '导航岛字标字体。',
    },
    wordmarkColor: {
      type: ['string', 'null'],
      description:
        '导航岛字标颜色（#RRGGBB 或 #RGB），传入 null 恢复跟随主题色。',
    },
    engine: {
      type: 'string',
      description:
        '默认搜索引擎：支持内置引擎 ID、已有自定义引擎的 ID 或名称，或本次 addCustomSearchEngines 新增的引擎名称。其他设置变更应省略 engine。',
    },
    addCustomSearchEngines: {
      type: 'array',
      description:
        '新增自定义搜索引擎列表（网址模板必须为 http/https 且包含 %s）。',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'urlTemplate'],
        properties: {
          name: { type: 'string' },
          urlTemplate: { type: 'string' },
          setAsDefault: { type: 'boolean' },
        },
      },
    },
    deleteCustomSearchEngines: {
      type: 'array',
      description: '要删除的自定义搜索引擎名称或 ID 列表。',
      items: { type: 'string' },
    },
    enableSearchEngines: {
      type: 'array',
      description: '要启用的搜索引擎（内置或自定义，填 ID 或名称）。',
      items: { type: 'string' },
    },
    disableSearchEngines: {
      type: 'array',
      description:
        '要停用的搜索引擎（内置或自定义，填 ID 或名称；至少保留 1 个启用）。',
      items: { type: 'string' },
    },
    searchOpenMode: { type: 'string', enum: [...SEARCH_OPEN_MODES] },
    onlineSuggestions: { type: 'boolean' },
    greetingEnabled: { type: 'boolean' },
    greetingMode: { type: 'string', enum: [...GREETING_MODES] },
    greetingCustomText: { type: 'string' },
    greetingNickname: { type: 'string' },
    greetingTimeOfDayEnabled: { type: 'boolean' },
  },
} as const;

const THEME_LABELS: Record<ThemeMode, string> = {
  dark: '深色',
  light: '浅色',
  system: '跟随系统',
};

const THEME_LABELS_EN: Record<ThemeMode, string> = {
  dark: 'Dark',
  light: 'Light',
  system: 'System',
};

const THEME_SWATCHES: Record<ThemeMode, string> = {
  dark: '#151819',
  light: '#ffffff',
  system: '#64748b',
};

export const THEME_PALETTE_LABELS: Record<ThemePalette, string> = {
  default: '默认',
  flexoki: '纸墨',
  'rose-pine': '松玫',
  everforest: '苍林',
  nord: '极北',
  catppuccin: '拿铁',
  kanagawa: '神奈川',
  'tokyo-night': '东京夜',
  gruvbox: '复古陶',
  solarized: '日光',
  ayu: '晨雾',
  one: '深空',
};

const THEME_PALETTE_LABELS_EN: Record<ThemePalette, string> = {
  default: 'Default',
  flexoki: 'Ink & Paper',
  'rose-pine': 'Rosé Pine',
  everforest: 'Everforest',
  nord: 'Nord',
  catppuccin: 'Catppuccin Latte',
  kanagawa: 'Kanagawa',
  'tokyo-night': 'Tokyo Night',
  gruvbox: 'Gruvbox',
  solarized: 'Solarized',
  ayu: 'Ayu',
  one: 'One Dark',
};

const WIDTH_LABELS: Record<WidthPreset, string> = {
  compact: '紧凑',
  standard: '标准',
  spacious: '宽敞',
};

const WIDTH_LABELS_EN: Record<WidthPreset, string> = {
  compact: 'Compact',
  standard: 'Standard',
  spacious: 'Spacious',
};

const NAVIGATION_SIDE_LABELS: Record<NavigationSide, string> = {
  left: '左侧',
  right: '右侧',
};

const NAVIGATION_SIDE_LABELS_EN: Record<NavigationSide, string> = {
  left: 'Left',
  right: 'Right',
};

const LANGUAGE_LABELS: Record<LanguagePreference, string> = {
  system: '跟随系统',
  'zh-CN': '简体中文',
  en: 'English',
};

const LANGUAGE_LABELS_EN: Record<LanguagePreference, string> = {
  system: 'System',
  'zh-CN': '简体中文',
  en: 'English',
};

const AI_SIZE_LABELS: Record<AiIslandSize, string> = {
  medium: '中',
  large: '大',
  max: '最大',
};

const AI_SIZE_LABELS_EN: Record<AiIslandSize, string> = {
  medium: 'Medium',
  large: 'Large',
  max: 'Max',
};

const OPEN_MODE_LABELS: Record<'current' | 'new-tab', string> = {
  current: '当前标签页',
  'new-tab': '新标签页',
};

const OPEN_MODE_LABELS_EN: Record<'current' | 'new-tab', string> = {
  current: 'Current tab',
  'new-tab': 'New tab',
};

const GREETING_MODE_LABELS: Record<GreetingMode, string> = {
  daily: '每日问候',
  custom: '自定义文案',
};

const GREETING_MODE_LABELS_EN: Record<GreetingMode, string> = {
  daily: 'Daily wording',
  custom: 'Fixed custom',
};

function wordmarkFontLabel(fontId: WordmarkFontId): string {
  return (
    WORDMARK_FONT_PRESETS.find((item) => item.id === fontId)?.name ?? fontId
  );
}

function asEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error(`${label}的值不受支持。`);
  }
  return value as T;
}

function asBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`${label}必须是布尔值。`);
  }
  return value;
}

function asText(value: unknown, label: string): string {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value)) {
    throw new Error(`${label}格式无效。`);
  }
  return value;
}

function asStringList(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label}必须是列表。`);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const text = asText(item, label).trim();
    if (!text) {
      throw new Error(`${label}中不能包含空项。`);
    }
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(text);
    }
  }
  return result;
}

function asCustomEngines(value: unknown): AiCustomSearchEngineInput[] {
  if (!Array.isArray(value)) {
    throw new Error('新增自定义搜索引擎必须是列表。');
  }
  const seenNames = new Set<string>();
  const result: AiCustomSearchEngineInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('自定义搜索引擎条目格式无效。');
    }
    const record = item as Record<string, unknown>;
    const name = asText(record.name, '自定义搜索引擎名称').trim();
    if (!isSearchEngineName(name)) {
      throw new Error(
        `自定义搜索引擎名称「${name || '空'}」无效，最多 40 个字符且不能为空。`,
      );
    }
    const lower = name.toLowerCase();
    if (seenNames.has(lower)) {
      throw new Error(`新增自定义搜索引擎名称「${name}」重复。`);
    }
    seenNames.add(lower);
    const urlTemplate = asText(record.urlTemplate, '搜索网址模板').trim();
    if (!isSearchUrlTemplate(urlTemplate)) {
      throw new Error(
        `自定义搜索引擎「${name}」的网址模板无效，需为 http/https 网址且包含 %s 占位符。`,
      );
    }
    const entry: AiCustomSearchEngineInput = { name, urlTemplate };
    if (
      Object.hasOwn(record, 'setAsDefault') &&
      record.setAsDefault !== undefined
    ) {
      entry.setAsDefault = asBoolean(record.setAsDefault, '设为默认搜索引擎');
    }
    result.push(entry);
  }
  return result;
}

export function assertAiSettingsKeys(value: unknown): AiSettingsPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('设置参数必须是对象。');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.some((k) => !(SETTINGS_KEYS as readonly string[]).includes(k))) {
    throw new Error('包含不支持或受限制的设置项。');
  }
  return record as AiSettingsPatch;
}

export function parseAiSettingsPatch(value: unknown): AiSettingsPatch {
  const record = assertAiSettingsKeys(value) as Record<string, unknown>;
  const patch: AiSettingsPatch = {};
  if (Object.hasOwn(record, 'themeMode') && record.themeMode !== undefined) {
    patch.themeMode = asEnum(record.themeMode, THEME_MODES, '主题模式');
  }
  if (
    Object.hasOwn(record, 'themePalette') &&
    record.themePalette !== undefined
  ) {
    patch.themePalette = asEnum(
      record.themePalette,
      THEME_PALETTES,
      '主题配色',
    );
  }
  if (Object.hasOwn(record, 'background') && record.background !== undefined) {
    patch.background = asEnum(record.background, BACKGROUND_IDS, '背景预设');
  }
  if (
    Object.hasOwn(record, 'backgroundCustomColor') &&
    record.backgroundCustomColor !== undefined
  ) {
    const raw = asText(record.backgroundCustomColor, '自定义背景色').trim();
    const hex = normalizeHex(raw);
    if (!hex) {
      throw new Error('自定义背景色格式无效，请使用 #RRGGBB 十六进制色值。');
    }
    patch.backgroundCustomColor = hex;
    delete patch.background;
  }
  if (
    Object.hasOwn(record, 'backgroundPattern') &&
    record.backgroundPattern !== undefined
  ) {
    patch.backgroundPattern = asEnum(
      record.backgroundPattern,
      BACKGROUND_PATTERNS,
      '画布底纹',
    );
  }
  if (
    Object.hasOwn(record, 'searchWidth') &&
    record.searchWidth !== undefined
  ) {
    patch.searchWidth = asEnum(record.searchWidth, WIDTH_PRESETS, '搜索岛宽度');
  }
  if (
    Object.hasOwn(record, 'navigationWidth') &&
    record.navigationWidth !== undefined
  ) {
    patch.navigationWidth = asEnum(
      record.navigationWidth,
      WIDTH_PRESETS,
      '网站区宽度',
    );
  }
  if (
    Object.hasOwn(record, 'navigationSide') &&
    record.navigationSide !== undefined
  ) {
    patch.navigationSide = asEnum(
      record.navigationSide,
      NAVIGATION_SIDES,
      '导航岛位置',
    );
  }
  if (Object.hasOwn(record, 'aiSize') && record.aiSize !== undefined) {
    patch.aiSize = asEnum(record.aiSize, AI_SIZE_PRESETS, 'Pel 岛大小');
  }
  if (Object.hasOwn(record, 'language') && record.language !== undefined) {
    patch.language = asEnum(record.language, LANGUAGES, '界面语言');
  }
  if (Object.hasOwn(record, 'tabTitle') && record.tabTitle !== undefined) {
    const title = asText(record.tabTitle, '标签页标题').trim();
    const check = validateIdentityText(title, IDENTITY_TEXT_LIMITS.tabTitle);
    if (!check.valid) {
      throw new Error(check.error);
    }
    patch.tabTitle = title;
  }
  if (Object.hasOwn(record, 'wordmark') && record.wordmark !== undefined) {
    const wordmark = asText(record.wordmark, '导航岛字标').trim();
    const check = validateWordmark(wordmark);
    if (!check.valid) {
      throw new Error(check.error);
    }
    patch.wordmark = wordmark;
  }
  if (
    Object.hasOwn(record, 'wordmarkFont') &&
    record.wordmarkFont !== undefined
  ) {
    patch.wordmarkFont = asEnum(
      record.wordmarkFont,
      WORDMARK_FONTS,
      '字标字体',
    );
  }
  if (
    Object.hasOwn(record, 'wordmarkColor') &&
    record.wordmarkColor !== undefined
  ) {
    if (record.wordmarkColor === null || record.wordmarkColor === '') {
      patch.wordmarkColor = null;
    } else {
      const raw = asText(record.wordmarkColor, '字标颜色').trim();
      const hex = normalizeHex(raw);
      if (!hex) {
        throw new Error(
          '字标颜色格式无效，请使用 #RRGGBB 十六进制色值或 null 恢复跟随主题。',
        );
      }
      patch.wordmarkColor = hex;
    }
  }
  if (Object.hasOwn(record, 'engine') && record.engine !== undefined) {
    const engine = asText(record.engine, '默认搜索引擎').trim();
    if (!engine) {
      throw new Error('默认搜索引擎不能为空。');
    }
    patch.engine = engine;
  }
  if (
    Object.hasOwn(record, 'addCustomSearchEngines') &&
    record.addCustomSearchEngines !== undefined
  ) {
    const list = asCustomEngines(record.addCustomSearchEngines);
    if (list.length > 0) {
      patch.addCustomSearchEngines = list;
    }
  }
  if (
    Object.hasOwn(record, 'deleteCustomSearchEngines') &&
    record.deleteCustomSearchEngines !== undefined
  ) {
    const list = asStringList(
      record.deleteCustomSearchEngines,
      '删除自定义搜索引擎',
    );
    if (list.length > 0) {
      patch.deleteCustomSearchEngines = list;
    }
  }
  if (
    Object.hasOwn(record, 'enableSearchEngines') &&
    record.enableSearchEngines !== undefined
  ) {
    const list = asStringList(record.enableSearchEngines, '启用搜索引擎');
    if (list.length > 0) {
      patch.enableSearchEngines = list;
    }
  }
  if (
    Object.hasOwn(record, 'disableSearchEngines') &&
    record.disableSearchEngines !== undefined
  ) {
    const list = asStringList(record.disableSearchEngines, '停用搜索引擎');
    if (list.length > 0) {
      patch.disableSearchEngines = list;
    }
  }
  if (
    Object.hasOwn(record, 'searchOpenMode') &&
    record.searchOpenMode !== undefined
  ) {
    patch.searchOpenMode = asEnum(
      record.searchOpenMode,
      SEARCH_OPEN_MODES,
      '搜索结果打开方式',
    );
  }
  if (
    Object.hasOwn(record, 'onlineSuggestions') &&
    record.onlineSuggestions !== undefined
  ) {
    patch.onlineSuggestions = asBoolean(
      record.onlineSuggestions,
      '在线搜索建议',
    );
  }
  if (
    Object.hasOwn(record, 'greetingEnabled') &&
    record.greetingEnabled !== undefined
  ) {
    patch.greetingEnabled = asBoolean(record.greetingEnabled, '问候语开关');
  }
  if (
    Object.hasOwn(record, 'greetingMode') &&
    record.greetingMode !== undefined
  ) {
    patch.greetingMode = asEnum(
      record.greetingMode,
      GREETING_MODES,
      '问候语模式',
    );
  }
  if (
    Object.hasOwn(record, 'greetingCustomText') &&
    record.greetingCustomText !== undefined
  ) {
    const text = asText(record.greetingCustomText, '自定义问候语').trim();
    const check = validateCustomText(text);
    if (!check.valid) {
      throw new Error(check.error ?? `文案最多 ${MAX_CUSTOM_LENGTH} 个字符`);
    }
    patch.greetingCustomText = text;
  }
  if (
    Object.hasOwn(record, 'greetingNickname') &&
    record.greetingNickname !== undefined
  ) {
    const nickname = asText(record.greetingNickname, '问候语昵称').trim();
    if (countGraphemes(nickname) > MAX_NICKNAME_LENGTH) {
      throw new Error(`昵称最多 ${MAX_NICKNAME_LENGTH} 个字符`);
    }
    const check = validateNickname(nickname);
    if (!check.valid) {
      throw new Error(check.error ?? `昵称最多 ${MAX_NICKNAME_LENGTH} 个字符`);
    }
    patch.greetingNickname = nickname;
  }
  if (
    Object.hasOwn(record, 'greetingTimeOfDayEnabled') &&
    record.greetingTimeOfDayEnabled !== undefined
  ) {
    patch.greetingTimeOfDayEnabled = asBoolean(
      record.greetingTimeOfDayEnabled,
      '时段问候开关',
    );
  }
  if (Object.keys(patch).length === 0) {
    throw new Error('请至少提供一项可调整的设置。');
  }
  return patch;
}

const BACKGROUND_PATTERN_LABELS: Record<BackgroundPatternId, string> = {
  none: '无',
  dots: '点阵',
  grid: '网格',
  cross: '十字刻度',
  'dashed-grid': '虚线格',
  diagonal: '斜纹',
  topography: '等高线',
  circles: '叠圆',
  circuit: '电路',
  wiggle: '波浪',
  clouds: '云纹',
};

const BACKGROUND_PATTERN_LABELS_EN: Record<BackgroundPatternId, string> = {
  none: 'None',
  dots: 'Dots',
  grid: 'Grid',
  cross: 'Crosshair',
  'dashed-grid': 'Dashed grid',
  diagonal: 'Diagonal',
  topography: 'Topography',
  circles: 'Overlapping circles',
  circuit: 'Circuit',
  wiggle: 'Waves',
  clouds: 'Clouds',
};

const SOLID_BACKGROUND_LABELS_EN: Record<
  (typeof SOLID_BACKGROUNDS)[number]['id'],
  string
> = {
  ink: 'Ink black',
  slate: 'Deep slate',
  pine: 'Pine',
  sand: 'Warm sand',
  cloud: 'Cloud white',
};

function currentBackgroundState(
  preferences: Preferences,
  language: AppLanguage = 'zh-CN',
): {
  id: string;
  label: string;
  swatch?: string;
} {
  const isEn = language === 'en';
  const bg = backgroundSettings(preferences);
  if (bg.mode === 'wallpaper') {
    return { id: 'wallpaper', label: isEn ? 'Custom wallpaper' : '自定义壁纸' };
  }
  if (bg.followTheme) {
    return { id: 'follow', label: isEn ? 'Follow theme' : '跟随主题' };
  }
  const preset = SOLID_BACKGROUNDS.find((item) => item.color === bg.color);
  return preset
    ? {
        id: preset.id,
        label: isEn ? SOLID_BACKGROUND_LABELS_EN[preset.id] : preset.name,
        swatch: preset.color,
      }
    : { id: bg.color, label: bg.color, swatch: bg.color };
}

function boolLabel(value: boolean, language: AppLanguage = 'zh-CN'): string {
  if (language === 'en') return value ? 'On' : 'Off';
  return value ? '开启' : '关闭';
}

export function buildSettingsContext(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  const bg = currentBackgroundState(preferences);
  const bgSettings = backgroundSettings(preferences);
  const layout = parseLayoutPreferences(preferences.layout);
  const identity = parseIdentitySettings(preferences.identity);
  const customEngines = (preferences.customSearchEngines ?? []).map(
    ({ id, name, urlTemplate }) => ({ id, name, urlTemplate }),
  );
  const base = {
    themeMode: preferences.themeMode,
    themePalette: preferences.themePalette ?? 'default',
    background: bg.id,
    backgroundCustomColor:
      bgSettings.mode === 'solid' && !bgSettings.followTheme
        ? bgSettings.color
        : null,
    backgroundPattern: bgSettings.pattern ?? DEFAULT_PATTERN,
    searchWidth: layout.searchWidth,
    navigationWidth: layout.navigationWidth,
    navigationSide: layout.navigationSide,
    aiSize: layout.aiSize,
    language: preferences.language,
    tabTitle: identity.tabTitle || null,
    wordmark: identity.wordmark || null,
    wordmarkFont: resolveWordmarkFont(identity.wordmarkFont),
    wordmarkColor: identity.wordmarkColor || null,
    engine: preferences.engine,
    enabledEngineIds: preferences.enabledEngineIds,
    customSearchEngines: customEngines,
    searchOpenMode: preferences.searchOpenMode ?? 'current',
    onlineSuggestions: preferences.onlineSuggestions,
    greetingEnabled: greeting.enabled,
    greetingMode: greeting.mode,
    greetingNickname: greeting.nickname || null,
    greetingTimeOfDayEnabled: greeting.timeOfDayEnabled,
  };
  let encoded = JSON.stringify(base);
  const encoder = new TextEncoder();
  if (encoder.encode(encoded).length > AI_SETTINGS_CONTEXT_BYTES) {
    base.customSearchEngines = customEngines.map((item) => ({
      ...item,
      urlTemplate:
        item.urlTemplate.length > 96
          ? `${item.urlTemplate.slice(0, 93)}...`
          : item.urlTemplate,
    }));
    encoded = JSON.stringify(base);
  }
  while (
    encoder.encode(encoded).length > AI_SETTINGS_CONTEXT_BYTES &&
    base.customSearchEngines.length > 0
  ) {
    base.customSearchEngines = base.customSearchEngines.slice(0, -1);
    encoded = JSON.stringify(base);
  }
  return encoded;
}

export function aiSettingsVersion(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  const layout = parseLayoutPreferences(preferences.layout);
  const identity = parseIdentitySettings(preferences.identity);
  return JSON.stringify({
    language: preferences.language,
    themeMode: preferences.themeMode,
    themePalette: preferences.themePalette ?? 'default',
    background: preferences.background,
    backgroundSettings: backgroundSettings(preferences),
    identity,
    layout: {
      searchWidth: layout.searchWidth,
      navigationWidth: layout.navigationWidth,
      navigationSide: layout.navigationSide,
      aiSize: layout.aiSize,
    },
    engine: preferences.engine,
    enabledEngineIds: preferences.enabledEngineIds,
    engineOrder: preferences.engineOrder ?? [],
    customSearchEngines:
      preferences.customSearchEngines?.map(({ id, name, urlTemplate }) => ({
        id,
        name,
        urlTemplate,
      })) ?? [],
    searchOpenMode: preferences.searchOpenMode ?? 'current',
    onlineSuggestions: preferences.onlineSuggestions,
    greetingSettings: greeting,
  });
}

function resolveGreetingUpdates(
  patch: AiSettingsPatch,
  current: GreetingSettings,
) {
  const nextEnabled =
    patch.greetingEnabled !== undefined
      ? patch.greetingEnabled
      : patch.greetingCustomText !== undefined && patch.greetingMode !== 'daily'
        ? true
        : current.enabled;
  const nextMode =
    patch.greetingMode !== undefined
      ? patch.greetingMode
      : patch.greetingCustomText !== undefined
        ? 'custom'
        : current.mode;
  return {
    enabled: nextEnabled,
    mode: nextMode,
    customText:
      patch.greetingCustomText !== undefined
        ? patch.greetingCustomText
        : current.customText,
    nickname:
      patch.greetingNickname !== undefined
        ? patch.greetingNickname
        : current.nickname,
    timeOfDayEnabled:
      patch.greetingTimeOfDayEnabled !== undefined
        ? patch.greetingTimeOfDayEnabled
        : current.timeOfDayEnabled,
  };
}

interface ResolvedEngineRef {
  id: SearchEngineId;
  name: string;
  custom: boolean;
  urlTemplate?: string;
}

function findBuiltinOrCustom(
  query: string,
  customEngines: readonly CustomSearchEngine[],
): ResolvedEngineRef | undefined {
  const lower = query.toLowerCase();
  const builtin =
    SEARCH_ENGINES.find((item) => item.id === query) ??
    SEARCH_ENGINES.find(
      (item) =>
        item.id.toLowerCase() === lower || item.name.toLowerCase() === lower,
    );
  if (builtin) {
    return { id: builtin.id, name: builtin.name, custom: false };
  }
  const custom =
    customEngines.find((item) => item.id === query) ??
    customEngines.find((item) => item.name === query) ??
    customEngines.find((item) => item.name.toLowerCase() === lower);
  if (custom) {
    return {
      id: custom.id,
      name: custom.name,
      custom: true,
      urlTemplate: custom.urlTemplate,
    };
  }
  return undefined;
}

function resolveDeleteCustomTargets(
  targets: readonly string[],
  customEngines: readonly CustomSearchEngine[],
): CustomSearchEngine[] {
  const matched: CustomSearchEngine[] = [];
  const seenIds = new Set<SearchEngineId>();
  for (const target of targets) {
    const lower = target.toLowerCase();
    const custom =
      customEngines.find((item) => item.id === target) ??
      customEngines.find((item) => item.name === target) ??
      customEngines.find((item) => item.name.toLowerCase() === lower);
    if (!custom) {
      const builtin = SEARCH_ENGINES.find(
        (item) =>
          item.id.toLowerCase() === lower || item.name.toLowerCase() === lower,
      );
      if (builtin) {
        throw new Error(
          `「${builtin.name}」是内置搜索引擎，仅支持停用，无法删除。`,
        );
      }
      throw new Error(`未找到要删除的自定义搜索引擎「${target}」。`);
    }
    if (!seenIds.has(custom.id)) {
      seenIds.add(custom.id);
      matched.push(custom);
    }
  }
  return matched;
}

function createCustomEngineId(): `custom:${string}` {
  const random = Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  return `custom:${random}`;
}

interface SearchEnginePlanState {
  deletedEngines: CustomSearchEngine[];
  addedEngines: CustomSearchEngine[];
  addedDefaultId: SearchEngineId | null;
  enabledTargets: ResolvedEngineRef[];
  disabledTargets: ResolvedEngineRef[];
  targetDefault?: ResolvedEngineRef | undefined;
  nextCustomEngines: CustomSearchEngine[];
  nextEnabledIds: SearchEngineId[];
  nextOrder: SearchEngineId[];
  nextDefaultId: SearchEngineId;
}

function resolveSearchEnginePlan(
  patch: AiSettingsPatch,
  preferences: Preferences,
  createId: (index: number) => `custom:${string}`,
): SearchEnginePlanState {
  const currentCustom = preferences.customSearchEngines ?? [];
  const deletedEngines = patch.deleteCustomSearchEngines?.length
    ? resolveDeleteCustomTargets(patch.deleteCustomSearchEngines, currentCustom)
    : [];
  const deletedIds = new Set<SearchEngineId>(deletedEngines.map((e) => e.id));
  const remainingCustom = currentCustom.filter((e) => !deletedIds.has(e.id));

  const addedEngines: CustomSearchEngine[] = [];
  let addedDefaultId: SearchEngineId | null = null;
  if (patch.addCustomSearchEngines?.length) {
    for (const [index, entry] of patch.addCustomSearchEngines.entries()) {
      const lower = entry.name.toLowerCase();
      const conflict = remainingCustom.find(
        (item) => item.name.toLowerCase() === lower,
      );
      if (conflict) {
        throw new Error(`自定义搜索引擎名称「${entry.name}」已存在。`);
      }
      const created: CustomSearchEngine = {
        id: createId(index),
        name: entry.name,
        urlTemplate: entry.urlTemplate,
      };
      addedEngines.push(created);
      if (entry.setAsDefault) {
        addedDefaultId = created.id;
      }
    }
  }

  if (
    remainingCustom.length + addedEngines.length >
    MAX_CUSTOM_SEARCH_ENGINES
  ) {
    throw new Error(`自定义搜索引擎最多支持 ${MAX_CUSTOM_SEARCH_ENGINES} 个。`);
  }

  const nextCustomEngines = [...remainingCustom, ...addedEngines];
  const nextEnabledSet = new Set<SearchEngineId>(
    preferences.enabledEngineIds.filter((id) => !deletedIds.has(id)),
  );
  for (const created of addedEngines) {
    nextEnabledSet.add(created.id);
  }

  const enabledTargets: ResolvedEngineRef[] = [];
  if (patch.enableSearchEngines?.length) {
    const seen = new Set<SearchEngineId>();
    for (const query of patch.enableSearchEngines) {
      const ref = findBuiltinOrCustom(query, nextCustomEngines);
      if (!ref) {
        throw new Error(`未找到搜索引擎「${query}」。`);
      }
      if (!seen.has(ref.id)) {
        seen.add(ref.id);
        enabledTargets.push(ref);
        nextEnabledSet.add(ref.id);
      }
    }
  }

  const disabledTargets: ResolvedEngineRef[] = [];
  if (patch.disableSearchEngines?.length) {
    const seen = new Set<SearchEngineId>();
    for (const query of patch.disableSearchEngines) {
      const ref = findBuiltinOrCustom(query, nextCustomEngines);
      if (!ref) {
        throw new Error(`未找到搜索引擎「${query}」。`);
      }
      if (!seen.has(ref.id)) {
        seen.add(ref.id);
        disabledTargets.push(ref);
        nextEnabledSet.delete(ref.id);
      }
    }
  }

  let targetDefault: ResolvedEngineRef | undefined;
  if (patch.engine !== undefined) {
    targetDefault = findBuiltinOrCustom(patch.engine, nextCustomEngines);
    if (!targetDefault) {
      throw new Error(`未找到搜索引擎「${patch.engine}」。`);
    }
    nextEnabledSet.add(targetDefault.id);
  } else if (addedDefaultId) {
    const added = addedEngines.find((e) => e.id === addedDefaultId)!;
    targetDefault = {
      id: added.id,
      name: added.name,
      custom: true,
      urlTemplate: added.urlTemplate,
    };
    nextEnabledSet.add(added.id);
  }

  if (nextEnabledSet.size === 0) {
    throw new Error('至少需要保留 1 个启用的搜索引擎。');
  }

  const parsed = parseSearchEnginePreferences({
    customSearchEngines: nextCustomEngines,
    enabledEngineIds: [...nextEnabledSet],
    engineOrder: preferences.engineOrder,
    engine: targetDefault?.id ?? preferences.engine,
  });

  return {
    deletedEngines,
    addedEngines,
    addedDefaultId,
    enabledTargets,
    disabledTargets,
    targetDefault,
    nextCustomEngines: parsed.customSearchEngines,
    nextEnabledIds: parsed.enabledEngineIds,
    nextOrder: parsed.engineOrder,
    nextDefaultId: parsed.engine,
  };
}

export function previewAiSettingsPlan(
  rawPatch: AiSettingsPatch,
  preferences: Preferences,
  language?: AppLanguage,
): { title: string; lines: string[]; plan: AiSettingsPlan } {
  const patch = parseAiSettingsPatch(rawPatch);
  const lang =
    language ??
    resolveLanguage(
      preferences.language,
      typeof navigator !== 'undefined' ? navigator.language : 'zh-CN',
    );
  const isEn = lang === 'en';
  const t = (zh: string, en: string) => (isEn ? en : zh);
  const themeLabels = isEn ? THEME_LABELS_EN : THEME_LABELS;
  const paletteLabels = isEn ? THEME_PALETTE_LABELS_EN : THEME_PALETTE_LABELS;
  const patternLabels = isEn
    ? BACKGROUND_PATTERN_LABELS_EN
    : BACKGROUND_PATTERN_LABELS;
  const widthLabels = isEn ? WIDTH_LABELS_EN : WIDTH_LABELS;
  const navSideLabels = isEn
    ? NAVIGATION_SIDE_LABELS_EN
    : NAVIGATION_SIDE_LABELS;
  const languageLabels = isEn ? LANGUAGE_LABELS_EN : LANGUAGE_LABELS;
  const aiSizeLabels = isEn ? AI_SIZE_LABELS_EN : AI_SIZE_LABELS;
  const openModeLabels = isEn ? OPEN_MODE_LABELS_EN : OPEN_MODE_LABELS;
  const greetingModeLabels = isEn
    ? GREETING_MODE_LABELS_EN
    : GREETING_MODE_LABELS;

  const changes: string[] = [];
  const items: AiSettingsPlanItem[] = [];
  const push = (item: AiSettingsPlanItem, line?: string) => {
    items.push(item);
    changes.push(
      line ?? `${item.label}${isEn ? ': ' : '：'}${item.from} → ${item.to}`,
    );
  };

  if (
    patch.themeMode !== undefined &&
    patch.themeMode !== preferences.themeMode
  ) {
    push({
      key: 'themeMode',
      label: t('主题', 'Theme'),
      from: themeLabels[preferences.themeMode],
      to: themeLabels[patch.themeMode],
      fromSwatch: THEME_SWATCHES[preferences.themeMode],
      toSwatch: THEME_SWATCHES[patch.themeMode],
    });
  }
  const currentPalette = preferences.themePalette ?? 'default';
  if (
    patch.themePalette !== undefined &&
    patch.themePalette !== currentPalette
  ) {
    push({
      key: 'themePalette',
      label: t('主题配色', 'Theme colors'),
      from: paletteLabels[currentPalette],
      to: paletteLabels[patch.themePalette],
    });
  }
  if (patch.backgroundCustomColor !== undefined) {
    const currentBg = currentBackgroundState(preferences, lang);
    if (
      currentBg.id === 'follow' ||
      currentBg.id === 'wallpaper' ||
      currentBg.swatch?.toLowerCase() !== patch.backgroundCustomColor
    ) {
      push({
        key: 'backgroundCustomColor',
        label: t('自定义背景色', 'Custom background color'),
        from: currentBg.label,
        to: patch.backgroundCustomColor,
        ...(currentBg.swatch ? { fromSwatch: currentBg.swatch } : {}),
        toSwatch: patch.backgroundCustomColor,
      });
    }
  } else if (patch.background !== undefined) {
    const currentBg = currentBackgroundState(preferences, lang);
    if (patch.background === 'follow') {
      if (currentBg.id !== 'follow') {
        push({
          key: 'background',
          label: t('背景', 'Background'),
          from: currentBg.label,
          to: t('跟随主题', 'Follow theme'),
          ...(currentBg.swatch ? { fromSwatch: currentBg.swatch } : {}),
        });
      }
    } else {
      const preset = SOLID_BACKGROUNDS.find(
        (item) => item.id === patch.background,
      )!;
      if (currentBg.id !== preset.id) {
        push({
          key: 'background',
          label: t('背景', 'Background'),
          from: currentBg.label,
          to: isEn ? SOLID_BACKGROUND_LABELS_EN[preset.id] : preset.name,
          ...(currentBg.swatch ? { fromSwatch: currentBg.swatch } : {}),
          toSwatch: preset.color,
        });
      }
    }
  }
  if (patch.backgroundPattern !== undefined) {
    const currentPattern =
      backgroundSettings(preferences).pattern ?? DEFAULT_PATTERN;
    if (patch.backgroundPattern !== currentPattern) {
      push({
        key: 'backgroundPattern',
        label: t('画布底纹', 'Canvas pattern'),
        from: patternLabels[currentPattern],
        to: patternLabels[patch.backgroundPattern],
      });
    }
  }
  const currentLayout = parseLayoutPreferences(preferences.layout);
  if (
    patch.searchWidth !== undefined &&
    patch.searchWidth !== currentLayout.searchWidth
  ) {
    push({
      key: 'searchWidth',
      label: t('搜索岛宽度', 'Search island width'),
      from: widthLabels[currentLayout.searchWidth],
      to: widthLabels[patch.searchWidth],
    });
  }
  if (
    patch.navigationWidth !== undefined &&
    patch.navigationWidth !== currentLayout.navigationWidth
  ) {
    push({
      key: 'navigationWidth',
      label: t('网站区宽度', 'Navigation island width'),
      from: widthLabels[currentLayout.navigationWidth],
      to: widthLabels[patch.navigationWidth],
    });
  }
  if (
    patch.navigationSide !== undefined &&
    patch.navigationSide !== currentLayout.navigationSide
  ) {
    push({
      key: 'navigationSide',
      label: t('导航岛位置', 'Navigation island position'),
      from: navSideLabels[currentLayout.navigationSide],
      to: navSideLabels[patch.navigationSide],
    });
  }
  if (patch.aiSize !== undefined && patch.aiSize !== currentLayout.aiSize) {
    push({
      key: 'aiSize',
      label: t('Pel 岛大小', 'Pel island size'),
      from: aiSizeLabels[currentLayout.aiSize],
      to: aiSizeLabels[patch.aiSize],
    });
  }
  if (patch.language !== undefined && patch.language !== preferences.language) {
    push({
      key: 'language',
      label: t('界面语言', 'Language'),
      from: languageLabels[preferences.language],
      to: languageLabels[patch.language],
    });
  }

  const currentIdentity = parseIdentitySettings(preferences.identity);
  if (
    patch.tabTitle !== undefined &&
    patch.tabTitle !== currentIdentity.tabTitle
  ) {
    push({
      key: 'tabTitle',
      label: t('标签页标题', 'Tab name'),
      from:
        currentIdentity.tabTitle ||
        t(`默认 (${DEFAULT_TAB_TITLE})`, `Default (${DEFAULT_TAB_TITLE})`),
      to:
        patch.tabTitle ||
        t(
          `恢复默认 (${DEFAULT_TAB_TITLE})`,
          `Restore default (${DEFAULT_TAB_TITLE})`,
        ),
    });
  }
  if (
    patch.wordmark !== undefined &&
    patch.wordmark !== currentIdentity.wordmark
  ) {
    push({
      key: 'wordmark',
      label: t('导航岛字标', 'Navigation island wordmark'),
      from:
        currentIdentity.wordmark ||
        t(`默认 (${DEFAULT_WORDMARK})`, `Default (${DEFAULT_WORDMARK})`),
      to:
        patch.wordmark ||
        t(
          `恢复默认 (${DEFAULT_WORDMARK})`,
          `Restore default (${DEFAULT_WORDMARK})`,
        ),
    });
  }
  const currentFont = resolveWordmarkFont(currentIdentity.wordmarkFont);
  if (patch.wordmarkFont !== undefined && patch.wordmarkFont !== currentFont) {
    push({
      key: 'wordmarkFont',
      label: t('字标字体', 'Wordmark font'),
      from: wordmarkFontLabel(currentFont),
      to: wordmarkFontLabel(patch.wordmarkFont),
    });
  }
  if (patch.wordmarkColor !== undefined) {
    const currentColorLabel =
      currentIdentity.wordmarkColor === ''
        ? t('跟随主题色', 'Follow theme color')
        : currentIdentity.wordmarkColor === WORDMARK_COLOR_AUTO
          ? t('跟随文字色', 'Follow text color')
          : currentIdentity.wordmarkColor;
    const currentColorSwatch = normalizeHex(currentIdentity.wordmarkColor);
    if (patch.wordmarkColor === null) {
      if (currentIdentity.wordmarkColor !== '') {
        push({
          key: 'wordmarkColor',
          label: t('字标颜色', 'Wordmark color'),
          from: currentColorLabel,
          to: t('跟随主题色', 'Follow theme color'),
          ...(currentColorSwatch ? { fromSwatch: currentColorSwatch } : {}),
        });
      }
    } else if (currentIdentity.wordmarkColor !== patch.wordmarkColor) {
      push({
        key: 'wordmarkColor',
        label: t('字标颜色', 'Wordmark color'),
        from: currentColorLabel,
        to: patch.wordmarkColor,
        ...(currentColorSwatch ? { fromSwatch: currentColorSwatch } : {}),
        toSwatch: patch.wordmarkColor,
      });
    }
  }

  const hasEnginePatch =
    patch.engine !== undefined ||
    Boolean(patch.addCustomSearchEngines?.length) ||
    Boolean(patch.deleteCustomSearchEngines?.length) ||
    Boolean(patch.enableSearchEngines?.length) ||
    Boolean(patch.disableSearchEngines?.length);

  if (hasEnginePatch) {
    const enginePlan = resolveSearchEnginePlan(
      patch,
      preferences,
      (index) => `custom:__preview_${index}`,
    );
    const fallbackName =
      enginePlan.nextDefaultId !== preferences.engine &&
      !enginePlan.targetDefault
        ? (findSearchEngine(
            enginePlan.nextDefaultId,
            enginePlan.nextCustomEngines,
          )?.name ?? enginePlan.nextDefaultId)
        : null;

    for (const engine of enginePlan.deletedEngines) {
      const fallbackNote =
        engine.id === preferences.engine && fallbackName
          ? t(
              `（默认将切回 ${fallbackName}）`,
              ` (default will switch to ${fallbackName})`,
            )
          : '';
      push(
        {
          id: `deleteCustomSearchEngines:${engine.id}`,
          key: 'deleteCustomSearchEngines',
          label: t('删除自定义引擎', 'Delete custom engine'),
          from: engine.name,
          to: `${t('删除', 'Delete')}${fallbackNote}`,
          detail: engine.urlTemplate,
          destructive: true,
        },
        t(
          `删除自定义引擎：${engine.name}（${engine.urlTemplate}）${fallbackNote}`,
          `Delete custom engine: ${engine.name} (${engine.urlTemplate})${fallbackNote}`,
        ),
      );
    }

    for (const entry of patch.addCustomSearchEngines ?? []) {
      push(
        {
          id: `addCustomSearchEngines:${entry.name.toLowerCase()}`,
          key: 'addCustomSearchEngines',
          label: t('新增自定义引擎', 'Add custom engine'),
          from: t('未创建', 'Not created'),
          to: entry.setAsDefault
            ? t(`${entry.name}（设为默认）`, `${entry.name} (set as default)`)
            : entry.name,
          detail: entry.urlTemplate,
        },
        t(
          `新增自定义引擎：${entry.name}（${entry.urlTemplate}）${entry.setAsDefault ? '并设为默认' : ''}`,
          `Add custom engine: ${entry.name} (${entry.urlTemplate})${entry.setAsDefault ? ' as default' : ''}`,
        ),
      );
    }

    for (const ref of enginePlan.enabledTargets) {
      if (!preferences.enabledEngineIds.includes(ref.id)) {
        push({
          id: `enableSearchEngines:${ref.id}`,
          key: 'enableSearchEngines',
          label: t('启用搜索引擎', 'Enable search engine'),
          from: t('已停用', 'Disabled'),
          to: ref.name,
        });
      }
    }

    for (const ref of enginePlan.disabledTargets) {
      if (
        preferences.enabledEngineIds.includes(ref.id) &&
        !enginePlan.nextEnabledIds.includes(ref.id)
      ) {
        const fallbackNote =
          ref.id === preferences.engine && fallbackName
            ? t(
                `（默认将切回 ${fallbackName}）`,
                ` (default will switch to ${fallbackName})`,
              )
            : '';
        push({
          id: `disableSearchEngines:${ref.id}`,
          key: 'disableSearchEngines',
          label: t('停用搜索引擎', 'Disable search engine'),
          from: t('已启用', 'Enabled'),
          to: `${ref.name}${fallbackNote}`,
        });
      }
    }

    if (
      patch.engine !== undefined &&
      enginePlan.targetDefault &&
      enginePlan.targetDefault.id !== preferences.engine
    ) {
      const willEnable =
        !preferences.enabledEngineIds.includes(enginePlan.targetDefault.id) &&
        !enginePlan.addedEngines.some(
          (e) => e.id === enginePlan.targetDefault!.id,
        );
      const from =
        findSearchEngine(preferences.engine, preferences.customSearchEngines)
          ?.name ?? preferences.engine;
      const to = enginePlan.targetDefault.name;
      push(
        {
          key: 'engine',
          label: t('默认搜索引擎', 'Default search engine'),
          from,
          to: willEnable
            ? t(`${to}（将同时启用）`, `${to} (will also enable)`)
            : to,
        },
        t(
          `默认搜索引擎：${from} → ${to}${willEnable ? `（将同时启用 ${to}）` : ''}`,
          `Default search engine: ${from} → ${to}${willEnable ? ` (will also enable ${to})` : ''}`,
        ),
      );
    }
  }
  const currentOpenMode = preferences.searchOpenMode ?? 'current';
  if (
    patch.searchOpenMode !== undefined &&
    patch.searchOpenMode !== currentOpenMode
  ) {
    push({
      key: 'searchOpenMode',
      label: t('搜索结果打开方式', 'Open search results in'),
      from: openModeLabels[currentOpenMode],
      to: openModeLabels[patch.searchOpenMode],
    });
  }
  if (
    patch.onlineSuggestions !== undefined &&
    patch.onlineSuggestions !== preferences.onlineSuggestions
  ) {
    push({
      key: 'onlineSuggestions',
      label: t('在线搜索建议', 'Online search suggestions'),
      from: boolLabel(preferences.onlineSuggestions, lang),
      to: boolLabel(patch.onlineSuggestions, lang),
    });
  }

  const currentGreeting = parseGreetingSettings(preferences.greetingSettings);
  const nextGreeting = resolveGreetingUpdates(patch, currentGreeting);
  if (nextGreeting.enabled !== currentGreeting.enabled) {
    push({
      key: 'greetingEnabled',
      label: t('问候语显示', 'Show greeting'),
      from: boolLabel(currentGreeting.enabled, lang),
      to: boolLabel(nextGreeting.enabled, lang),
    });
  }
  if (nextGreeting.mode !== currentGreeting.mode) {
    push({
      key: 'greetingMode',
      label: t('问候语模式', 'Greeting mode'),
      from: greetingModeLabels[currentGreeting.mode],
      to: greetingModeLabels[nextGreeting.mode],
    });
  }
  if (
    patch.greetingCustomText !== undefined &&
    nextGreeting.customText !== currentGreeting.customText
  ) {
    push(
      {
        key: 'greetingCustomText',
        label: t('自定义问候语', 'Custom greeting'),
        from: currentGreeting.customText || t('未设置', 'Not set'),
        to: nextGreeting.customText,
      },
      t(
        `自定义问候语：更新为“${nextGreeting.customText}”`,
        `Custom greeting: update to “${nextGreeting.customText}”`,
      ),
    );
  }
  if (
    patch.greetingNickname !== undefined &&
    nextGreeting.nickname !== currentGreeting.nickname
  ) {
    push(
      {
        key: 'greetingNickname',
        label: t('问候语昵称', 'Greeting nickname'),
        from: currentGreeting.nickname || t('未设置', 'Not set'),
        to: nextGreeting.nickname || t('已清空', 'Cleared'),
      },
      nextGreeting.nickname
        ? t(
            `问候语昵称：${currentGreeting.nickname ? `“${currentGreeting.nickname}”` : '未设置'} → “${nextGreeting.nickname}”`,
            `Greeting nickname: ${currentGreeting.nickname ? `“${currentGreeting.nickname}”` : 'Not set'} → “${nextGreeting.nickname}”`,
          )
        : t(
            `问候语昵称：“${currentGreeting.nickname}” → 已清空`,
            `Greeting nickname: “${currentGreeting.nickname}” → Cleared`,
          ),
    );
  }
  if (nextGreeting.timeOfDayEnabled !== currentGreeting.timeOfDayEnabled) {
    push({
      key: 'greetingTimeOfDayEnabled',
      label: t('时段问候', 'Time-of-day greeting'),
      from: boolLabel(currentGreeting.timeOfDayEnabled, lang),
      to: boolLabel(nextGreeting.timeOfDayEnabled, lang),
    });
  }

  if (!changes.length) {
    throw new AiNoChangeError('ai.noChange.settingsActive', undefined, lang);
  }

  return {
    title: t('调整设置', 'Adjust settings'),
    lines: changes,
    plan: {
      patch,
      baseSettings: aiSettingsVersion(preferences),
      changes,
      items,
    },
  };
}

export function applyAiSettingsPlan(
  plan: AiSettingsPlan,
  preferences: Preferences,
): Preferences {
  if (plan.baseSettings !== aiSettingsVersion(preferences)) {
    throw new Error('设置已发生变化，请重新生成计划。');
  }
  const patch = parseAiSettingsPatch(plan.patch);
  const next: Preferences = { ...preferences };

  if (patch.themeMode !== undefined) {
    next.themeMode = patch.themeMode;
  }
  if (patch.themePalette !== undefined) {
    next.themePalette = patch.themePalette;
  }
  if (patch.backgroundCustomColor !== undefined) {
    const currentBg = backgroundSettings(next);
    const nextBg: BackgroundSettings = {
      ...currentBg,
      mode: 'solid',
      followTheme: false,
      color: patch.backgroundCustomColor,
    };
    next.backgroundSettings = nextBg;
    next.background = legacyBackground(nextBg) as BackgroundId;
  } else if (patch.background !== undefined) {
    const currentBg = backgroundSettings(preferences);
    const nextBg: BackgroundSettings =
      patch.background === 'follow'
        ? {
            ...currentBg,
            mode: 'solid',
            followTheme: true,
          }
        : {
            ...currentBg,
            mode: 'solid',
            followTheme: false,
            color: SOLID_BACKGROUNDS.find(
              (item) => item.id === patch.background,
            )!.color,
          };
    next.backgroundSettings = nextBg;
    next.background = legacyBackground(nextBg) as BackgroundId;
  }
  if (patch.backgroundPattern !== undefined) {
    const currentBg = backgroundSettings(next);
    const nextBg: BackgroundSettings = {
      ...currentBg,
      ...(patch.backgroundPattern !== 'none' ? { mode: 'solid' as const } : {}),
      pattern: patch.backgroundPattern,
    };
    next.backgroundSettings = nextBg;
    next.background = legacyBackground(nextBg) as BackgroundId;
  }
  if (
    patch.searchWidth !== undefined ||
    patch.navigationWidth !== undefined ||
    patch.navigationSide !== undefined ||
    patch.aiSize !== undefined
  ) {
    const currentLayout = parseLayoutPreferences(preferences.layout);
    next.layout = {
      ...currentLayout,
      searchWidth: patch.searchWidth ?? currentLayout.searchWidth,
      navigationWidth: patch.navigationWidth ?? currentLayout.navigationWidth,
      navigationSide: patch.navigationSide ?? currentLayout.navigationSide,
      aiSize: patch.aiSize ?? currentLayout.aiSize,
    };
  }
  if (patch.language !== undefined) {
    next.language = patch.language;
  }
  if (
    patch.tabTitle !== undefined ||
    patch.wordmark !== undefined ||
    patch.wordmarkFont !== undefined ||
    patch.wordmarkColor !== undefined
  ) {
    const currentIdentity = parseIdentitySettings(preferences.identity);
    next.identity = {
      ...currentIdentity,
      ...(patch.tabTitle !== undefined ? { tabTitle: patch.tabTitle } : {}),
      ...(patch.wordmark !== undefined ? { wordmark: patch.wordmark } : {}),
      ...(patch.wordmarkFont !== undefined
        ? {
            wordmarkFont:
              patch.wordmarkFont === DEFAULT_WORDMARK_FONT
                ? ''
                : patch.wordmarkFont,
          }
        : {}),
      ...(patch.wordmarkColor !== undefined
        ? {
            wordmarkColor:
              patch.wordmarkColor === null ? '' : patch.wordmarkColor,
          }
        : {}),
    };
  }
  if (
    patch.engine !== undefined ||
    patch.addCustomSearchEngines?.length ||
    patch.deleteCustomSearchEngines?.length ||
    patch.enableSearchEngines?.length ||
    patch.disableSearchEngines?.length
  ) {
    const enginePlan = resolveSearchEnginePlan(patch, preferences, () =>
      createCustomEngineId(),
    );
    next.customSearchEngines = enginePlan.nextCustomEngines;
    next.enabledEngineIds = enginePlan.nextEnabledIds;
    next.engineOrder = enginePlan.nextOrder;
    next.engine = enginePlan.nextDefaultId;
  }
  if (patch.searchOpenMode !== undefined) {
    next.searchOpenMode = patch.searchOpenMode;
  }
  if (patch.onlineSuggestions !== undefined) {
    next.onlineSuggestions = patch.onlineSuggestions;
  }

  const hasGreetingPatch =
    patch.greetingEnabled !== undefined ||
    patch.greetingMode !== undefined ||
    patch.greetingCustomText !== undefined ||
    patch.greetingNickname !== undefined ||
    patch.greetingTimeOfDayEnabled !== undefined;

  if (hasGreetingPatch) {
    const currentGreeting = parseGreetingSettings(preferences.greetingSettings);
    const resolved = resolveGreetingUpdates(patch, currentGreeting);
    next.greetingSettings = {
      ...currentGreeting,
      ...resolved,
    };
  }

  return next;
}

function toggleEngineTargetList(
  baseList: readonly string[] | undefined,
  currentList: readonly string[] | undefined,
  targetId: string,
  checked: boolean,
  customEngines: readonly CustomSearchEngine[],
): string[] | undefined {
  if (!baseList?.length) return currentList ? [...currentList] : undefined;
  const matchesTarget = (raw: string) => {
    const ref = findBuiltinOrCustom(raw, customEngines);
    return ref ? ref.id === targetId : raw === targetId;
  };
  const currentSet = new Set(currentList ?? []);
  const next = baseList.filter((raw) => {
    if (matchesTarget(raw)) {
      return checked;
    }
    return currentSet.has(raw);
  });
  return next.length ? next : undefined;
}

export function toggleAiSettingsPatchItem(
  basePatch: AiSettingsPatch,
  currentPatch: AiSettingsPatch,
  itemId: string,
  checked: boolean,
  preferences: Preferences,
): AiSettingsPatch {
  const nextPatch: AiSettingsPatch = { ...currentPatch };
  const sep = itemId.indexOf(':');
  if (sep === -1) {
    const key = itemId as keyof AiSettingsPatch;
    if (checked) {
      const value = basePatch[key];
      if (value === undefined) return nextPatch;
      (nextPatch as Record<string, unknown>)[key] = value;
      if (key === 'backgroundCustomColor') delete nextPatch.background;
      if (key === 'background') delete nextPatch.backgroundCustomColor;
    } else {
      delete nextPatch[key];
    }
    return nextPatch;
  }

  const prefix = itemId.slice(0, sep);
  const subKey = itemId.slice(sep + 1);

  if (prefix === 'addCustomSearchEngines') {
    const baseList = basePatch.addCustomSearchEngines ?? [];
    const currentNames = new Set(
      (currentPatch.addCustomSearchEngines ?? []).map((e) =>
        e.name.toLowerCase(),
      ),
    );
    const next = baseList.filter((entry) => {
      const lower = entry.name.toLowerCase();
      if (lower === subKey) return checked;
      return currentNames.has(lower);
    });
    if (next.length) nextPatch.addCustomSearchEngines = next;
    else delete nextPatch.addCustomSearchEngines;
    return nextPatch;
  }

  const customEngines = preferences.customSearchEngines ?? [];
  if (prefix === 'deleteCustomSearchEngines') {
    const next = toggleEngineTargetList(
      basePatch.deleteCustomSearchEngines,
      currentPatch.deleteCustomSearchEngines,
      subKey,
      checked,
      customEngines,
    );
    if (next) nextPatch.deleteCustomSearchEngines = next;
    else delete nextPatch.deleteCustomSearchEngines;
    return nextPatch;
  }

  if (prefix === 'enableSearchEngines' || prefix === 'disableSearchEngines') {
    const addedAsCustom: CustomSearchEngine[] = (
      basePatch.addCustomSearchEngines ?? []
    ).map((entry, idx) => ({
      id: `custom:__preview_${idx}`,
      name: entry.name,
      urlTemplate: entry.urlTemplate,
    }));
    const allCustom = [...customEngines, ...addedAsCustom];
    const next = toggleEngineTargetList(
      basePatch[prefix],
      currentPatch[prefix],
      subKey,
      checked,
      allCustom,
    );
    if (next) nextPatch[prefix] = next;
    else delete nextPatch[prefix];
    return nextPatch;
  }

  return nextPatch;
}
