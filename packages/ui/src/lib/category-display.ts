import { categoryDisplayName } from '@oripel/core/favorite-catalog';
import { type AppLanguage } from '@oripel/core/i18n';
import { FAVORITE_CATEGORIES } from '@oripel/core/navigation';

export { categoryDisplayName };

// Older Pel snapshots have names only. Prefer the actual category when known.
export function previewCategoryName(
  name: string,
  language: AppLanguage,
  categories: readonly { id: string; name: string }[] = FAVORITE_CATEGORIES,
) {
  return name
    .split(' → ')
    .map((part) => {
      const category = categories.find((c) => c.name === part);
      return categoryDisplayName(category ?? { id: '', name: part }, language);
    })
    .join(' → ');
}
