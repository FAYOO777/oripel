import type { BackgroundId, Preferences } from './preferences';

export interface BackgroundSettings {
  mode: 'wallpaper' | 'solid';
  wallpaperId: string | null;
  color: string;
}

export type BackgroundUpdate =
  | Partial<BackgroundSettings>
  | ((current: BackgroundSettings) => Partial<BackgroundSettings>);

export const SOLID_BACKGROUNDS = [
  { id: 'ink', name: '墨黑', color: '#151819' },
  { id: 'slate', name: '深海', color: '#1b252e' },
  { id: 'pine', name: '松林', color: '#1d2924' },
  { id: 'sand', name: '暖砂', color: '#e5dfd3' },
  { id: 'cloud', name: '云白', color: '#eef0f2' },
] as const;

export function normalizeHex(value: string): string | null {
  const hex = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(hex))
    return `#${[...hex.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  return null;
}

export function parseBackgroundSettings(
  value: unknown,
  legacy: BackgroundId,
): BackgroundSettings {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const fallback =
    SOLID_BACKGROUNDS.find(({ id }) => id === legacy)?.color ?? '#151819';
  const wallpaperId =
    typeof record.wallpaperId === 'string' &&
    record.wallpaperId.length > 0 &&
    record.wallpaperId.length <= 200
      ? record.wallpaperId
      : null;
  return {
    ...record,
    // null used to mean the bundled wallpaper. It now means no image selected;
    // retain real uploaded IDs and the remembered color without rewriting data.
    mode: wallpaperId && record.mode !== 'solid' ? 'wallpaper' : 'solid',
    wallpaperId,
    color:
      typeof record.color === 'string'
        ? (normalizeHex(record.color) ?? fallback)
        : fallback,
  };
}

export function backgroundSettings(
  preferences: Pick<Preferences, 'background' | 'backgroundSettings'>,
) {
  return parseBackgroundSettings(
    preferences.backgroundSettings,
    preferences.background,
  );
}

// Keep the old field readable for existing clients, without placing any binary
// data or temporary object URL in preferences.
export function legacyBackground(settings: BackgroundSettings): BackgroundId {
  if (settings.mode === 'wallpaper') return 'lake';
  const id = SOLID_BACKGROUNDS.find(
    ({ color }) => color === settings.color,
  )?.id;
  return id === 'slate' || id === 'pine' ? id : 'ink';
}

export function solidForeground(color: string) {
  const hex = normalizeHex(color) ?? '#151819';
  const channels = [1, 3, 5].map((start) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  return luminance > 0.179 ? '#000000' : '#ffffff';
}
