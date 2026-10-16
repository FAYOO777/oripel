import type { SearchEngineId } from './search';

export type SidebarMode = 'pinned' | 'hover' | 'collapsed';
export type BackgroundId = 'lake' | 'ink' | 'slate' | 'pine';

export interface Preferences {
  sidebarMode: SidebarMode;
  background: BackgroundId;
  engine: SearchEngineId;
}

export const DEFAULT_PREFERENCES: Preferences = {
  sidebarMode: 'pinned',
  background: 'lake',
  engine: 'google',
};

export const PREFERENCES_KEY = 'fff-start:preferences:v1';

export function parsePreferences(raw: string | null): Preferences {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object') return { ...DEFAULT_PREFERENCES };
    const record = value as Record<string, unknown>;
    return {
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
      engine: ['google', 'bing', 'duckduckgo'].includes(String(record.engine))
        ? (record.engine as SearchEngineId)
        : DEFAULT_PREFERENCES.engine,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}
