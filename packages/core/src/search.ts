import { FAVORITES, type Website } from './navigation';
import { bookmarkLinks, canOpenBookmark, type BookmarkNode } from './bookmarks';

export const SEARCH_ENGINES = [
  {
    id: 'google',
    name: 'Google',
    endpoint: 'https://www.google.com/search',
    param: 'q',
  },
  {
    id: 'bing',
    name: 'Bing',
    endpoint: 'https://www.bing.com/search',
    param: 'q',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    endpoint: 'https://duckduckgo.com/',
    param: 'q',
  },
  {
    id: 'baidu',
    name: '百度',
    endpoint: 'https://www.baidu.com/s',
    param: 'wd',
  },
  {
    id: 'brave',
    name: 'Brave Search',
    endpoint: 'https://search.brave.com/search',
    param: 'q',
  },
  {
    id: 'yandex',
    name: 'Yandex',
    endpoint: 'https://yandex.com/search/',
    param: 'text',
  },
  {
    id: 'kagi',
    name: 'Kagi',
    endpoint: 'https://kagi.com/search',
    param: 'q',
  },
  {
    id: 'sogou',
    name: '搜狗',
    endpoint: 'https://www.sogou.com/web',
    param: 'query',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    endpoint: 'https://www.perplexity.ai/search',
    param: 'q',
  },
  {
    id: 'github',
    name: 'GitHub',
    endpoint: 'https://github.com/search',
    param: 'q',
  },
  {
    id: 'bilibili',
    name: 'Bilibili',
    endpoint: 'https://search.bilibili.com/all',
    param: 'keyword',
  },
  {
    id: 'zhihu',
    name: '知乎',
    endpoint: 'https://www.zhihu.com/search',
    param: 'q',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    endpoint: 'https://www.youtube.com/results',
    param: 'search_query',
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    endpoint: 'https://zh.wikipedia.org/w/index.php',
    param: 'search',
  },
] as const;

type BuiltinSearchEngine = (typeof SEARCH_ENGINES)[number];
export type BuiltinSearchEngineId = BuiltinSearchEngine['id'];
export type CustomSearchEngineId = `custom:${string}`;
export type SearchEngineId = BuiltinSearchEngineId | CustomSearchEngineId;

export interface CustomSearchEngine {
  id: CustomSearchEngineId;
  name: string;
  urlTemplate: string;
}

export const MAX_CUSTOM_SEARCH_ENGINES = 30;
export const MAX_SEARCH_ENGINE_NAME_LENGTH = 40;
export const MAX_SEARCH_URL_TEMPLATE_LENGTH = 2048;

export function isCustomSearchEngineId(
  id: unknown,
): id is CustomSearchEngineId {
  return typeof id === 'string' && /^custom:[a-zA-Z\d_-]{1,80}$/u.test(id);
}

export function isSearchEngineName(name: string): boolean {
  let length = 0;
  for (const character of name) {
    if (++length > MAX_SEARCH_ENGINE_NAME_LENGTH || /\p{Cc}/u.test(character))
      return false;
  }
  return Boolean(name.trim());
}

export function isSearchUrlTemplate(template: string): boolean {
  if (
    template.length > MAX_SEARCH_URL_TEMPLATE_LENGTH ||
    !template.includes('%s') ||
    !/^https?:\/\/[^/?#]/iu.test(template) ||
    /[\s\\\p{Cc}]/u.test(template)
  )
    return false;
  try {
    const url = new URL(template);
    // A search term may vary the path, query, or fragment of a fixed host.
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isCustomSearchEngine(
  value: unknown,
): value is CustomSearchEngine {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { id, name, urlTemplate } = value as Record<string, unknown>;
  return (
    isCustomSearchEngineId(id) &&
    typeof name === 'string' &&
    isSearchEngineName(name) &&
    typeof urlTemplate === 'string' &&
    isSearchUrlTemplate(urlTemplate)
  );
}

export function parseCustomSearchEngines(value: unknown): CustomSearchEngine[] {
  if (!Array.isArray(value)) return [];
  const engines = new Map<CustomSearchEngineId, CustomSearchEngine>();
  for (const item of value) {
    if (isCustomSearchEngine(item) && !engines.has(item.id)) {
      engines.set(item.id, item);
      if (engines.size === MAX_CUSTOM_SEARCH_ENGINES) break;
    }
  }
  return [...engines.values()];
}

export function findSearchEngine(
  id: unknown,
  custom: readonly CustomSearchEngine[] = [],
): BuiltinSearchEngine | CustomSearchEngine | undefined {
  return isCustomSearchEngineId(id)
    ? custom.find((engine) => engine.id === id)
    : SEARCH_ENGINES.find((engine) => engine.id === id);
}

// Recognize explicit web URLs and bare hostnames, while keeping phrases as searches.
const hostnamePattern =
  /^(?:localhost(?::\d+)?|[\p{L}\p{N}-]+:\d+|(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?::\d+)?|\[[\da-f:]+\](?::\d+)?)(?:[/?#]\S*)?$/iu;

export function resolveDestination(
  input: string,
  engineId: SearchEngineId,
  customEngines?: readonly CustomSearchEngine[],
): string | null {
  const query = input.trim();
  if (!query) return null;

  const candidate = /^https?:\/\//i.test(query)
    ? query
    : hostnamePattern.test(query)
      ? `https://${query}`
      : /^[a-f\d]*:[a-f\d:]+$/i.test(query) &&
          (query.match(/:/g)?.length ?? 0) >= 2
        ? `https://[${query}]/`
        : null;

  if (candidate) {
    try {
      const url = new URL(candidate);
      if (url.hostname && ['http:', 'https:'].includes(url.protocol))
        return url.href;
    } catch {
      // Malformed URLs remain searchable text.
    }
  }

  return getSearchUrl(query, engineId, customEngines);
}

export function getSearchUrl(
  query: string,
  engineId: SearchEngineId,
  customEngines?: readonly CustomSearchEngine[],
): string {
  const selected = findSearchEngine(engineId, customEngines);
  if (
    selected &&
    'urlTemplate' in selected &&
    isSearchUrlTemplate(selected.urlTemplate)
  ) {
    const encoded = encodeURIComponent(
      query.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'),
    );
    return selected.urlTemplate.replaceAll('%s', encoded);
  }
  const engine =
    selected && 'endpoint' in selected ? selected : SEARCH_ENGINES[0];
  const url = new URL(engine.endpoint);
  url.searchParams.set(engine.param ?? 'q', query);
  return url.href;
}

export interface SearchSuggestion {
  id: string;
  label: string;
  detail: string;
  kind: 'search' | 'favorite' | 'bookmark';
  value: string;
}

export interface SearchSuggestionGroup {
  id: 'online' | 'favorites' | 'bookmarks';
  label: string;
  items: SearchSuggestion[];
}

interface LegacySearchFolder {
  id: string;
  name: string;
  links: readonly Pick<Website, 'name' | 'url'>[];
  children?: readonly LegacySearchFolder[];
}

export interface LocalSearchData {
  favorites: readonly Pick<Website, 'name' | 'url'>[];
  bookmarks: readonly (BookmarkNode | LegacySearchFolder)[];
}

// URL preserves paths, query parameters, hashes and scheme; only standard URL
// parsing (host case, default port, empty root path) is used for display deduplication.
export function normalizeResultUrl(value: string): string {
  try {
    return new URL(value).href;
  } catch {
    return value.trim();
  }
}

// Display only: keep stored targets, matching, ranking and URL identity intact.
export function formatResultUrl(value: string): string {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return value;
    // URL.port omits explicit default ports, which still belong in the display.
    const port =
      value
        .trim()
        .match(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*:(\d+)(?:[/?#]|$)/iu)?.[1] ??
      url.port;
    const host =
      url.hostname.replace(/^www\./iu, '') + (port ? `:${port}` : '');
    const path = url.pathname === '/' ? '' : url.pathname;
    return `${host}${path}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}

export function getSearchSuggestions(
  input: string,
  data: LocalSearchData = { favorites: FAVORITES, bookmarks: [] },
): SearchSuggestionGroup[] {
  const query = input.trim().normalize('NFKC').toLowerCase();
  if (!query) return [];
  function rank(site: Pick<Website, 'name' | 'url'>) {
    const name = site.name.normalize('NFKC').toLowerCase();
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
    if (site.url.toLowerCase().includes(query)) return 3;
    return -1;
  }
  const seen = new Set<string>();
  const unique = (item: SearchSuggestion) => {
    const key = normalizeResultUrl(item.value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const favorites = data.favorites
    .map((site) => ({ site, rank: rank(site) }))
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map(({ site }): SearchSuggestion => ({
      id: `favorite-${site.url}`,
      label: site.name,
      detail: formatResultUrl(site.url),
      kind: 'favorite',
      value: site.url,
    }))
    .filter(unique);
  // Accept the previous pure-data fixture format, but never load sample data
  // by default. Native nodes use browser IDs, independent of URL or location.
  const legacy = data.bookmarks.filter(
    (node): node is LegacySearchFolder => !('kind' in node),
  );
  const folders = (
    nodes: readonly LegacySearchFolder[],
  ): LegacySearchFolder[] =>
    nodes.flatMap((folder) => [folder, ...folders(folder.children ?? [])]);
  const native = data.bookmarks.filter(
    (node): node is BookmarkNode => 'kind' in node,
  );
  const entries = [
    ...bookmarkLinks(native).map((site) => ({
      site,
      id: `bookmark-${site.id}`,
    })),
    ...folders(legacy).flatMap((folder) =>
      folder.links.map((site, index) => ({
        site,
        id: `bookmark-${folder.id}-link-${index}`,
      })),
    ),
  ];
  const bookmarks = entries
    .filter(({ site }) => canOpenBookmark(site.url))
    .map(({ site, id }) => ({ site, id, rank: rank(site) }))
    .filter((match) => match.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map(({ site, id }): SearchSuggestion => ({
      id,
      label: site.name,
      detail: formatResultUrl(site.url),
      kind: 'bookmark',
      value: site.url,
    }))
    .filter(unique);
  return [
    { id: 'favorites', label: '常用网站', items: favorites },
    { id: 'bookmarks', label: '书签', items: bookmarks },
  ].filter((group): group is SearchSuggestionGroup => group.items.length > 0);
}

// Conservative privacy gate, separate from navigation: incomplete addresses should
// not leave the device either. Bare project names cannot reliably be classified.
export function isAddressLikeInput(input: string): boolean {
  const value = input.trim();
  if (!value) return false;
  return (
    // h/ht remain ambiguous keywords; protect from the first clear HTTP prefix.
    /^(?:[a-z][a-z\d+.-]*:|htt(?:ps?)?(?::|\/|$))/iu.test(value) ||
    // A bare valid first octet may become IPv4 after the next keystroke.
    // Longer numbers, values >255 and numeric phrases remain searchable online.
    (/^\d{1,3}$/u.test(value) && Number(value) <= 255) ||
    /^(?:localhost|127)(?:[.:/]|$)/iu.test(value) ||
    /^\d{1,3}\.(?:\d{0,3}\.?){0,3}(?:[:/?#]\S*)?$/u.test(value) ||
    /^\[?[a-f\d]*:[a-f\d:]*\]?(?::\d*)?(?:[/?#]\S*)?$/iu.test(value) ||
    (!/\s/u.test(value) &&
      (/^(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]*(?::\d*)?(?:[/?#]\S*)?$/iu.test(
        value,
      ) ||
        /^[\p{L}\p{N}-]+(?::\d*|[/?#]\S*)$/iu.test(value) ||
        /^(?:\\\\|\/|www\.)/iu.test(value)))
  );
}
