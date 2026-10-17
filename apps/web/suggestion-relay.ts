import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  canRequestSuggestions,
  fetchOnlineSuggestions,
} from '../../packages/core/src/online-suggestions';
import { SEARCH_ENGINES } from '../../packages/core/src/search';

// Local Vite dev/preview only. Fixed providers, no arbitrary URL forwarding,
// persistence, request logging, cookies or response caching.
export function suggestionRelay(): Plugin {
  async function relay(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) {
    const url = new URL(req.url ?? '/', 'http://local.invalid');
    if (!url.pathname.startsWith('/__fff/suggestions/')) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const id = url.pathname.slice('/__fff/suggestions/'.length);
    const engine = SEARCH_ENGINES.find((engine) => engine.id === id);
    const query = url.searchParams.get('q') ?? '';
    if (req.method !== 'GET' || !engine || !canRequestSuggestions(query)) {
      res.statusCode = 400;
      res.end('[]');
      return;
    }
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.on('close', cancel);
    try {
      const values = await fetchOnlineSuggestions(
        engine.id,
        query,
        controller.signal,
      );
      if (!res.destroyed) res.end(JSON.stringify([query, values]));
    } catch {
      if (!res.destroyed) {
        res.statusCode = 502;
        res.end('[]');
      }
    } finally {
      res.off('close', cancel);
    }
  }
  return {
    name: 'fff-local-suggestion-relay',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void relay(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void relay(req, res, next);
      });
    },
  };
}
