import { useEffect, useState } from 'react';
import {
  canRequestSuggestions,
  fetchOnlineSuggestions,
  type SuggestionTransport,
} from '@fff/core/online-suggestions';
import type { SearchEngineId } from '@fff/core/search';

const EMPTY: string[] = [];

export function useOnlineSuggestions(
  query: string,
  engine: SearchEngineId,
  enabled: boolean,
  active: boolean,
  transport: SuggestionTransport,
) {
  const key = `${engine}:${query.trim()}`;
  const [result, setResult] = useState<{ key: string; items: string[] }>({
    key: '',
    items: [],
  });
  useEffect(() => {
    if (!enabled || !active || !canRequestSuggestions(query)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchOnlineSuggestions(engine, query, controller.signal, transport)
        .then((items) => {
          if (!controller.signal.aborted) setResult({ key, items });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ key, items: [] });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, engine, enabled, active, transport, key]);
  return enabled && canRequestSuggestions(query) && result.key === key
    ? result.items
    : EMPTY;
}
