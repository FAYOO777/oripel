import { BOOKMARK_FOLDERS, FAVORITES } from './navigation';

export const SEARCH_ENGINES = [
  {
    id: 'google',
    name: 'Google',
    mark: 'G',
    endpoint: 'https://www.google.com/search',
  },
  {
    id: 'bing',
    name: 'Bing',
    mark: 'b',
    endpoint: 'https://www.bing.com/search',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    mark: 'D',
    endpoint: 'https://duckduckgo.com/',
  },
] as const;

export type SearchEngineId = (typeof SEARCH_ENGINES)[number]['id'];

// Recognize explicit web URLs and bare hostnames, while keeping phrases as searches.
const hostnamePattern =
  /^(?:localhost(?::\d+)?|(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?::\d+)?|\[[\da-f:]+\](?::\d+)?)(?:[/?#]\S*)?$/iu;

export function resolveDestination(
  input: string,
  engineId: SearchEngineId,
): string | null {
  const query = input.trim();
  if (!query) return null;

  const candidate = /^https?:\/\//i.test(query)
    ? query
    : hostnamePattern.test(query)
      ? `https://${query}`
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

  return getSearchUrl(query, engineId);
}

export function getSearchUrl(query: string, engineId: SearchEngineId): string {
  const engine =
    SEARCH_ENGINES.find(({ id }) => id === engineId) ?? SEARCH_ENGINES[0];
  const url = new URL(engine.endpoint);
  url.searchParams.set('q', query);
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
  simulated: boolean;
  items: SearchSuggestion[];
}

export function getSearchSuggestions(input: string): SearchSuggestionGroup[] {
  const query = input.trim();
  if (!query) return [];
  const terms = query.normalize('NFKC').toLocaleLowerCase().split(/\s+/u);
  const matches = (...fields: string[]) => {
    const text = fields.join(' ').normalize('NFKC').toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  };
  const domain = (url: string) => new URL(url).hostname;

  const groups: SearchSuggestionGroup[] = [
    {
      id: 'online',
      label: '在线搜索建议',
      simulated: true,
      // Local prototype suggestions; no request to an online provider is made.
      items: [query, `${query} 官网`, `${query} 教程`].map((value, index) => ({
        id: `online-${index}`,
        label: value,
        detail: '',
        kind: 'search',
        value,
      })),
    },
    {
      id: 'favorites',
      label: '常用网站',
      simulated: false,
      items: FAVORITES.filter((site) => matches(site.name, site.url)).map(
        (site) => ({
          id: `favorite-${site.url}`,
          label: site.name,
          detail: domain(site.url),
          kind: 'favorite',
          value: site.url,
        }),
      ),
    },
    {
      id: 'bookmarks',
      label: '书签',
      simulated: false,
      items: BOOKMARK_FOLDERS.flatMap((folder) =>
        folder.links
          .filter((site) => matches(site.name, site.url, folder.name))
          .map((site) => ({
            id: `bookmark-${folder.id}-${site.url}`,
            label: site.name,
            detail: `${folder.name} · ${domain(site.url)}`,
            kind: 'bookmark',
            value: site.url,
          })),
      ),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}
