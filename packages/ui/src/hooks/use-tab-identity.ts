import defaultFavicon from '../assets/default-favicon.png';
import { useEffect } from 'react';
import {
  DEFAULT_TAB_TITLE,
  FAVICON_SIZES,
  parseIdentitySettings,
} from '@oripel/core/identity';
import type { Preferences } from '@oripel/core/preferences';
import { useWebsiteIcon } from './use-website-icon';

// Capture the shipped page icon before taking ownership of rel=icon nodes.
export const DEFAULT_FAVICON_URL =
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ??
  defaultFavicon;
export function useTabIdentity(settings: Preferences['identity']) {
  const value = parseIdentitySettings(settings);
  const small = useWebsiteIcon(value.favicon?.[16] ?? '');
  const medium = useWebsiteIcon(value.favicon?.[32] ?? '');
  const large = useWebsiteIcon(value.favicon?.[48] ?? '');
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
    const nodes = (ready ? FAVICON_SIZES : [192]).map((size, index) => {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.sizes = `${size}x${size}`;
      link.href = ready ? urls[index]! : DEFAULT_FAVICON_URL;
      document.head.append(link);
      return link;
    });
    return () => nodes.forEach((node) => node.remove());
  }, [
    value.favicon?.[16],
    value.favicon?.[32],
    value.favicon?.[48],
    small.url,
    medium.url,
    large.url,
  ]);
}
