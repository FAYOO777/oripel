import { ReservedCategoryNameError } from '@oripel/core/favorite-catalog';
import { AiKeyError, AiNoChangeError } from '@oripel/core/ai-no-change';
import { translate, type AppLanguage } from '@oripel/core/i18n';

/**
 * Core validation messages are authored in Chinese. In English mode, use the
 * screen-specific fallback instead of leaking Chinese into an English UI.
 */
export function localizedError(
  error: unknown,
  language: AppLanguage,
  fallback: string,
): string {
  if (error instanceof ReservedCategoryNameError)
    return translate(language, 'sites.categoryReserved');
  if (error instanceof AiNoChangeError || error instanceof AiKeyError)
    return translate(language, error.key, error.params);
  return language === 'zh-CN' && error instanceof Error
    ? error.message
    : fallback;
}
