import { favoriteCatalog, validateWebsiteUrl } from './favorite-catalog';
import {
  categorySites,
  isWebsiteLogo,
  orderedCategories,
  type NavigationPreferences,
  type WebsiteLogo,
} from './navigation';

export interface BrandIndexEntry {
  id: string;
  title: string;
}

const aliases: Readonly<Partial<Record<string, readonly string[]>>> = {
  bilibili: ['B站', '哔哩哔哩'],
  zhihu: ['知乎'],
  sinaweibo: ['微博', '新浪微博'],
  xiaohongshu: ['小红书', 'RedNote'],
  douban: ['豆瓣'],
  juejin: ['掘金', '稀土掘金'],
  wechat: ['微信', 'Weixin'],
  taobao: ['淘宝'],
  neteasecloudmusic: ['网易云', '网易云音乐'],
  baidu: ['百度'],
  alibabacloud: ['阿里云', 'Aliyun'],
  tencentcloud: ['腾讯云'],
  doubao: ['豆包'],
  qwen: ['通义', '通义千问', '千问'],
  zhipu: ['智谱', '清言', '智谱清言', 'ChatGLM'],
  kimi: ['月之暗面'],
  yuanbao: ['元宝', '腾讯元宝'],
  deepseek: ['深度求索', '深度搜索'],
};

function brandAliases(id: string): readonly string[] {
  return Object.hasOwn(aliases, id) ? (aliases[id] ?? []) : [];
}

export function matchesBrandQuery(
  entry: BrandIndexEntry,
  query: string,
): boolean {
  const term = query.trim().toLowerCase();
  return [entry.id, entry.title, ...brandAliases(entry.id)].some((text) =>
    text.toLowerCase().includes(term),
  );
}

const MULTI_PART_TLDS = new Set([
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'co.uk',
  'org.uk',
  'ac.uk',
  'co.jp',
  'ne.jp',
  'or.jp',
  'com.hk',
  'com.tw',
  'com.au',
  'co.kr',
]);

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
}

function domainParts(url: string): { stem: string; subdomain: string } {
  try {
    const parsed = new URL(validateWebsiteUrl(url));
    const host = parsed.hostname.toLowerCase().replace(/^www\./u, '');
    const parts = host.split('.').filter(Boolean);
    const lastTwo = `${parts.at(-2)}.${parts.at(-1)}`;
    const stemIndex =
      parts.length >= 3 && MULTI_PART_TLDS.has(lastTwo)
        ? parts.length - 3
        : Math.max(0, parts.length - 2);
    return {
      stem: normalizeToken(parts[stemIndex] ?? ''),
      subdomain: normalizeToken(parts[stemIndex - 1] ?? ''),
    };
  } catch {
    return { stem: '', subdomain: '' };
  }
}

export function matchBrandIcon(
  name: string,
  url: string,
  index: readonly BrandIndexEntry[],
): WebsiteLogo | null {
  if (!index.length) return null;
  const alias = name.trim().toLowerCase();
  const namedBrand = index.find((entry) =>
    brandAliases(entry.id).some((text) => text.toLowerCase() === alias),
  );
  if (namedBrand) return { type: 'brand', id: namedBrand.id };
  const { stem, subdomain } = domainParts(url);
  const normalizedName = normalizeToken(name);
  const candidates = [
    normalizedName,
    stem && subdomain ? stem + subdomain : '',
    stem && normalizedName && !normalizedName.startsWith(stem)
      ? stem + normalizedName
      : '',
    normalizedName.length < stem.length + 2 ? stem : '',
  ].filter(
    (candidate, position, list) =>
      list.indexOf(candidate) === position &&
      (candidate.length >= 2 ||
        (candidate.length === 1 &&
          candidate === stem &&
          stem === normalizedName)),
  );
  for (const candidate of candidates) {
    const exactId = index.find((entry) => entry.id.toLowerCase() === candidate);
    if (exactId) return { type: 'brand', id: exactId.id };
    const exactTitle = index.find(
      (entry) => normalizeToken(entry.title) === candidate,
    );
    if (exactTitle) return { type: 'brand', id: exactTitle.id };
  }
  return null;
}

export interface WebsiteIconMatchCandidate {
  siteId: string;
  name: string;
  url: string;
  categoryId: string;
  categoryName: string;
  logo: WebsiteLogo;
}

export interface WebsiteIconMatchPlan {
  matches: WebsiteIconMatchCandidate[];
  scannedUnsetCount: number;
  skippedCustomCount: number;
  unmatchedCount: number;
}

export interface PlanWebsiteIconMatchesOptions {
  categoryId?: string;
  siteId?: string;
  onlyUnset?: boolean;
}

export function isUnsetWebsiteLogo(
  logo: WebsiteLogo | null | undefined,
): boolean {
  if (!logo) return true;
  if (logo.type === 'default') return true;
  return !isWebsiteLogo(logo);
}

/** Pure local scan: matches existing sites against the built-in brand icon index. */
export function planWebsiteIconMatches(
  nav: NavigationPreferences,
  brandIndex: readonly BrandIndexEntry[],
  options: PlanWebsiteIconMatchesOptions = {},
): WebsiteIconMatchPlan {
  const onlyUnset = options.onlyUnset ?? true;
  const catalog = favoriteCatalog(nav);
  const categories = orderedCategories(
    nav.categoryOrder,
    catalog.categories,
  ).filter((cat) => !options.categoryId || cat.id === options.categoryId);

  const matches: WebsiteIconMatchCandidate[] = [];
  let scannedUnsetCount = 0;
  let skippedCustomCount = 0;
  let unmatchedCount = 0;

  for (const cat of categories) {
    const sites = categorySites(
      cat.id,
      nav.siteOrder[cat.id],
      catalog.sites,
    ).filter((site) => !options.siteId || site.id === options.siteId);

    for (const site of sites) {
      if (onlyUnset && !isUnsetWebsiteLogo(site.logo)) {
        skippedCustomCount++;
        continue;
      }
      scannedUnsetCount++;
      const logo = matchBrandIcon(site.name, site.url, brandIndex);
      if (logo) {
        matches.push({
          siteId: site.id,
          name: site.name,
          url: site.url,
          categoryId: cat.id,
          categoryName: cat.name,
          logo,
        });
      } else {
        unmatchedCount++;
      }
    }
  }

  return {
    matches,
    scannedUnsetCount,
    skippedCustomCount,
    unmatchedCount,
  };
}
