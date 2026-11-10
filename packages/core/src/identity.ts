/** Empty overrides deliberately follow future product defaults. */
export const DEFAULT_TAB_TITLE = 'FFF Start';
export const DEFAULT_WORDMARK = 'Start';
export const IDENTITY_TEXT_LIMITS = { tabTitle: 60, wordmark: 24 } as const;
export const FAVICON_SIZES = [16, 32, 48] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];
export type FaviconReference = Record<FaviconSize, string>;
export interface IdentitySettings {
  tabTitle: string;
  wordmark: string;
  favicon: FaviconReference | null;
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
    favicon: isFaviconReference(record.favicon) ? record.favicon : null,
  };
}
