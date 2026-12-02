import { normalizeHex } from './background';
import type { ThemePalette } from './theme';

/** Empty overrides deliberately follow future product defaults. */
export const DEFAULT_TAB_TITLE = 'Oripel Tab';
export const DEFAULT_WORDMARK = 'Oripel';
export const DEFAULT_WORDMARK_COLOR = '#a93f3f';
export const WORDMARK_COLOR_AUTO = 'foreground';

export interface WordmarkColorPreset {
  id: string;
  name: string;
  value: string;
  swatch: string | null;
}

const DEFAULT_ACCENT_PRESETS: readonly WordmarkColorPreset[] = [
  { id: 'ocean', name: '深海蓝', value: '#3b82a6', swatch: '#3b82a6' },
  { id: 'pine', name: '松林绿', value: '#3d8b6e', swatch: '#3d8b6e' },
  { id: 'amber', name: '暖琥珀', value: '#b8762c', swatch: '#b8762c' },
  { id: 'plum', name: '暮梅紫', value: '#8d5b8f', swatch: '#8d5b8f' },
];

const PALETTE_ACCENT_PRESETS: Record<
  ThemePalette,
  {
    light: readonly WordmarkColorPreset[];
    dark: readonly WordmarkColorPreset[];
  }
> = {
  default: {
    light: DEFAULT_ACCENT_PRESETS,
    dark: DEFAULT_ACCENT_PRESETS,
  },
  flexoki: {
    light: [
      { id: 'cinnabar', name: '朱砂', value: '#af3029', swatch: '#af3029' },
      { id: 'cobalt', name: '靛蓝', value: '#205ea6', swatch: '#205ea6' },
      { id: 'jade', name: '青碧', value: '#24837b', swatch: '#24837b' },
      { id: 'ochre', name: '琥珀', value: '#ad8301', swatch: '#ad8301' },
    ],
    dark: [
      { id: 'cinnabar', name: '朱砂', value: '#d14d41', swatch: '#d14d41' },
      { id: 'cobalt', name: '天青', value: '#4385be', swatch: '#4385be' },
      { id: 'jade', name: '碧玉', value: '#3aa99f', swatch: '#3aa99f' },
      { id: 'ochre', name: '金砂', value: '#d0a215', swatch: '#d0a215' },
    ],
  },
  'rose-pine': {
    light: [
      { id: 'rose', name: '柔玫', value: '#b4637a', swatch: '#b4637a' },
      { id: 'pine', name: '松青', value: '#286983', swatch: '#286983' },
      { id: 'gold', name: '暖金', value: '#ea9d34', swatch: '#ea9d34' },
      { id: 'iris', name: '鸢尾', value: '#907aa9', swatch: '#907aa9' },
    ],
    dark: [
      { id: 'rose', name: '柔玫', value: '#eb6f92', swatch: '#eb6f92' },
      { id: 'pine', name: '松青', value: '#3e8fb0', swatch: '#3e8fb0' },
      { id: 'gold', name: '暖金', value: '#f6c177', swatch: '#f6c177' },
      { id: 'iris', name: '鸢尾', value: '#c4a7e7', swatch: '#c4a7e7' },
    ],
  },
  everforest: {
    light: [
      { id: 'moss', name: '苔绿', value: '#4e6b1b', swatch: '#4e6b1b' },
      { id: 'lake', name: '湖蓝', value: '#3a94c5', swatch: '#3a94c5' },
      { id: 'wheat', name: '麦金', value: '#dfa000', swatch: '#dfa000' },
      { id: 'wisteria', name: '紫藤', value: '#df69ba', swatch: '#df69ba' },
    ],
    dark: [
      { id: 'moss', name: '嫩苔', value: '#a7c080', swatch: '#a7c080' },
      { id: 'lake', name: '溪青', value: '#7fbbb3', swatch: '#7fbbb3' },
      { id: 'wheat', name: '暖麦', value: '#dbbc7f', swatch: '#dbbc7f' },
      { id: 'wisteria', name: '藕粉', value: '#d699b6', swatch: '#d699b6' },
    ],
  },
  nord: {
    light: [
      { id: 'frost', name: '冰蓝', value: '#4c6f99', swatch: '#4c6f99' },
      { id: 'fjord', name: '峡湾', value: '#3b7a8c', swatch: '#3b7a8c' },
      { id: 'tundra', name: '苔原', value: '#a3be8c', swatch: '#a3be8c' },
      { id: 'aurora', name: '极光', value: '#b48ead', swatch: '#b48ead' },
    ],
    dark: [
      { id: 'frost', name: '冰晶', value: '#88c0d0', swatch: '#88c0d0' },
      { id: 'fjord', name: '霜蓝', value: '#81a1c1', swatch: '#81a1c1' },
      { id: 'tundra', name: '苔原', value: '#a3be8c', swatch: '#a3be8c' },
      { id: 'aurora', name: '极光', value: '#b48ead', swatch: '#b48ead' },
    ],
  },
  catppuccin: {
    light: [
      { id: 'lavender', name: '熏衣草', value: '#7830dc', swatch: '#7830dc' },
      { id: 'sapphire', name: '矢车菊', value: '#1e66f5', swatch: '#1e66f5' },
      { id: 'apple', name: '青苹', value: '#40a02b', swatch: '#40a02b' },
      { id: 'berry', name: '草莓', value: '#d20f39', swatch: '#d20f39' },
    ],
    dark: [
      { id: 'lavender', name: '熏衣草', value: '#b4befe', swatch: '#b4befe' },
      { id: 'sapphire', name: '天蓝', value: '#89b4fa', swatch: '#89b4fa' },
      { id: 'apple', name: '薄荷', value: '#a6e3a1', swatch: '#a6e3a1' },
      { id: 'berry', name: '樱桃', value: '#f38ba8', swatch: '#f38ba8' },
    ],
  },
  kanagawa: {
    light: [
      { id: 'lotus', name: '莲红', value: '#c84053', swatch: '#c84053' },
      { id: 'wave', name: '浪蓝', value: '#4d699b', swatch: '#4d699b' },
      { id: 'pine', name: '松绿', value: '#6f894e', swatch: '#6f894e' },
      { id: 'plum', name: '梅紫', value: '#b35b79', swatch: '#b35b79' },
    ],
    dark: [
      { id: 'lotus', name: '樱红', value: '#e46876', swatch: '#e46876' },
      { id: 'wave', name: '波蓝', value: '#7e9cd8', swatch: '#7e9cd8' },
      { id: 'pine', name: '竹绿', value: '#98bb6c', swatch: '#98bb6c' },
      { id: 'plum', name: '橙霞', value: '#ffa066', swatch: '#ffa066' },
    ],
  },
  'tokyo-night': {
    light: [
      { id: 'sky', name: '晴空蓝', value: '#2e7de9', swatch: '#2e7de9' },
      { id: 'neon', name: '霓虹紫', value: '#9854f1', swatch: '#9854f1' },
      { id: 'moss', name: '苔绿', value: '#587539', swatch: '#587539' },
      { id: 'crimson', name: '绯红', value: '#f52a65', swatch: '#f52a65' },
    ],
    dark: [
      { id: 'sky', name: '星蓝', value: '#7aa2f7', swatch: '#7aa2f7' },
      { id: 'neon', name: '紫罗兰', value: '#bb9af7', swatch: '#bb9af7' },
      { id: 'moss', name: '翠绿', value: '#9ece6a', swatch: '#9ece6a' },
      { id: 'crimson', name: '珊瑚', value: '#f7768e', swatch: '#f7768e' },
    ],
  },
  gruvbox: {
    light: [
      { id: 'rust', name: '陶红', value: '#9d0006', swatch: '#9d0006' },
      { id: 'orange', name: '焦橙', value: '#af3a03', swatch: '#af3a03' },
      { id: 'olive', name: '橄榄', value: '#79740e', swatch: '#79740e' },
      { id: 'teal', name: '黛青', value: '#076678', swatch: '#076678' },
    ],
    dark: [
      { id: 'rust', name: '朱陶', value: '#fb4934', swatch: '#fb4934' },
      { id: 'orange', name: '琥珀橙', value: '#fe8019', swatch: '#fe8019' },
      { id: 'olive', name: '芥末绿', value: '#b8bb26', swatch: '#b8bb26' },
      { id: 'teal', name: '青瓷', value: '#83a598', swatch: '#83a598' },
    ],
  },
  solarized: {
    light: [
      { id: 'blue', name: '日光蓝', value: '#268bd2', swatch: '#268bd2' },
      { id: 'cyan', name: '青碧', value: '#2aa198', swatch: '#2aa198' },
      { id: 'amber', name: '琥珀金', value: '#b58900', swatch: '#b58900' },
      { id: 'magenta', name: '洋红', value: '#d33682', swatch: '#d33682' },
    ],
    dark: [
      { id: 'cyan', name: '青碧', value: '#2aa198', swatch: '#2aa198' },
      { id: 'blue', name: '深海蓝', value: '#268bd2', swatch: '#268bd2' },
      { id: 'amber', name: '琥珀金', value: '#b58900', swatch: '#b58900' },
      { id: 'orange', name: '炽橙', value: '#cb4b16', swatch: '#cb4b16' },
    ],
  },
  ayu: {
    light: [
      { id: 'orange', name: '晨橙', value: '#c25d00', swatch: '#c25d00' },
      { id: 'sky', name: '晴蓝', value: '#399ee6', swatch: '#399ee6' },
      { id: 'lime', name: '青柠', value: '#86b300', swatch: '#86b300' },
      { id: 'lilac', name: '淡紫', value: '#a37acc', swatch: '#a37acc' },
    ],
    dark: [
      { id: 'gold', name: '柔金', value: '#ffcc66', swatch: '#ffcc66' },
      { id: 'mist', name: '雾蓝', value: '#73d0ff', swatch: '#73d0ff' },
      { id: 'sprout', name: '嫩绿', value: '#bae67e', swatch: '#bae67e' },
      { id: 'coral', name: '珊瑚', value: '#f28779', swatch: '#f28779' },
    ],
  },
  one: {
    light: [
      { id: 'cobalt', name: '钴蓝', value: '#4078f2', swatch: '#4078f2' },
      { id: 'forest', name: '森林绿', value: '#50a14f', swatch: '#50a14f' },
      { id: 'amethyst', name: '紫晶', value: '#a626a4', swatch: '#a626a4' },
      { id: 'crimson', name: '丹红', value: '#e45649', swatch: '#e45649' },
    ],
    dark: [
      { id: 'sky', name: '天蓝', value: '#61afef', swatch: '#61afef' },
      { id: 'emerald', name: '翠绿', value: '#98c379', swatch: '#98c379' },
      { id: 'orchid', name: '兰紫', value: '#c678dd', swatch: '#c678dd' },
      { id: 'rose', name: '玫瑰', value: '#e06c75', swatch: '#e06c75' },
    ],
  },
};

export function wordmarkColorPresets(
  palette: ThemePalette = 'default',
  dark = false,
): readonly WordmarkColorPreset[] {
  const accents =
    PALETTE_ACCENT_PRESETS[palette] ?? PALETTE_ACCENT_PRESETS.default;
  return [
    {
      id: 'default',
      name: '跟随主题色',
      value: '',
      swatch: 'var(--brand)',
    },
    {
      id: 'foreground',
      name: '跟随文字色',
      value: WORDMARK_COLOR_AUTO,
      swatch: null,
    },
    ...(dark ? accents.dark : accents.light),
  ];
}

export const WORDMARK_COLOR_PRESETS = wordmarkColorPresets('default', false);

export const WORDMARK_FONTS = [
  'vampiro',
  'sedgwick',
  'shrikhand',
  'bruno-ace',
  'syncopate',
  'orbitron',
  'audiowide',
] as const;
export type WordmarkFontId = (typeof WORDMARK_FONTS)[number];
export const DEFAULT_WORDMARK_FONT: WordmarkFontId = 'bruno-ace';

export interface WordmarkFontPreset {
  id: WordmarkFontId;
  name: string;
  family: string;
  weight: 400 | 700;
  previewSize: number;
}

export const WORDMARK_FONT_PRESETS: readonly WordmarkFontPreset[] = [
  {
    id: 'vampiro',
    name: 'Vampiro One',
    family: "'Vampiro One', cursive",
    weight: 400,
    previewSize: 15,
  },
  {
    id: 'sedgwick',
    name: 'Sedgwick Ave Display',
    family: "'Sedgwick Ave Display', cursive",
    weight: 400,
    previewSize: 14,
  },
  {
    id: 'shrikhand',
    name: 'Shrikhand',
    family: "'Shrikhand', cursive",
    weight: 400,
    previewSize: 14,
  },
  {
    id: 'bruno-ace',
    name: 'Bruno Ace',
    family: "'Bruno Ace', sans-serif",
    weight: 700,
    previewSize: 12,
  },
  {
    id: 'syncopate',
    name: 'Syncopate',
    family: "'Syncopate', sans-serif",
    weight: 700,
    previewSize: 11,
  },
  {
    id: 'orbitron',
    name: 'Orbitron',
    family: "'Orbitron', sans-serif",
    weight: 700,
    previewSize: 12,
  },
  {
    id: 'audiowide',
    name: 'Audiowide',
    family: "'Audiowide', sans-serif",
    weight: 400,
    previewSize: 13,
  },
];

export const IDENTITY_TEXT_LIMITS = { tabTitle: 60, wordmark: 24 } as const;
export const FAVICON_SIZES = [16, 32, 48] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];
export type FaviconReference = Record<FaviconSize, string>;
export interface IdentitySettings {
  tabTitle: string;
  wordmark: string;
  wordmarkColor: string;
  wordmarkFont: string;
  favicon: FaviconReference | null;
}
export function parseWordmarkFont(value: unknown): string | null {
  if (value === '') return '';
  if (typeof value !== 'string') return null;
  return WORDMARK_FONTS.includes(value as WordmarkFontId) ? value : null;
}
export function isValidWordmarkFont(value: unknown): value is string {
  return parseWordmarkFont(value) !== null;
}
export function resolveWordmarkFont(value: string | undefined): WordmarkFontId {
  const parsed = parseWordmarkFont(value ?? '');
  return parsed ? (parsed as WordmarkFontId) : DEFAULT_WORDMARK_FONT;
}
export function parseWordmarkColor(value: unknown): string | null {
  if (value === '') return '';
  if (value === WORDMARK_COLOR_AUTO) return WORDMARK_COLOR_AUTO;
  if (typeof value !== 'string') return null;
  return normalizeHex(value);
}
export function isValidWordmarkColor(value: unknown): value is string {
  return parseWordmarkColor(value) !== null;
}
export function resolveWordmarkColor(
  value: string | undefined,
): string | undefined {
  const parsed = parseWordmarkColor(value ?? '');
  if (!parsed) return undefined;
  if (parsed === WORDMARK_COLOR_AUTO) return 'var(--sidebar-foreground)';
  return parsed;
}
export function validateIdentityText(value: string, limit: number) {
  const valid =
    Array.from(value).length <= limit && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
  return {
    valid,
    error: valid ? '' : `最多 ${limit} 个字符，请勿包含换行或控制字符。`,
  };
}
/** New wordmark submissions only; persisted/backup text retains the legacy rules. */
export function validateWordmark(value: string) {
  const valid =
    !/[^A-Za-z ]/.test(value) && value.length <= IDENTITY_TEXT_LIMITS.wordmark;
  return {
    valid,
    error: valid
      ? ''
      : `仅支持英文字母和空格，最多 ${IDENTITY_TEXT_LIMITS.wordmark} 个字符`,
  };
}
export function isFaviconReference(value: unknown): value is FaviconReference {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return FAVICON_SIZES.every(
    (size) =>
      typeof record[size] === 'string' &&
      /^[a-z0-9_-]{1,100}$/i.test(record[size]),
  );
}
export function parseIdentitySettings(value: unknown): IdentitySettings {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const text = (key: keyof typeof IDENTITY_TEXT_LIMITS) =>
    typeof record[key] === 'string' &&
    validateIdentityText(record[key], IDENTITY_TEXT_LIMITS[key]).valid
      ? record[key]
      : '';
  return {
    ...record,
    tabTitle: text('tabTitle'),
    wordmark: text('wordmark'),
    wordmarkColor: parseWordmarkColor(record.wordmarkColor) ?? '',
    wordmarkFont: parseWordmarkFont(record.wordmarkFont) ?? '',
    favicon: isFaviconReference(record.favicon) ? record.favicon : null,
  };
}
