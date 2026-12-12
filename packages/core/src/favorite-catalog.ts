import { translate, type AppLanguage, type MessageKey } from './i18n';
import {
  FAVORITE_CATEGORIES,
  FAVORITES,
  categorySites,
  orderedCategories,
  isWebsiteLogo,
  type FavoriteCatalog,
  type FavoriteWebsite,
  type NavigationPreferences,
  type WebsiteLogo,
} from './navigation';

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
  if (category.name === translate('zh-CN', 'category.imported'))
    return translate(language, 'category.imported');
  if (!Object.hasOwn(labels, category.id)) return category.name;
  const key = labels[category.id];
  return key && translate('zh-CN', key) === category.name
    ? translate(language, key)
    : category.name;
}

export function favoriteCatalog(
  navigation: NavigationPreferences,
): FavoriteCatalog {
  return (
    navigation.catalog ?? { categories: FAVORITE_CATEGORIES, sites: FAVORITES }
  );
}

// Preferences without a saved catalog use the current starter sites.
export function parseFavoriteCatalog(
  value: unknown,
): FavoriteCatalog | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.categories) || !Array.isArray(record.sites))
    return undefined;
  const categories: FavoriteCatalog['categories'] = [];
  const sites: FavoriteWebsite[] = [];
  const used = new Set<string>();
  const unique = (value: unknown, fallback: string) => {
    let id =
      typeof value === 'string' && value && value !== 'all' ? value : fallback;
    while (used.has(id)) id += '-copy';
    used.add(id);
    return id;
  };
  for (const [index, item] of record.categories.entries()) {
    if (!item || typeof item !== 'object' || typeof item.name !== 'string')
      continue;
    categories.push({
      ...item,
      id: unique(item.id, `legacy-category-${index}`),
      name:
        item.name === '全部'
          ? translate('zh-CN', 'category.imported')
          : item.name,
      order: Number.isFinite(item.order) ? item.order : index,
    });
  }
  used.clear();
  for (const [index, item] of record.sites.entries()) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.url !== 'string' ||
      !item.url
    )
      continue;
    const name =
      typeof item.name === 'string' && item.name ? item.name : item.url;
    let category =
      typeof item.category === 'string' && item.category !== 'all'
        ? item.category
        : 'legacy-import';
    if (!categories.some(({ id }) => id === category)) {
      if (!category) category = 'legacy-import';
      categories.push({
        id: category,
        name: translate('zh-CN', 'category.imported'),
        order: categories.length,
      });
    }
    sites.push({
      ...item,
      id: unique(item.id, `legacy-site-${index}`),
      name,
      url: item.url,
      category,
      order: Number.isFinite(item.order) ? item.order : index,
      mark: typeof item.mark === 'string' ? item.mark : Array.from(name)[0]!,
      tone: ['neutral', 'violet', 'red', 'blue'].includes(item.tone)
        ? item.tone
        : 'neutral',
      ...(typeof item.icon === 'string' ? { icon: item.icon } : {}),
    });
  }
  return { ...record, categories, sites };
}

export function isReservedCategoryName(name: string): boolean {
  return /^(?:全部|all)$/iu.test(name.trim());
}

export class ReservedCategoryNameError extends Error {
  constructor(language: AppLanguage = 'zh-CN') {
    super(translate(language, 'sites.categoryReserved'));
  }
}

function categoryName(
  input: string,
  catalog: FavoriteCatalog,
  except?: string,
) {
  const name = input.trim();
  if (!name || name.length > 80)
    throw new Error('分类名称需要为 1–80 个字符。');
  if (isReservedCategoryName(name)) throw new ReservedCategoryNameError();
  if (catalog.categories.some((c) => c.id !== except && c.name === name))
    throw new Error('已有同名分类，请换一个名称。');
  return name;
}

export function addCategory(
  nav: NavigationPreferences,
  id: string,
  input: string,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  if (!id || id === 'all' || catalog.categories.some((c) => c.id === id))
    throw new Error('分类标识无效。');
  const name = categoryName(input, catalog);
  return {
    ...nav,
    categoryOrder: [
      ...new Set([
        ...orderedCategories(nav.categoryOrder, catalog.categories).map(
          (c) => c.id,
        ),
        ...nav.categoryOrder,
        id,
      ]),
    ],
    catalog: {
      ...catalog,
      categories: [
        ...catalog.categories,
        { id, name, order: catalog.categories.length },
      ],
    },
  };
}

export function renameCategory(
  nav: NavigationPreferences,
  id: string,
  input: string,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  if (!catalog.categories.some((c) => c.id === id))
    throw new Error('该分类已不存在，请重新选择。');
  const name = categoryName(input, catalog, id);
  return {
    ...nav,
    catalog: {
      ...catalog,
      categories: catalog.categories.map((c) =>
        c.id === id ? { ...c, name } : c,
      ),
    },
  };
}

export function deleteCategory(
  nav: NavigationPreferences,
  id: string,
): NavigationPreferences {
  return removeCategories(nav, favoriteCatalog(nav), new Set([id]));
}

function removeCategories(
  nav: NavigationPreferences,
  catalog: FavoriteCatalog,
  ids: ReadonlySet<string>,
): NavigationPreferences {
  if (catalog.sites.some((s) => ids.has(s.category)))
    throw new Error('请先将该分类的网站移动到其他分类，再删除分类。');
  const siteOrder = { ...nav.siteOrder };
  for (const id of ids) delete siteOrder[id];
  return {
    ...nav,
    categoryOrder: nav.categoryOrder.filter((key) => !ids.has(key)),
    siteOrder,
    catalog: {
      ...catalog,
      categories: catalog.categories.filter((c) => !ids.has(c.id)),
    },
  };
}

function selectedCategories(
  catalog: FavoriteCatalog,
  requested: readonly string[],
) {
  const ids = new Set(requested);
  if (
    !ids.size ||
    [...ids].some((id) => !catalog.categories.some((c) => c.id === id))
  )
    throw new Error('所选分类已变化，请重新选择。');
  return ids;
}

export function deleteCategories(
  nav: NavigationPreferences,
  requested: readonly string[],
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  return removeCategories(nav, catalog, selectedCategories(catalog, requested));
}

export function validateWebsiteUrl(input: string): string {
  const value = input.trim();
  const candidate = /^https?:\/\//iu.test(value)
    ? value
    : /^(?:localhost(?::\d+)?|[\p{L}\p{N}-]+:\d+|(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?::\d+)?|\[[\da-f:]+\](?::\d+)?)(?:[/?#]\S*)?$/iu.test(
          value,
        )
      ? `https://${value}`
      : '';
  try {
    const url = new URL(candidate);
    if (
      url.hostname &&
      ['http:', 'https:'].includes(url.protocol) &&
      !/\s/u.test(value)
    )
      return candidate;
  } catch {
    /* Report a validation error without rewriting a valid target. */
  }
  throw new Error(
    '请输入有效的 HTTP 或 HTTPS 网址，例如 https://example.com/docs。',
  );
}

type WebsiteFields = Pick<
  FavoriteWebsite,
  'name' | 'url' | 'category' | 'logo'
>;
function websiteFields(
  input: WebsiteFields,
  catalog: FavoriteCatalog,
  previous?: FavoriteWebsite,
): WebsiteFields {
  const name = input.name.trim();
  if (!name || name.length > 120)
    throw new Error('网站名称需要为 1–120 个字符。');
  if (!catalog.categories.some((c) => c.id === input.category))
    throw new Error('请选择一个现有分类。');
  if (
    input.logo !== undefined &&
    input.logo !== null &&
    !isWebsiteLogo(input.logo)
  )
    throw new Error('请选择有效的网站图标。');
  return {
    name,
    category: input.category,
    ...(input.logo !== undefined ? { logo: input.logo } : {}),
    url:
      previous?.url === input.url
        ? previous.url
        : validateWebsiteUrl(input.url),
  };
}

function ordered(
  nav: NavigationPreferences,
  category: string,
  catalog = favoriteCatalog(nav),
) {
  return categorySites(category, nav.siteOrder[category], catalog.sites).map(
    (s) => s.id,
  );
}
function saveOrder(
  nav: NavigationPreferences,
  catalog: FavoriteCatalog,
  category: string,
  ids: string[],
): NavigationPreferences {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return {
    ...nav,
    siteOrder: { ...nav.siteOrder, [category]: ids },
    catalog: {
      ...catalog,
      sites: catalog.sites.map((s) =>
        s.category === category
          ? { ...s, order: rank.get(s.id) ?? s.order }
          : s,
      ),
    },
  };
}

export function addWebsite(
  nav: NavigationPreferences,
  id: string,
  input: WebsiteFields,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  if (!id || catalog.sites.some((s) => s.id === id))
    throw new Error('网站标识无效。');
  const fields = websiteFields(input, catalog);
  const site: FavoriteWebsite = {
    ...fields,
    id,
    order: 0,
    mark: Array.from(fields.name)[0]!,
    tone: 'neutral',
  };
  return saveOrder(
    nav,
    { ...catalog, sites: [...catalog.sites, site] },
    fields.category,
    [...ordered(nav, fields.category), id],
  );
}

export function editWebsite(
  nav: NavigationPreferences,
  id: string,
  input: WebsiteFields,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  const previous = catalog.sites.find((s) => s.id === id);
  if (!previous) throw new Error('该网站已不存在，请重新选择。');
  const fields = websiteFields(input, catalog, previous);
  const next = {
    ...catalog,
    sites: catalog.sites.map((s) =>
      s.id === id ? { ...s, ...fields, icon: s.icon ?? s.name } : s,
    ),
  };
  if (previous.category === fields.category)
    return {
      ...nav,
      catalog: next,
      // Materialize legacy URL-based ranks before an edited URL stops matching them.
      siteOrder: {
        ...nav.siteOrder,
        [fields.category]: ordered(nav, fields.category, catalog),
      },
    };
  const source = saveOrder(
    nav,
    next,
    previous.category,
    ordered(nav, previous.category).filter((key) => key !== id),
  );
  return saveOrder(source, source.catalog!, fields.category, [
    ...ordered(nav, fields.category).filter((key) => key !== id),
    id,
  ]);
}

export function deleteWebsite(
  nav: NavigationPreferences,
  id: string,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  const site = catalog.sites.find((s) => s.id === id);
  if (!site) return nav;
  return saveOrder(
    nav,
    { ...catalog, sites: catalog.sites.filter((s) => s.id !== id) },
    site.category,
    ordered(nav, site.category).filter((key) => key !== id),
  );
}

export function reorderWebsites(
  nav: NavigationPreferences,
  category: string,
  requested: string[],
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  const current = ordered(nav, category);
  // Merge a drag with fresh data: preserve concurrent additions, never resurrect deletions.
  const ids = [
    ...new Set([...requested.filter((id) => current.includes(id)), ...current]),
  ];
  return saveOrder(nav, catalog, category, ids);
}

// Move the original records, including legacy icon and unknown fields.
function appendWebsites(
  nav: NavigationPreferences,
  catalog: FavoriteCatalog,
  target: string,
  ids: string[],
): NavigationPreferences {
  const moved = new Set(ids);
  return saveOrder(
    nav,
    {
      ...catalog,
      sites: catalog.sites.map((site) =>
        moved.has(site.id) ? { ...site, category: target } : site,
      ),
    },
    target,
    [...ordered(nav, target, catalog), ...ids],
  );
}

export function editWebsitesInCategory(
  nav: NavigationPreferences,
  source: string,
  requested: readonly string[],
  target?: string,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  const selected = new Set(requested);
  const sourceOrder = ordered(nav, source, catalog);
  const ids = sourceOrder.filter((id) => selected.has(id));
  if (!ids.length || ids.length !== selected.size)
    throw new Error('所选网站已变化，请重新选择。');
  if (
    target !== undefined &&
    (target === source || !catalog.categories.some((c) => c.id === target))
  )
    throw new Error('请选择另一个现有分类。');
  const next =
    target === undefined
      ? {
          ...nav,
          catalog: {
            ...catalog,
            sites: catalog.sites.filter((site) => !selected.has(site.id)),
          },
        }
      : appendWebsites(nav, catalog, target, ids);
  return saveOrder(
    next,
    next.catalog!,
    source,
    sourceOrder.filter((id) => !selected.has(id)),
  );
}

export function mergeCategories(
  nav: NavigationPreferences,
  requested: readonly string[],
  target: string,
  expectedSiteCount: number,
): NavigationPreferences {
  const catalog = favoriteCatalog(nav);
  const sources = selectedCategories(catalog, requested);
  if (sources.has(target) || !catalog.categories.some((c) => c.id === target))
    throw new Error('请选择要保留的其他现有分类。');
  const ids = orderedCategories(nav.categoryOrder, catalog.categories)
    .filter((category) => sources.has(category.id))
    .flatMap((category) => ordered(nav, category.id, catalog));
  if (ids.length !== expectedSiteCount)
    throw new Error('迁移网站数量已变化，请核对后确认。');
  const next = ids.length ? appendWebsites(nav, catalog, target, ids) : nav;
  return removeCategories(next, favoriteCatalog(next), sources);
}

export interface WebsiteIconMatchUpdate {
  siteId: string;
  logo: WebsiteLogo;
}

/** Atomically applies matched brand logos to existing sites without changing order or other fields. */
export function applyWebsiteIconMatches(
  nav: NavigationPreferences,
  matches: readonly WebsiteIconMatchUpdate[],
): NavigationPreferences {
  if (!matches.length) return nav;
  const byId = new Map<string, WebsiteLogo>();
  for (const item of matches) {
    if (!item.siteId || !isWebsiteLogo(item.logo)) {
      throw new Error('网站图标匹配数据无效。');
    }
    byId.set(item.siteId, item.logo);
  }
  if (!byId.size) return nav;
  const catalog = favoriteCatalog(nav);
  let changed = false;
  const sites = catalog.sites.map((site) => {
    const logo = byId.get(site.id);
    if (!logo) return site;
    changed = true;
    return { ...site, logo };
  });
  if (!changed) return nav;
  return {
    ...nav,
    catalog: {
      ...catalog,
      sites,
    },
  };
}
