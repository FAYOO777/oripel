import { isAddressLikeInput, type SearchEngineId } from './search';

export type SuggestionTransport = 'direct' | 'same-origin';

export function canRequestSuggestions(query: string): boolean {
  const value = query.trim();
  return value.length > 0 && value.length <= 200 && !isAddressLikeInput(value);
}

// Observed browser suggestion endpoints, not guaranteed public APIs. Keep each
// provider separate; never substitute a different engine after a failure.
export function getSuggestionEndpoint(
  engine: SearchEngineId,
  query: string,
): string {
  const endpoints = {
    google: ['https://suggestqueries.google.com/complete/search', 'q'],
    bing: ['https://api.bing.com/osjson.aspx', 'query'],
    duckduckgo: ['https://duckduckgo.com/ac/', 'q'],
  } as const;
  const [endpoint, parameter] = endpoints[engine];
  const url = new URL(endpoint);
  url.searchParams.set(parameter, query.trim());
  if (engine === 'google') url.searchParams.set('client', 'firefox');
  if (engine === 'duckduckgo') url.searchParams.set('type', 'list');
  return url.href;
}

export function parseOnlineSuggestions(data: unknown): string[] {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  return [
    ...new Set(
      data[1]
        .filter(
          (value): value is string =>
            typeof value === 'string' &&
            value.trim().length > 0 &&
            value.length <= 200,
        )
        .map((value) => value.trim()),
    ),
  ].slice(0, 5);
}

export async function fetchOnlineSuggestions(
  engine: SearchEngineId,
  query: string,
  signal: AbortSignal,
  transport: SuggestionTransport = 'direct',
): Promise<string[]> {
  if (!canRequestSuggestions(query)) return [];
  const endpoint =
    transport === 'same-origin'
      ? `/__fff/suggestions/${engine}?q=${encodeURIComponent(query.trim())}`
      : getSuggestionEndpoint(engine, query);
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Suggestion service unavailable');
  const data: unknown = await response.json();
  return parseOnlineSuggestions(data);
}
