import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

export const DEEPSEEK_DEV_RELAY_PATH = '/__oripel/dev-deepseek';
export const DEEPSEEK_UPSTREAM_ENDPOINT =
  'https://api.deepseek.com/chat/completions';
const MAX_BODY_BYTES = 256 * 1024;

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

export function createDeepseekDevRelay(fetchImpl: typeof fetch = fetch) {
  return async function relay(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) {
    const url = new URL(req.url ?? '/', 'http://local.invalid');
    if (url.pathname !== DEEPSEEK_DEV_RELAY_PATH) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Allow', 'POST');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }
    let body: Buffer;
    try {
      body = await readBody(req);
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
      const upstream = await fetchImpl(DEEPSEEK_UPSTREAM_ENDPOINT, {
        method: 'POST',
        headers,
        body: new Uint8Array(body),
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(90_000),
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
export function deepseekDevRelay(): Plugin {
  const relay = createDeepseekDevRelay();
  return {
    name: 'oripel-dev-deepseek-relay',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void relay(req, res, next);
      });
    },
  };
}
