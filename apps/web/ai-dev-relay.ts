import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  AI_PROVIDER_IDS,
  AI_PROVIDERS,
  usesAiBaseUrl,
} from '@oripel/core/ai-providers';
import { devAiRoutes } from './src/dev-ai-routes';

// A locally compressed 1280px image can exceed the text-only request budget.
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const routes = new Map<string, { url: string; method: 'GET' | 'POST' }>(
  AI_PROVIDER_IDS.filter((provider) => !usesAiBaseUrl(provider)).flatMap(
    (provider) => {
      const local = devAiRoutes(provider);
      const upstream = AI_PROVIDERS[provider];
      return [
        [local.chatEndpoint, { url: upstream.chatEndpoint, method: 'POST' }],
        [local.modelsEndpoint, { url: upstream.modelsEndpoint, method: 'GET' }],
      ] as const;
    },
  ),
);

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf =
      typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export function createAiDevRelay(fetchImpl: typeof fetch = fetch) {
  return async function relay(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) {
    const url = new URL(req.url ?? '/', 'http://local.invalid');
    const route = routes.get(url.pathname);
    if (!route) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== route.method) {
      res.statusCode = 405;
      res.setHeader('Allow', route.method);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }
    let body: Buffer | undefined;
    try {
      if (route.method === 'POST') body = await readBody(req);
    } catch {
      if (!res.destroyed) {
        res.statusCode = 413;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Payload Too Large' }));
      }
      return;
    }
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.on('close', cancel);
    try {
      const headers: Record<string, string> = {};
      if (typeof req.headers['content-type'] === 'string')
        headers['Content-Type'] = req.headers['content-type'];
      if (typeof req.headers.authorization === 'string')
        headers.Authorization = req.headers.authorization;
      if (typeof req.headers['x-opencode-session'] === 'string')
        headers['x-opencode-session'] = req.headers['x-opencode-session'];
      for (const header of ['http-referer', 'x-title']) {
        const value = req.headers[header];
        if (typeof value === 'string') headers[header] = value;
      }
      const upstream = await fetchImpl(route.url, {
        method: route.method,
        headers,
        ...(body ? { body: new Uint8Array(body) } : {}),
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(route.method === 'GET' ? 15_000 : 90_000),
        ]),
      });
      if (!res.destroyed) {
        res.statusCode = upstream.status;
        res.setHeader(
          'Content-Type',
          upstream.headers.get('content-type') ??
            'application/json; charset=utf-8',
        );
        if (upstream.body)
          await pipeline(
            Readable.fromWeb(upstream.body as ReadableStream<Uint8Array>),
            res,
          );
        else res.end();
      }
    } catch {
      if (res.headersSent) res.destroy();
      else if (!res.destroyed) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Bad Gateway' }));
      }
    } finally {
      res.off('close', cancel);
    }
  };
}

// Local Vite dev only: never mounted on preview or included in production builds.
export function aiDevRelay(): Plugin {
  const relay = createAiDevRelay();
  return {
    name: 'oripel-dev-ai-relay',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void relay(req, res, next);
      });
    },
  };
}
