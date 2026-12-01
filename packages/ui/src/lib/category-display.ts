import { FAVORITE_CATEGORIES } from '@oripel/core/navigation';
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

/** Built-in defaults may be translated for display; persisted names are untouched. */
export function categoryDisplayName(
  category: { id: string; name: string },
  language: AppLanguage,
): string {
  if (language === 'zh-CN') return category.name;
  const builtIn = FAVORITE_CATEGORIES.find((item) => item.id === category.id);
  const key = labels[category.id];
  return builtIn && key && builtIn.name === category.name
    ? translate(language, key)
    : category.name;
}
