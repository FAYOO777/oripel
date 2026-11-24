import { normalizeHex } from './background';

/** Empty overrides deliberately follow future product defaults. */
export const DEFAULT_TAB_TITLE = 'Oripel Tab';
export const DEFAULT_WORDMARK = 'Oripel';
export const DEFAULT_WORDMARK_COLOR = '#a93f3f';
export const WORDMARK_COLOR_AUTO = 'foreground';
export const WORDMARK_COLOR_PRESETS = [
  {
    id: 'default',
    name: '默认砖红',
    value: '',
    swatch: DEFAULT_WORDMARK_COLOR,
  },
  {
    id: 'foreground',
    name: '跟随文字色',
    value: WORDMARK_COLOR_AUTO,
    swatch: null,
  },
  { id: 'ocean', name: '深海蓝', value: '#3b82a6', swatch: '#3b82a6' },
  { id: 'pine', name: '松林绿', value: '#3d8b6e', swatch: '#3d8b6e' },
  { id: 'amber', name: '暖琥珀', value: '#b8762c', swatch: '#b8762c' },
  { id: 'plum', name: '暮梅紫', value: '#8d5b8f', swatch: '#8d5b8f' },
] as const;
export const IDENTITY_TEXT_LIMITS = { tabTitle: 60, wordmark: 24 } as const;
export const FAVICON_SIZES = [16, 32, 48] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];
export type FaviconReference = Record<FaviconSize, string>;
export interface IdentitySettings {
  tabTitle: string;
  wordmark: string;
  wordmarkColor: string;
  favicon: FaviconReference | null;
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
    favicon: isFaviconReference(record.favicon) ? record.favicon : null,
  };
}
