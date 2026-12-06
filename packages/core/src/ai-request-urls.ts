import {
  bookmarkWorkspaceEntries,
  isHttpBookmark,
  type BookmarkNode,
} from './bookmarks';
import { favoriteCatalog, validateWebsiteUrl } from './favorite-catalog';
import type { NavigationPreferences } from './navigation';

const PROTOCOL_URL = /https?:\/\/[^\s，,；;。<>）)」"']+/giu;
const BARE_DOMAIN =
  /(?:^|[^a-z0-9._@/:-])((?:localhost:\d+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?)(?![a-z0-9._@-])(?:[/?#][^\s，,；;。<>）)」"']*)?)/giu;
const TRAILING_PUNCTUATION = /[，,；;。<>）)」"'!?！？]+$/u;

export function userRequestUrls(text: string): Set<string> {
  const urls = new Set<string>();
  const add = (raw: string) => {
    const cleaned = raw.replace(TRAILING_PUNCTUATION, '');
    if (!cleaned) return;
    try {
      urls.add(new URL(validateWebsiteUrl(cleaned)).href);
    } catch {
      // Incomplete URLs still require clarification.
    }
  };
  for (const value of text.match(PROTOCOL_URL) ?? []) add(value);
  for (const match of text.matchAll(BARE_DOMAIN)) {
    if (match[1]) add(match[1]);
  }
  return urls;
}

export function includesRequestUrl(
  urls: ReadonlySet<string>,
  url: string,
): boolean {
  try {
    return urls.has(new URL(validateWebsiteUrl(url)).href);
  } catch {
    return false;
  }
}

/** Collect canonical HTTP(S) URLs already present in local sites or loaded bookmarks. */
export function trustedLocalUrls(
  navigation: NavigationPreferences,
  bookmarks: readonly BookmarkNode[],
  bookmarksReady: boolean,
  workspaceId?: string,
): Set<string> {
  const urls = new Set<string>();
  for (const site of favoriteCatalog(navigation).sites) {
    try {
      urls.add(new URL(validateWebsiteUrl(site.url)).href);
    } catch {
      /* ignore invalid stored URLs */
    }
  }
  if (bookmarksReady) {
    for (const entry of bookmarkWorkspaceEntries(bookmarks, workspaceId)) {
      if (entry.node.kind === 'bookmark' && isHttpBookmark(entry.node.url)) {
        try {
          urls.add(new URL(entry.node.url).href);
        } catch {
          /* ignore */
        }
      }
    }
  }
  return urls;
}
