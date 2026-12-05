import {
  BACKGROUND_PATTERNS,
  DEFAULT_PATTERN,
  SOLID_BACKGROUNDS,
  backgroundSettings,
  legacyBackground,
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
  parseEngineOrder,
  parseLayoutPreferences,
  type AiIslandSize,
  type BackgroundId,
  type Preferences,
  type WidthPreset,
} from './preferences';
import {
  SEARCH_ENGINES,
  findSearchEngine,
  isCustomSearchEngineId,
  type BuiltinSearchEngineId,
} from './search';
import { THEME_PALETTES, type ThemeMode, type ThemePalette } from './theme';

export type SolidPresetId = (typeof SOLID_BACKGROUNDS)[number]['id'] | 'follow';

export interface AiSettingsPatch {
  themeMode?: ThemeMode;
  themePalette?: ThemePalette;
  background?: SolidPresetId;
  backgroundPattern?: BackgroundPatternId;
  searchWidth?: WidthPreset;
  navigationWidth?: WidthPreset;
  aiSize?: AiIslandSize;
  engine?: BuiltinSearchEngineId;
  searchOpenMode?: 'current' | 'new-tab';
  onlineSuggestions?: boolean;
  greetingEnabled?: boolean;
  greetingMode?: GreetingMode;
  greetingCustomText?: string;
  greetingNickname?: string;
  greetingTimeOfDayEnabled?: boolean;
}

export interface AiSettingsPlanItem {
  key: keyof AiSettingsPatch;
  label: string;
  from: string;
  to: string;
  fromSwatch?: string;
  toSwatch?: string;
}

export interface AiSettingsPlan {
  patch: AiSettingsPatch;
  baseSettings: string;
  changes: string[];
  items: AiSettingsPlanItem[];
}

export const AI_SETTINGS_CONTEXT_BYTES = 1024;

const SETTINGS_KEYS = [
  'themeMode',
  'themePalette',
  'background',
  'backgroundPattern',
  'searchWidth',
  'navigationWidth',
  'aiSize',
  'engine',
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
const AI_SIZE_PRESETS = ['medium', 'large', 'max'] as const;
const BACKGROUND_IDS = [
  'follow',
  ...SOLID_BACKGROUNDS.map((item) => item.id),
] as readonly SolidPresetId[];
const ENGINE_IDS = SEARCH_ENGINES.map((item) => item.id);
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
    background: { type: 'string', enum: [...BACKGROUND_IDS] },
    backgroundPattern: { type: 'string', enum: [...BACKGROUND_PATTERNS] },
    searchWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    navigationWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    aiSize: { type: 'string', enum: [...AI_SIZE_PRESETS] },
    engine: {
      type: 'string',
      enum: [...ENGINE_IDS],
      description:
        '仅在用户明确要求改为某个内置引擎时填写。当前状态中的 custom 代表自定义引擎，其他设置变更应省略 engine。',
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

const WIDTH_LABELS: Record<WidthPreset, string> = {
  compact: '紧凑',
  standard: '标准',
  spacious: '宽敞',
};

const AI_SIZE_LABELS: Record<AiIslandSize, string> = {
  medium: '中',
  large: '大',
  max: '最大',
};

const OPEN_MODE_LABELS: Record<'current' | 'new-tab', string> = {
  current: '当前标签页',
  'new-tab': '新标签页',
};

const GREETING_MODE_LABELS: Record<GreetingMode, string> = {
  daily: '每日问候',
  custom: '自定义文案',
};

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

export function parseAiSettingsPatch(value: unknown): AiSettingsPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('设置参数必须是对象。');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.some((k) => !(SETTINGS_KEYS as readonly string[]).includes(k))) {
    throw new Error('包含不支持或受限制的设置项。');
  }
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
  if (Object.hasOwn(record, 'aiSize') && record.aiSize !== undefined) {
    patch.aiSize = asEnum(record.aiSize, AI_SIZE_PRESETS, 'Pel 岛大小');
  }
  if (Object.hasOwn(record, 'engine') && record.engine !== undefined) {
    patch.engine = asEnum(record.engine, ENGINE_IDS, '默认搜索引擎');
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
  diagonal: '斜纹',
  topography: '等高线',
  circles: '叠圆',
  circuit: '电路',
  wiggle: '波浪',
  clouds: '云纹',
};

function currentBackgroundState(preferences: Preferences): {
  id: string;
  label: string;
  swatch?: string;
} {
  const bg = backgroundSettings(preferences);
  if (bg.mode === 'wallpaper') {
    return { id: 'wallpaper', label: '自定义壁纸' };
  }
  if (bg.followTheme) {
    return { id: 'follow', label: '跟随主题' };
  }
  const preset = SOLID_BACKGROUNDS.find((item) => item.color === bg.color);
  return preset
    ? { id: preset.id, label: preset.name, swatch: preset.color }
    : { id: bg.color, label: bg.color, swatch: bg.color };
}

function boolLabel(value: boolean): string {
  return value ? '开启' : '关闭';
}

export function buildSettingsContext(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  const bg = currentBackgroundState(preferences);
  const layout = parseLayoutPreferences(preferences.layout);
  return JSON.stringify({
    themeMode: preferences.themeMode,
    themePalette: preferences.themePalette ?? 'default',
    background: bg.id,
    backgroundPattern:
      backgroundSettings(preferences).pattern ?? DEFAULT_PATTERN,
    searchWidth: layout.searchWidth,
    navigationWidth: layout.navigationWidth,
    aiSize: layout.aiSize,
    engine: isCustomSearchEngineId(preferences.engine)
      ? 'custom'
      : preferences.engine,
    searchOpenMode: preferences.searchOpenMode ?? 'current',
    onlineSuggestions: preferences.onlineSuggestions,
    greetingEnabled: greeting.enabled,
    greetingMode: greeting.mode,
    greetingTimeOfDayEnabled: greeting.timeOfDayEnabled,
  });
}

export function aiSettingsVersion(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  const layout = parseLayoutPreferences(preferences.layout);
  return JSON.stringify({
    themeMode: preferences.themeMode,
    themePalette: preferences.themePalette ?? 'default',
    background: preferences.background,
    backgroundSettings: backgroundSettings(preferences),
    layout: {
      searchWidth: layout.searchWidth,
      navigationWidth: layout.navigationWidth,
      aiSize: layout.aiSize,
    },
    engine: preferences.engine,
    enabledEngineIds: preferences.enabledEngineIds,
    engineOrder: preferences.engineOrder ?? [],
    customSearchEngines:
      preferences.customSearchEngines?.map(({ id, name }) => ({ id, name })) ??
      [],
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

export function previewAiSettingsPlan(
  rawPatch: AiSettingsPatch,
  preferences: Preferences,
): { title: string; lines: string[]; plan: AiSettingsPlan } {
  const patch = parseAiSettingsPatch(rawPatch);
  const changes: string[] = [];
  const items: AiSettingsPlanItem[] = [];
  const push = (item: AiSettingsPlanItem, line?: string) => {
    items.push(item);
    changes.push(line ?? `${item.label}：${item.from} → ${item.to}`);
  };

  if (
    patch.themeMode !== undefined &&
    patch.themeMode !== preferences.themeMode
  ) {
    push({
      key: 'themeMode',
      label: '主题',
      from: THEME_LABELS[preferences.themeMode],
      to: THEME_LABELS[patch.themeMode],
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
      label: '主题配色',
      from: THEME_PALETTE_LABELS[currentPalette],
      to: THEME_PALETTE_LABELS[patch.themePalette],
    });
  }
  if (patch.background !== undefined) {
    const currentBg = currentBackgroundState(preferences);
    if (patch.background === 'follow') {
      if (currentBg.id !== 'follow') {
        push({
          key: 'background',
          label: '背景',
          from: currentBg.label,
          to: '跟随主题',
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
          label: '背景',
          from: currentBg.label,
          to: preset.name,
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
        label: '画布底纹',
        from: BACKGROUND_PATTERN_LABELS[currentPattern],
        to: BACKGROUND_PATTERN_LABELS[patch.backgroundPattern],
      });
    }
  }
  const currentSearchWidth = preferences.layout?.searchWidth ?? 'standard';
  if (
    patch.searchWidth !== undefined &&
    patch.searchWidth !== currentSearchWidth
  ) {
    push({
      key: 'searchWidth',
      label: '搜索岛宽度',
      from: WIDTH_LABELS[currentSearchWidth],
      to: WIDTH_LABELS[patch.searchWidth],
    });
  }
  const currentNavWidth = preferences.layout?.navigationWidth ?? 'standard';
  if (
    patch.navigationWidth !== undefined &&
    patch.navigationWidth !== currentNavWidth
  ) {
    push({
      key: 'navigationWidth',
      label: '网站区宽度',
      from: WIDTH_LABELS[currentNavWidth],
      to: WIDTH_LABELS[patch.navigationWidth],
    });
  }
  const currentAiSize = parseLayoutPreferences(preferences.layout).aiSize;
  if (patch.aiSize !== undefined && patch.aiSize !== currentAiSize) {
    push({
      key: 'aiSize',
      label: 'Pel 岛大小',
      from: AI_SIZE_LABELS[currentAiSize],
      to: AI_SIZE_LABELS[patch.aiSize],
    });
  }
  if (patch.engine !== undefined && patch.engine !== preferences.engine) {
    const willEnable = !preferences.enabledEngineIds.includes(patch.engine);
    const from =
      findSearchEngine(preferences.engine, preferences.customSearchEngines)
        ?.name ?? preferences.engine;
    const to = findSearchEngine(patch.engine)?.name ?? patch.engine;
    push(
      {
        key: 'engine',
        label: '默认搜索引擎',
        from,
        to: willEnable ? `${to}（将同时启用）` : to,
      },
      `默认搜索引擎：${from} → ${to}${willEnable ? `（将同时启用 ${to}）` : ''}`,
    );
  }
  const currentOpenMode = preferences.searchOpenMode ?? 'current';
  if (
    patch.searchOpenMode !== undefined &&
    patch.searchOpenMode !== currentOpenMode
  ) {
    push({
      key: 'searchOpenMode',
      label: '搜索结果打开方式',
      from: OPEN_MODE_LABELS[currentOpenMode],
      to: OPEN_MODE_LABELS[patch.searchOpenMode],
    });
  }
  if (
    patch.onlineSuggestions !== undefined &&
    patch.onlineSuggestions !== preferences.onlineSuggestions
  ) {
    push({
      key: 'onlineSuggestions',
      label: '在线搜索建议',
      from: boolLabel(preferences.onlineSuggestions),
      to: boolLabel(patch.onlineSuggestions),
    });
  }

  const currentGreeting = parseGreetingSettings(preferences.greetingSettings);
  const nextGreeting = resolveGreetingUpdates(patch, currentGreeting);
  if (nextGreeting.enabled !== currentGreeting.enabled) {
    push({
      key: 'greetingEnabled',
      label: '问候语显示',
      from: boolLabel(currentGreeting.enabled),
      to: boolLabel(nextGreeting.enabled),
    });
  }
  if (nextGreeting.mode !== currentGreeting.mode) {
    push({
      key: 'greetingMode',
      label: '问候语模式',
      from: GREETING_MODE_LABELS[currentGreeting.mode],
      to: GREETING_MODE_LABELS[nextGreeting.mode],
    });
  }
  if (
    patch.greetingCustomText !== undefined &&
    nextGreeting.customText !== currentGreeting.customText
  ) {
    push(
      {
        key: 'greetingCustomText',
        label: '自定义问候语',
        from: currentGreeting.customText || '未设置',
        to: nextGreeting.customText,
      },
      `自定义问候语：更新为“${nextGreeting.customText}”`,
    );
  }
  if (
    patch.greetingNickname !== undefined &&
    nextGreeting.nickname !== currentGreeting.nickname
  ) {
    push(
      {
        key: 'greetingNickname',
        label: '问候语昵称',
        from: currentGreeting.nickname || '未设置',
        to: nextGreeting.nickname || '已清空',
      },
      nextGreeting.nickname
        ? `问候语昵称：${currentGreeting.nickname ? `“${currentGreeting.nickname}”` : '未设置'} → “${nextGreeting.nickname}”`
        : `问候语昵称：“${currentGreeting.nickname}” → 已清空`,
    );
  }
  if (nextGreeting.timeOfDayEnabled !== currentGreeting.timeOfDayEnabled) {
    push({
      key: 'greetingTimeOfDayEnabled',
      label: '时段问候',
      from: boolLabel(currentGreeting.timeOfDayEnabled),
      to: boolLabel(nextGreeting.timeOfDayEnabled),
    });
  }

  if (!changes.length) {
    throw new Error('当前已经是这些设置，无需修改。');
  }

  return {
    title: '调整设置',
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
  if (patch.background !== undefined) {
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
    patch.aiSize !== undefined
  ) {
    const currentLayout = parseLayoutPreferences(preferences.layout);
    next.layout = {
      ...currentLayout,
      searchWidth: patch.searchWidth ?? currentLayout.searchWidth,
      navigationWidth: patch.navigationWidth ?? currentLayout.navigationWidth,
      aiSize: patch.aiSize ?? currentLayout.aiSize,
    };
  }
  if (patch.engine !== undefined) {
    next.engine = patch.engine;
    if (!preferences.enabledEngineIds.includes(patch.engine)) {
      const merged = [...preferences.enabledEngineIds, patch.engine];
      const order = parseEngineOrder(
        preferences.engineOrder,
        merged,
        preferences.customSearchEngines,
      );
      next.engineOrder = order;
      next.enabledEngineIds = order.filter((id) => merged.includes(id));
    }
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
