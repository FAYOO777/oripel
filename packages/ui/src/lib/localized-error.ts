import type { AppLanguage } from '@oripel/core/i18n';

/**
 * Core validation messages are authored in Chinese. In English mode, use the
 * screen-specific fallback instead of leaking Chinese into an English UI.
 */
export function localizedError(
  error: unknown,
  language: AppLanguage,
  fallback: string,
): string {
  return language === 'zh-CN' && error instanceof Error
    ? error.message
    : fallback;
}
