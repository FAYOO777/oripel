import {
  translate,
  type AppLanguage,
  type MessageKey,
} from '@oripel/core/i18n';

const labels: Record<string, MessageKey> = {
  work: 'category.work',
  design: 'category.design',
  daily: 'category.daily',
  development: 'category.development',
  reading: 'category.reading',
  tools: 'category.tools',
  media: 'category.media',
  learning: 'category.learning',
  community: 'category.community',
};

/** Translate unchanged built-in names, including those in saved older catalogs. */
export function categoryDisplayName(
  category: { id: string; name: string },
  language: AppLanguage,
): string {
  if (language === 'zh-CN') return category.name;
  if (!Object.hasOwn(labels, category.id)) return category.name;
  const key = labels[category.id];
  return key && translate('zh-CN', key) === category.name
    ? translate(language, key)
    : category.name;
}
