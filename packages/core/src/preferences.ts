import { normalizeAiHabits } from './ai-habits';
import type { BookmarkWorkspace } from './bookmarks';
import { parseIdentitySettings, type IdentitySettings } from './identity';
import { parseBackgroundSettings, type BackgroundSettings } from './background';
import {
  DEFAULT_LANGUAGE_PREFERENCE,
  parseLanguagePreference,
  type LanguagePreference,
} from './i18n';
import {
  SEARCH_ENGINES,
  findSearchEngine,
  parseCustomSearchEngines,
  type CustomSearchEngine,
  type SearchEngineId,
} from './search';
import { isWebsiteIconId, type NavigationPreferences } from './navigation';
import {
  DEFAULT_AI_PROVIDER,
  aiProviderId,
  normalizeAiBaseUrl,
  type AiBaseUrls,
  isAiModelId,
  isAiProviderId,
  type AiModels,
  type AiProviderId,
} from './ai-providers';
import { parseFavoriteCatalog } from './favorite-catalog';
import {
  parseThemeMode,
  parseThemePalette,
  type ThemeMode,
  type ThemePalette,
} from './theme';
import {
  DEFAULT_GREETING_SETTINGS,
  parseGreetingSettings,
  type GreetingSettings,
} from './greeting';

export type { AppLanguage, LanguagePreference } from './i18n';
export { parseLanguagePreference, resolveLanguage } from './i18n';

export type SidebarMode = 'pinned' | 'hover' | 'collapsed';
export type BackgroundId = 'lake' | 'ink' | 'slate' | 'pine';
export type WidthPreset = 'compact' | 'standard' | 'spacious';
export type AiIslandSize = 'medium' | 'large' | 'max';
export type NavigationSide = 'left' | 'right';
export const CARD_RADIUS_MIN = 0;
export const CARD_RADIUS_MAX = 16;
export const DEFAULT_CARD_RADIUS = 10;

export interface LayoutPreferences {
  navigationWidth: WidthPreset;
  searchWidth: WidthPreset;
  aiSize: AiIslandSize;
  cardRadius: number;
  navigationSide: NavigationSide;
  mirrorRightLayout: boolean;
}

export function parseLayoutPreferences(value: unknown): LayoutPreferences {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const preset = (value: unknown): WidthPreset =>
    value === 'compact' || value === 'spacious' ? value : 'standard';
  const aiSize = (value: unknown): AiIslandSize =>
    value === 'large' || value === 'max' ? value : 'medium';
  const radius = record.cardRadius;
  return {
    ...record,
    navigationWidth: preset(record.navigationWidth),
    searchWidth: preset(record.searchWidth),
    aiSize: aiSize(record.aiSize),
    cardRadius:
      typeof radius === 'number' &&
      Number.isInteger(radius) &&
      radius >= CARD_RADIUS_MIN &&
      radius <= CARD_RADIUS_MAX
        ? radius
        : DEFAULT_CARD_RADIUS,
    navigationSide: record.navigationSide === 'right' ? 'right' : 'left',
    mirrorRightLayout: record.mirrorRightLayout === true,
  };
}

export type AiSessionMode = 'plan' | 'single';

export interface Preferences {
  onboardingCompleted?: boolean;
  language: LanguagePreference;
  aiDefaultMode?: AiSessionMode;
  aiThinking?: boolean;
  autoLearnHabits?: boolean;
  habits?: string[];
  aiProvider?: AiProviderId;
  aiModels?: AiModels;
  aiBaseUrls?: AiBaseUrls;
  aiShareCatalog?: boolean;
  aiShareBookmarks?: boolean;
  bookmarkWorkspace?: BookmarkWorkspace;
  bookmarkWorkspaceDismissed?: boolean;
  bookmarkWorkspaceFolderId?: string;
  bookmarkFolderIcons?: Record<string, string>;
  identity?: IdentitySettings;
  layout?: LayoutPreferences;
  backgroundSettings?: BackgroundSettings;
  themeMode: ThemeMode;
  themePalette?: ThemePalette;
  sidebarMode: SidebarMode;
  background: BackgroundId;
  engine: SearchEngineId;
  enabledEngineIds: SearchEngineId[];
  onlineSuggestions: boolean;
  engineOrder?: SearchEngineId[];
  customSearchEngines?: CustomSearchEngine[];
  searchOpenMode?: 'current' | 'new-tab';
  navigation: NavigationPreferences;
  greetingSettings?: GreetingSettings;
}

function ids(value: unknown): string[] {
  return Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (id): id is string =>
              typeof id === 'string' && id.length > 0 && id.length <= 200,
          ),
        ),
      ]
    : [];
}

const BOOKMARK_FOLDER_ICONS_LIMIT = 500;

function parseBookmarkFolderIcons(
  value: unknown,
): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const result: Record<string, string> = {};
  let count = 0;
  for (const [key, icon] of Object.entries(value)) {
    if (count >= BOOKMARK_FOLDER_ICONS_LIMIT) break;
    if (
      key.length > 0 &&
      key.length <= 200 &&
      typeof icon === 'string' &&
      isWebsiteIconId(icon)
    ) {
      result[key] = icon;
      count += 1;
    }
  }
  return count > 0 ? result : undefined;
}

export function parseNavigationPreferences(
  value: unknown,
): NavigationPreferences {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const siteOrder =
    record.siteOrder &&
    typeof record.siteOrder === 'object' &&
    !Array.isArray(record.siteOrder)
      ? Object.fromEntries(
          Object.entries(record.siteOrder).map(([key, value]) => [
            key,
            ids(value),
          ]),
        )
      : {};
  const catalog = parseFavoriteCatalog(record.catalog);
  const preserved = { ...record };
  delete preserved.catalog;
  return {
    ...preserved,
    ...(catalog ? { catalog } : {}),
    // 'all' was a derived view, never an owning category in the original data.
    categoryOrder: ids(record.categoryOrder).filter((id) => id !== 'all'),
    siteOrder,
    favoritesPercent:
      typeof record.favoritesPercent === 'number' &&
      Number.isFinite(record.favoritesPercent) &&
      record.favoritesPercent > 0 &&
      record.favoritesPercent < 100
        ? record.favoritesPercent
        : null,
    openFolderIds: Array.isArray(record.openFolderIds)
      ? ids(record.openFolderIds)
      : ['workspace'],
  };
}

export const DEFAULT_PREFERENCES: Preferences = {
  language: DEFAULT_LANGUAGE_PREFERENCE,
  layout: parseLayoutPreferences(null),
  themeMode: 'dark',
  themePalette: 'default',
  sidebarMode: 'pinned',
  background: 'ink',
  engine: 'google',
  onlineSuggestions: true,
  engineOrder: SEARCH_ENGINES.map(({ id }) => id),
  customSearchEngines: [],
  searchOpenMode: 'current',
  aiThinking: true,
  autoLearnHabits: true,
  habits: [],
  aiProvider: DEFAULT_AI_PROVIDER,
  aiShareCatalog: false,
  aiShareBookmarks: false,
  bookmarkWorkspace: 'native',
  enabledEngineIds: ['google', 'bing', 'duckduckgo'],
  navigation: parseNavigationPreferences(null),
  greetingSettings: { ...DEFAULT_GREETING_SETTINGS },
};

export const LEGACY_PREFERENCES_KEY = 'oripel:preferences:v1';
export const PREFERENCES_KEY = 'oripel:preferences:v2';
export const PREFERENCES_SCHEMA_VERSION = 2;

export function parsePreferences(raw: string | null): Preferences {
  if (raw === null)
    return { ...DEFAULT_PREFERENCES, onboardingCompleted: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return { ...DEFAULT_PREFERENCES };
    const record = value as Record<string, unknown>;
    const preserved = { ...record };
    delete preserved.bookmarkWorkspaceFolderId;
    delete preserved.bookmarkWorkspaceDismissed;
    delete preserved.bookmarkFolderIcons;
    const bookmarkFolderIcons = parseBookmarkFolderIcons(
      record.bookmarkFolderIcons,
    );
    return {
      ...preserved,
      bookmarkWorkspace:
        record.bookmarkWorkspace === 'oripel' ? 'oripel' : 'native',
      ...(typeof record.bookmarkWorkspaceDismissed === 'boolean'
        ? { bookmarkWorkspaceDismissed: record.bookmarkWorkspaceDismissed }
        : {}),
      ...(typeof record.bookmarkWorkspaceFolderId === 'string' &&
      record.bookmarkWorkspaceFolderId.trim() &&
      record.bookmarkWorkspaceFolderId.length <= 200
        ? { bookmarkWorkspaceFolderId: record.bookmarkWorkspaceFolderId }
        : {}),
      ...(bookmarkFolderIcons ? { bookmarkFolderIcons } : {}),
      // A stored record predating the tour belongs to a returning user.
      onboardingCompleted: record.onboardingCompleted !== false,
      language: parseLanguagePreference(record.language),
      identity: parseIdentitySettings(record.identity),
      layout: parseLayoutPreferences(record.layout),
      ...(Object.hasOwn(record, 'backgroundSettings')
        ? {
            backgroundSettings: parseBackgroundSettings(
              record.backgroundSettings,
              ['ink', 'slate', 'pine'].includes(String(record.background))
                ? (record.background as BackgroundId)
                : 'lake',
            ),
          }
        : {}),
      themeMode: parseThemeMode(record.themeMode),
      themePalette: parseThemePalette(record.themePalette),
      navigation: parseNavigationPreferences(record.navigation),
      ...parseSearchEnginePreferences(record),
      aiThinking: record.aiThinking !== false,
      autoLearnHabits: record.autoLearnHabits !== false,
      habits: normalizeAiHabits(record.habits),
      aiProvider: aiProviderId(record.aiProvider),
      aiModels: parseAiModels(record.aiModels),
      aiBaseUrls: parseAiBaseUrls(record.aiBaseUrls),
      aiShareCatalog:
        typeof record.aiShareCatalog === 'boolean'
          ? record.aiShareCatalog
          : false,
      aiShareBookmarks:
        typeof record.aiShareBookmarks === 'boolean'
          ? record.aiShareBookmarks
          : false,
      searchOpenMode:
        record.searchOpenMode === 'new-tab' ? 'new-tab' : 'current',
      onlineSuggestions:
        typeof record.onlineSuggestions === 'boolean'
          ? record.onlineSuggestions
          : true,
      sidebarMode: ['pinned', 'hover', 'collapsed'].includes(
        String(record.sidebarMode),
      )
        ? (record.sidebarMode as SidebarMode)
        : DEFAULT_PREFERENCES.sidebarMode,
      background: ['lake', 'ink', 'slate', 'pine'].includes(
        String(record.background),
      )
        ? (record.background as BackgroundId)
        : DEFAULT_PREFERENCES.background,
      ...(Object.hasOwn(record, 'greetingSettings')
        ? { greetingSettings: parseGreetingSettings(record.greetingSettings) }
        : {}),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function parseAiModels(value: unknown): AiModels {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, model]) => isAiProviderId(id) && isAiModelId(model),
    ),
  );
}

// Missing order starts with the legacy enabled list, preserving its visible order.
// Disabled engines keep their own slot across toggles.
export function parseEngineOrder(
  value: unknown,
  enabled: readonly SearchEngineId[],
  custom: readonly CustomSearchEngine[] = [],
): SearchEngineId[] {
  const candidates = Array.isArray(value) ? value : enabled;
  return [
    ...new Set([
      ...candidates,
      ...enabled,
      ...SEARCH_ENGINES.map(({ id }) => id),
      ...custom.map(({ id }) => id),
    ]),
  ].flatMap((id) => findSearchEngine(id, custom)?.id ?? []);
}

export function parseSearchEnginePreferences(value: {
  customSearchEngines?: unknown;
  enabledEngineIds?: unknown;
  engineOrder?: unknown;
  engine?: unknown;
}) {
  const customSearchEngines = parseCustomSearchEngines(
    value.customSearchEngines,
  );
  const enabled = Array.isArray(value.enabledEngineIds)
    ? value.enabledEngineIds.flatMap(
        (id) => findSearchEngine(id, customSearchEngines)?.id ?? [],
      )
    : [];
  const available = enabled.length
    ? enabled
    : DEFAULT_PREFERENCES.enabledEngineIds;
  const engineOrder = parseEngineOrder(
    value.engineOrder,
    available,
    customSearchEngines,
  );
  const enabledEngineIds = engineOrder.filter((id) => available.includes(id));
  const engine =
    enabledEngineIds.find((id) => id === value.engine) ??
    (enabled.length ? enabledEngineIds[0] : undefined) ??
    DEFAULT_PREFERENCES.engine;
  return { engine, enabledEngineIds, engineOrder, customSearchEngines };
}

function parseAiBaseUrls(value: unknown): AiBaseUrls {
  const stored = (value ?? {}) as Record<string, unknown>;
  const urls: AiBaseUrls = {};
  for (const provider of ['ollama', 'custom'] as const) {
    const base = normalizeAiBaseUrl(stored[provider]);
    if (base) urls[provider] = base;
  }
  return urls;
}
