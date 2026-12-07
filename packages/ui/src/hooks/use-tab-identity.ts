import defaultFavicon from '../assets/default-favicon.png';
import { useEffect } from 'react';
import {
  DEFAULT_TAB_TITLE,
  FAVICON_SIZES,
  parseIdentitySettings,
} from '@oripel/core/identity';
import type { Preferences } from '@oripel/core/preferences';
import { useWebsiteIcon } from './use-website-icon';

const iconLinks = () => [
  ...document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]'),
];
const describeIcon = (link: HTMLLinkElement) => ({
  href: link.href,
  type: link.type,
  sizes: link.sizes.value,
  media: link.media,
});

// The parser-provided links are already usable before React mounts.
const initialIcons = iconLinks().map(describeIcon);
const defaultIcons = initialIcons.length
  ? initialIcons
  : [
      {
        href: new URL(defaultFavicon, document.baseURI).href,
        type: 'image/png',
        sizes: '192x192',
        media: '',
      },
    ];
const pngIcons = defaultIcons.filter(
  ({ type, media }) => type === 'image/png' && !media,
);
export const DEFAULT_FAVICON_URL =
  (pngIcons.find(({ sizes }) => sizes === '32x32') ?? pngIcons[0])?.href ??
  defaultFavicon;

export function useTabIdentity(settings: Preferences['identity']) {
  const value = parseIdentitySettings(settings);
  const small = useWebsiteIcon(value.favicon?.[16] ?? '');
  const medium = useWebsiteIcon(value.favicon?.[32] ?? '');
  const large = useWebsiteIcon(value.favicon?.[48] ?? '');
  useEffect(() => {
    document.title = value.tabTitle.trim() || DEFAULT_TAB_TITLE;
  }, [value.tabTitle]);
  const hasCustomIcon = Boolean(value.favicon);
  useEffect(() => {
    const urls = [small.url, medium.url, large.url];
    const next =
      hasCustomIcon && urls.every(Boolean)
        ? FAVICON_SIZES.map((size, index) => ({
            href: urls[index]!,
            type: 'image/png',
            sizes: `${size}x${size}`,
            media: '',
          }))
        : defaultIcons;
    const current = iconLinks();
    if (
      current.length === next.length &&
      current.map(describeIcon).every(({ href, type, sizes, media }, index) => {
        const icon = next[index]!;
        return (
          href === icon.href &&
          type === icon.type &&
          sizes === icon.sizes &&
          media === icon.media
        );
      })
    )
      return;
    const links = next.map(({ href, type, sizes, media }) => {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.href = href;
      if (type) link.type = type;
      if (sizes) link.sizes.value = sizes;
      if (media) link.media = media;
      return link;
    });
    current.forEach((node) => node.remove());
    document.head.append(...links);
  }, [hasCustomIcon, small.url, medium.url, large.url]);
}
