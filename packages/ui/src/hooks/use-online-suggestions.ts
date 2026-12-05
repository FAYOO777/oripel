import { useEffect, useState } from 'react';
import {
  canRequestSuggestions,
  fetchOnlineSuggestions,
  supportsOnlineSuggestions,
  type SuggestionTransport,
} from '@oripel/core/online-suggestions';
import type { SearchEngineId } from '@oripel/core/search';

const EMPTY: string[] = [];

export function useOnlineSuggestions(
  query: string,
  engine: SearchEngineId,
  enabled: boolean,
  active: boolean,
  transport: SuggestionTransport,
) {
  enabled = enabled && supportsOnlineSuggestions(engine);
  const key = `${engine}:${query.trim()}`;
  const [result, setResult] = useState<{
    enabled: boolean;
    key: string;
    items: string[];
  }>({
    enabled,
    key: '',
    items: [],
  });
  // A privacy toggle starts a new session, even for the same engine/query.
  // Clear completed results as well as cancelling pending work in effect cleanup.
  if (result.enabled !== enabled) setResult({ enabled, key: '', items: [] });
  useEffect(() => {
    if (!enabled || !active || !canRequestSuggestions(query)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchOnlineSuggestions(engine, query, controller.signal, transport)
        .then((items) => {
          if (!controller.signal.aborted) setResult({ enabled, key, items });
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setResult({ enabled, key, items: [] });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, engine, enabled, active, transport, key]);
  return enabled &&
    result.enabled === enabled &&
    canRequestSuggestions(query) &&
    result.key === key
    ? result.items
    : EMPTY;
}
