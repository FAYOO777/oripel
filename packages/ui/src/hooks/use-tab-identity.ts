import defaultFavicon from '../assets/default-favicon.png';
import { useEffect, useSyncExternalStore } from 'react';
import {
  DEFAULT_TAB_TITLE,
  FAVICON_SIZES,
  parseIdentitySettings,
} from '@oripel/core/identity';
import type { Preferences } from '@oripel/core/preferences';
import { useWebsiteIcon } from './use-website-icon';

const ORIPEL_LOGO_PATH =
  'M 55.2 79.25 A 14.5 14.5 0 0 1 67.75 72 L 94 72 A 14.5 14.5 0 0 1 105.6 95.2 A 52 52 0 0 1 57.44 115.58 A 14.5 14.5 0 0 1 46.71 93.95 Z';

function buildDefaultFaviconDataUrl(fill: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="${fill}"><path d="${ORIPEL_LOGO_PATH}"/><path d="${ORIPEL_LOGO_PATH}" transform="rotate(120 64 64)"/><path d="${ORIPEL_LOGO_PATH}" transform="rotate(240 64 64)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const DEFAULT_FAVICON_LIGHT = buildDefaultFaviconDataUrl('#18181b');
const DEFAULT_FAVICON_DARK = buildDefaultFaviconDataUrl('#f4f4f5');

export function defaultFaviconDataUrl(dark: boolean): string {
  return dark ? DEFAULT_FAVICON_DARK : DEFAULT_FAVICON_LIGHT;
}

const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
function subscribeSystemDarkScheme(listener: () => void) {
  if (typeof matchMedia !== 'function') return () => {};
  const media = matchMedia(DARK_SCHEME_QUERY);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}
function getSystemDarkScheme(): boolean {
  if (typeof matchMedia !== 'function') return false;
  return matchMedia(DARK_SCHEME_QUERY).matches;
}

// Capture the shipped page icon before taking ownership of rel=icon nodes.
export const DEFAULT_FAVICON_URL =
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ??
  defaultFavicon;

export function useTabIdentity(settings: Preferences['identity']) {
  const value = parseIdentitySettings(settings);
  const small = useWebsiteIcon(value.favicon?.[16] ?? '');
  const medium = useWebsiteIcon(value.favicon?.[32] ?? '');
  const large = useWebsiteIcon(value.favicon?.[48] ?? '');
  const systemDark = useSyncExternalStore(
    subscribeSystemDarkScheme,
    getSystemDarkScheme,
    () => false,
  );
  useEffect(() => {
    document.title = value.tabTitle.trim() || DEFAULT_TAB_TITLE;
  }, [value.tabTitle]);
  useEffect(() => {
    // Replace the complete owned set, including the initial HTML link. A stale
    // async resource cannot add nodes: URLs are scoped to the selected IDs.
    document
      .querySelectorAll('link[rel="icon"]')
      .forEach((node) => node.remove());
    const urls = [small.url, medium.url, large.url];
    const ready = value.favicon && urls.every(Boolean);
    const nodes = ready
      ? FAVICON_SIZES.map((size, index) => {
          const link = document.createElement('link');
          link.rel = 'icon';
          link.type = 'image/png';
          link.sizes = `${size}x${size}`;
          link.href = urls[index]!;
          document.head.append(link);
          return link;
        })
      : [
          (() => {
            const link = document.createElement('link');
            link.rel = 'icon';
            link.type = 'image/svg+xml';
            link.sizes = 'any';
            link.href = defaultFaviconDataUrl(systemDark);
            document.head.append(link);
            return link;
          })(),
        ];
    return () => nodes.forEach((node) => node.remove());
  }, [
    value.favicon?.[16],
    value.favicon?.[32],
    value.favicon?.[48],
    small.url,
    medium.url,
    large.url,
    systemDark,
  ]);
}
