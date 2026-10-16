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

  const engine =
    SEARCH_ENGINES.find(({ id }) => id === engineId) ?? SEARCH_ENGINES[0];
  const url = new URL(engine.endpoint);
  url.searchParams.set('q', query);
  return url.href;
}
