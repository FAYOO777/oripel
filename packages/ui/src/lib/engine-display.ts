import type { AppLanguage } from '@oripel/core/i18n';
import {
  isCustomSearchEngineId,
  type BuiltinSearchEngineId,
  type SearchEngineId,
} from '@oripel/core/search';

const ENGLISH_NAMES: Partial<Record<BuiltinSearchEngineId, string>> = {
  baidu: 'Baidu',
  sogou: 'Sogou',
  zhihu: 'Zhihu',
};

export function engineDisplayName(
  engine: { id: SearchEngineId; name: string },
  language: AppLanguage,
): string {
  return language === 'en' && !isCustomSearchEngineId(engine.id)
    ? (ENGLISH_NAMES[engine.id] ?? engine.name)
    : engine.name;
}
