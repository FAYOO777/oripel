import { SEARCH_ENGINES, type SearchEngineId } from './search';

export type SidebarMode = 'pinned' | 'hover' | 'collapsed';
export type BackgroundId = 'lake' | 'ink' | 'slate' | 'pine';

export interface Preferences {
  sidebarMode: SidebarMode;
  background: BackgroundId;
  engine: SearchEngineId;
  enabledEngineIds: SearchEngineId[];
  onlineSuggestions: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  sidebarMode: 'pinned',
  background: 'lake',
  engine: 'google',
  onlineSuggestions: true,
  enabledEngineIds: SEARCH_ENGINES.map(({ id }) => id),
};

export const PREFERENCES_KEY = 'fff-start:preferences:v1';

export function parsePreferences(raw: string | null): Preferences {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object') return { ...DEFAULT_PREFERENCES };
    const record = value as Record<string, unknown>;
    const ids = Array.isArray(record.enabledEngineIds)
      ? [...new Set(record.enabledEngineIds)].filter(
          (id): id is SearchEngineId =>
            SEARCH_ENGINES.some((engine) => engine.id === id),
        )
      : [];
    const enabledEngineIds = ids.length
      ? ids
      : [...DEFAULT_PREFERENCES.enabledEngineIds];
    return {
      enabledEngineIds,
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
      engine: enabledEngineIds.includes(record.engine as SearchEngineId)
        ? (record.engine as SearchEngineId)
        : enabledEngineIds[0]!,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}
