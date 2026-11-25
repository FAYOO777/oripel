import {
  SOLID_BACKGROUNDS,
  backgroundSettings,
  legacyBackground,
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
  type BackgroundId,
  type Preferences,
  type WidthPreset,
} from './preferences';
import { SEARCH_ENGINES, type SearchEngineId } from './search';
import type { ThemeMode } from './theme';

export type SolidPresetId = (typeof SOLID_BACKGROUNDS)[number]['id'];

export interface AiSettingsPatch {
  themeMode?: ThemeMode;
  background?: SolidPresetId;
  searchWidth?: WidthPreset;
  navigationWidth?: WidthPreset;
  engine?: SearchEngineId;
  searchOpenMode?: 'current' | 'new-tab';
  onlineSuggestions?: boolean;
  greetingEnabled?: boolean;
  greetingMode?: GreetingMode;
  greetingCustomText?: string;
  greetingNickname?: string;
  greetingTimeOfDayEnabled?: boolean;
}

export interface AiSettingsPlan {
  patch: AiSettingsPatch;
  baseSettings: string;
  changes: string[];
}

export const AI_SETTINGS_CONTEXT_BYTES = 1024;

const SETTINGS_KEYS = [
  'themeMode',
  'background',
  'searchWidth',
  'navigationWidth',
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
const BACKGROUND_IDS = SOLID_BACKGROUNDS.map(
  (item) => item.id,
) as readonly SolidPresetId[];
const ENGINE_IDS = SEARCH_ENGINES.map(
  (item) => item.id,
) as readonly SearchEngineId[];
const SEARCH_OPEN_MODES = ['current', 'new-tab'] as const;
const GREETING_MODES = ['daily', 'custom'] as const;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

export const AI_SETTINGS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    themeMode: { type: 'string', enum: [...THEME_MODES] },
    background: { type: 'string', enum: [...BACKGROUND_IDS] },
    searchWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    navigationWidth: { type: 'string', enum: [...WIDTH_PRESETS] },
    engine: { type: 'string', enum: [...ENGINE_IDS] },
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

const WIDTH_LABELS: Record<WidthPreset, string> = {
  compact: '紧凑',
  standard: '标准',
  spacious: '宽敞',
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
  if (Object.hasOwn(record, 'background') && record.background !== undefined) {
    patch.background = asEnum(record.background, BACKGROUND_IDS, '背景预设');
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

function currentBackgroundState(preferences: Preferences): {
  id: string;
  label: string;
} {
  const bg = backgroundSettings(preferences);
  if (bg.mode === 'wallpaper') {
    return { id: 'wallpaper', label: '自定义壁纸' };
  }
  const preset = SOLID_BACKGROUNDS.find((item) => item.color === bg.color);
  return preset
    ? { id: preset.id, label: preset.name }
    : { id: bg.color, label: bg.color };
}

function engineLabel(id: SearchEngineId): string {
  return SEARCH_ENGINES.find((item) => item.id === id)?.name ?? id;
}

function boolLabel(value: boolean): string {
  return value ? '开启' : '关闭';
}

export function buildSettingsContext(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  const bg = currentBackgroundState(preferences);
  return JSON.stringify({
    themeMode: preferences.themeMode,
    background: bg.id,
    searchWidth: preferences.layout?.searchWidth ?? 'standard',
    navigationWidth: preferences.layout?.navigationWidth ?? 'standard',
    engine: preferences.engine,
    searchOpenMode: preferences.searchOpenMode ?? 'current',
    onlineSuggestions: preferences.onlineSuggestions,
    greetingEnabled: greeting.enabled,
    greetingMode: greeting.mode,
    greetingTimeOfDayEnabled: greeting.timeOfDayEnabled,
  });
}

export function aiSettingsVersion(preferences: Preferences): string {
  const greeting = parseGreetingSettings(preferences.greetingSettings);
  return JSON.stringify({
    themeMode: preferences.themeMode,
    background: preferences.background,
    backgroundSettings: backgroundSettings(preferences),
    layout: {
      searchWidth: preferences.layout?.searchWidth ?? 'standard',
      navigationWidth: preferences.layout?.navigationWidth ?? 'standard',
    },
    engine: preferences.engine,
    enabledEngineIds: preferences.enabledEngineIds,
    engineOrder: preferences.engineOrder ?? [],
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

  if (
    patch.themeMode !== undefined &&
    patch.themeMode !== preferences.themeMode
  ) {
    changes.push(
      `主题：${THEME_LABELS[preferences.themeMode]} → ${THEME_LABELS[patch.themeMode]}`,
    );
  }
  if (patch.background !== undefined) {
    const currentBg = currentBackgroundState(preferences);
    const preset = SOLID_BACKGROUNDS.find(
      (item) => item.id === patch.background,
    )!;
    if (currentBg.id !== preset.id) {
      changes.push(`背景：${currentBg.label} → ${preset.name}`);
    }
  }
  const currentSearchWidth = preferences.layout?.searchWidth ?? 'standard';
  if (
    patch.searchWidth !== undefined &&
    patch.searchWidth !== currentSearchWidth
  ) {
    changes.push(
      `搜索岛宽度：${WIDTH_LABELS[currentSearchWidth]} → ${WIDTH_LABELS[patch.searchWidth]}`,
    );
  }
  const currentNavWidth = preferences.layout?.navigationWidth ?? 'standard';
  if (
    patch.navigationWidth !== undefined &&
    patch.navigationWidth !== currentNavWidth
  ) {
    changes.push(
      `网站区宽度：${WIDTH_LABELS[currentNavWidth]} → ${WIDTH_LABELS[patch.navigationWidth]}`,
    );
  }
  if (patch.engine !== undefined && patch.engine !== preferences.engine) {
    const willEnable = !preferences.enabledEngineIds.includes(patch.engine);
    changes.push(
      `默认搜索引擎：${engineLabel(preferences.engine)} → ${engineLabel(patch.engine)}${willEnable ? `（将同时启用 ${engineLabel(patch.engine)}）` : ''}`,
    );
  }
  const currentOpenMode = preferences.searchOpenMode ?? 'current';
  if (
    patch.searchOpenMode !== undefined &&
    patch.searchOpenMode !== currentOpenMode
  ) {
    changes.push(
      `搜索结果打开方式：${OPEN_MODE_LABELS[currentOpenMode]} → ${OPEN_MODE_LABELS[patch.searchOpenMode]}`,
    );
  }
  if (
    patch.onlineSuggestions !== undefined &&
    patch.onlineSuggestions !== preferences.onlineSuggestions
  ) {
    changes.push(
      `在线搜索建议：${boolLabel(preferences.onlineSuggestions)} → ${boolLabel(patch.onlineSuggestions)}`,
    );
  }

  const currentGreeting = parseGreetingSettings(preferences.greetingSettings);
  const nextGreeting = resolveGreetingUpdates(patch, currentGreeting);
  if (nextGreeting.enabled !== currentGreeting.enabled) {
    changes.push(
      `问候语显示：${boolLabel(currentGreeting.enabled)} → ${boolLabel(nextGreeting.enabled)}`,
    );
  }
  if (nextGreeting.mode !== currentGreeting.mode) {
    changes.push(
      `问候语模式：${GREETING_MODE_LABELS[currentGreeting.mode]} → ${GREETING_MODE_LABELS[nextGreeting.mode]}`,
    );
  }
  if (
    patch.greetingCustomText !== undefined &&
    nextGreeting.customText !== currentGreeting.customText
  ) {
    changes.push(`自定义问候语：更新为“${nextGreeting.customText}”`);
  }
  if (
    patch.greetingNickname !== undefined &&
    nextGreeting.nickname !== currentGreeting.nickname
  ) {
    changes.push(
      nextGreeting.nickname
        ? `问候语昵称：${currentGreeting.nickname ? `“${currentGreeting.nickname}”` : '未设置'} → “${nextGreeting.nickname}”`
        : `问候语昵称：“${currentGreeting.nickname}” → 已清空`,
    );
  }
  if (nextGreeting.timeOfDayEnabled !== currentGreeting.timeOfDayEnabled) {
    changes.push(
      `时段问候：${boolLabel(currentGreeting.timeOfDayEnabled)} → ${boolLabel(nextGreeting.timeOfDayEnabled)}`,
    );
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
  if (patch.background !== undefined) {
    const preset = SOLID_BACKGROUNDS.find(
      (item) => item.id === patch.background,
    )!;
    const currentBg = backgroundSettings(preferences);
    const nextBg: BackgroundSettings = {
      ...currentBg,
      mode: 'solid',
      color: preset.color,
    };
    next.backgroundSettings = nextBg;
    next.background = legacyBackground(nextBg) as BackgroundId;
  }
  if (patch.searchWidth !== undefined || patch.navigationWidth !== undefined) {
    next.layout = {
      ...(preferences.layout ?? {
        searchWidth: 'standard',
        navigationWidth: 'standard',
      }),
      searchWidth:
        patch.searchWidth ?? preferences.layout?.searchWidth ?? 'standard',
      navigationWidth:
        patch.navigationWidth ??
        preferences.layout?.navigationWidth ??
        'standard',
    };
  }
  if (patch.engine !== undefined) {
    next.engine = patch.engine;
    if (!preferences.enabledEngineIds.includes(patch.engine)) {
      const merged = [...preferences.enabledEngineIds, patch.engine];
      const order = parseEngineOrder(preferences.engineOrder, merged);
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
