import { validateWebsiteUrl } from './favorite-catalog';
import type { WebsiteLogo } from './navigation';

export interface BrandIndexEntry {
  id: string;
  title: string;
}

const MULTI_PART_TLDS = new Set([
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'co.uk',
  'org.uk',
  'ac.uk',
  'co.jp',
  'ne.jp',
  'or.jp',
  'com.hk',
  'com.tw',
  'com.au',
  'co.kr',
]);

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
}

function domainStem(url: string): string {
  if (!url.trim()) return '';
  try {
    const parsed = new URL(validateWebsiteUrl(url));
    const host = parsed.hostname.toLowerCase().replace(/^www\./u, '');
    const parts = host.split('.').filter(Boolean);
    if (parts.length < 2) return parts[0] ?? '';
    const lastTwo = `${parts.at(-2)}.${parts.at(-1)}`;
    const stemIndex =
      parts.length >= 3 && MULTI_PART_TLDS.has(lastTwo)
        ? parts.length - 3
        : parts.length - 2;
    return parts[stemIndex] ?? '';
  } catch {
    return '';
  }
}

export function matchBrandIcon(
  name: string,
  url: string,
  index: readonly BrandIndexEntry[],
): WebsiteLogo | null {
  if (!index.length) return null;
  const stem = normalizeToken(domainStem(url));
  const normalizedName = normalizeToken(name);
  const candidates = [normalizedName, stem].filter(
    (candidate, position, list) =>
      list.indexOf(candidate) === position &&
      (candidate.length >= 2 ||
        (candidate.length === 1 &&
          candidate === stem &&
          stem === normalizedName)),
  );
  for (const candidate of candidates) {
    const exactId = index.find((entry) => entry.id.toLowerCase() === candidate);
    if (exactId) return { type: 'brand', id: exactId.id };
    const exactTitle = index.find(
      (entry) => normalizeToken(entry.title) === candidate,
    );
    if (exactTitle) return { type: 'brand', id: exactTitle.id };
  }
  return null;
}
