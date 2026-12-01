import type { AppLanguage } from '@oripel/core/i18n';
import type { SearchEngineId } from '@oripel/core/search';

const ENGLISH_NAMES: Partial<Record<SearchEngineId, string>> = {
  baidu: 'Baidu',
  sogou: 'Sogou',
  zhihu: 'Zhihu',
};

export function engineDisplayName(
  engine: { id: SearchEngineId; name: string },
  language: AppLanguage,
): string {
  return language === 'en'
    ? (ENGLISH_NAMES[engine.id] ?? engine.name)
    : engine.name;
}
