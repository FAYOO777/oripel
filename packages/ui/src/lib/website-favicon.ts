import { createContext } from 'react';
import {
  prepareWebsiteIcon,
  WEBSITE_ICON_LIMITS,
} from '@oripel/core/website-icons';

export const WebsiteIconPermission = createContext<
  (origin: URL) => Promise<boolean>
>(async () => true);

async function read(
  url: URL,
  maxBytes: number,
  signal: AbortSignal,
  allowPrefix = false,
): Promise<{ bytes: Blob; type: string; finalUrl: URL }> {
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    redirect: 'follow',
    referrerPolicy: 'no-referrer',
  });
  const finalUrl = URL.parse(response.url);
  if (
    !response.ok ||
    !response.body ||
    !finalUrl ||
    (finalUrl.protocol !== 'http:' && finalUrl.protocol !== 'https:') ||
    finalUrl.username ||
    finalUrl.password
  )
    throw new Error();
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - size) {
        if (!allowPrefix) throw new Error();
        chunks.push(new Uint8Array(value.subarray(0, maxBytes - size)));
        break;
      }
      size += value.byteLength;
      chunks.push(new Uint8Array(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return {
    bytes: new Blob(chunks),
    finalUrl,
    type: response.headers.get('content-type')?.split(';')[0]?.trim() ?? '',
  };
}

async function iconAt(url: URL, signal: AbortSignal) {
  const { bytes, type } = await read(url, WEBSITE_ICON_LIMITS.bytes, signal);
  const signature = new Uint8Array(await bytes.slice(0, 12).arrayBuffer());
  const mime =
    signature[0] === 137
      ? 'image/png'
      : signature[0] === 255 && signature[1] === 216
        ? 'image/jpeg'
        : signature[0] === 0 &&
            signature[1] === 0 &&
            signature[2] === 1 &&
            signature[3] === 0
          ? 'image/x-icon'
          : String.fromCharCode(...signature.slice(8, 12)) === 'WEBP'
            ? 'image/webp'
            : type;
  return prepareWebsiteIcon(new File([bytes], 'favicon', { type: mime }), true);
}

export async function fetchWebsiteFavicon(
  origin: URL,
  signal: AbortSignal,
): Promise<Blob> {
  try {
    return await iconAt(new URL('/favicon.ico', origin), signal);
  } catch {
    signal.throwIfAborted();
  }
  const homepage = new URL('/', origin);
  const { bytes, type, finalUrl } = await read(
    homepage,
    1024 * 1024,
    signal,
    true,
  );
  if (type !== 'text/html' && type !== 'application/xhtml+xml')
    throw new Error();
  const template = document.createElement('template');
  // Template contents remain inert. Cross-origin icon requests still use the browser’s permission and CORS checks.
  template.innerHTML = await bytes.text();
  const declaredBase = template.content
    .querySelector('base[href]')
    ?.getAttribute('href');
  const base = declaredBase ? URL.parse(declaredBase, finalUrl) : finalUrl;
  const local = new Set<string>();
  const remote = new Set<string>();
  for (const link of template.content.querySelectorAll('link[href]')) {
    if (!link.getAttribute('rel')?.toLowerCase().split(/\s+/u).includes('icon'))
      continue;
    const candidate = URL.parse(link.getAttribute('href')!, base ?? finalUrl);
    if (
      !candidate ||
      (candidate.protocol !== 'http:' && candidate.protocol !== 'https:') ||
      candidate.username ||
      candidate.password
    )
      continue;
    if (candidate.origin === finalUrl.origin) local.add(candidate.href);
    else if (candidate.protocol === 'https:') remote.add(candidate.href);
  }
  for (const candidate of [...local, ...remote]) {
    try {
      return await iconAt(new URL(candidate), signal);
    } catch {
      signal.throwIfAborted();
    }
  }
  throw new Error();
}
