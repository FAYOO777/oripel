import type { BackgroundId, Preferences } from './preferences';
import { themeCanvasColor, type ThemePalette } from './theme';

export const BACKGROUND_PATTERNS = [
  'none',
  'dots',
  'grid',
  'diagonal',
  'topography',
  'circles',
  'circuit',
  'wiggle',
  'clouds',
  'cross',
  'dashed-grid',
] as const;
export type BackgroundPatternId = (typeof BACKGROUND_PATTERNS)[number];
export const DEFAULT_PATTERN: BackgroundPatternId = 'none';
export const PATTERN_OPACITY_MIN = 4;
export const PATTERN_OPACITY_MAX = 40;
export const DEFAULT_PATTERN_OPACITY = 12;

export interface BackgroundSettings {
  mode: 'wallpaper' | 'solid';
  wallpaperId: string | null;
  color: string;
  followTheme?: boolean;
  pattern?: BackgroundPatternId;
  patternOpacity?: number;
  wallpaperOverlay: number;
  wallpaperBlur: number;
}

export type BackgroundUpdate =
  | Partial<BackgroundSettings>
  | ((current: BackgroundSettings) => Partial<BackgroundSettings>);

export const WALLPAPER_OVERLAY_MAX = 80;
export const WALLPAPER_BLUR_MAX = 20;
export const DEFAULT_WALLPAPER_OVERLAY = 50;
export const DEFAULT_WALLPAPER_BLUR = 0;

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

function effectValue(value: unknown, fallback: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(0, Math.round(value)));
}

export function parseBackgroundPattern(value: unknown): BackgroundPatternId {
  return BACKGROUND_PATTERNS.includes(value as BackgroundPatternId)
    ? (value as BackgroundPatternId)
    : DEFAULT_PATTERN;
}

function patternOpacityValue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return DEFAULT_PATTERN_OPACITY;
  return Math.min(
    PATTERN_OPACITY_MAX,
    Math.max(PATTERN_OPACITY_MIN, Math.round(value)),
  );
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
  const mode = wallpaperId && record.mode !== 'solid' ? 'wallpaper' : 'solid';
  const parsedColor =
    typeof record.color === 'string'
      ? (normalizeHex(record.color) ?? fallback)
      : fallback;
  const hasExplicitColor =
    typeof record.color === 'string' &&
    normalizeHex(record.color) !== null &&
    normalizeHex(record.color) !== '#151819';
  const followTheme =
    typeof record.followTheme === 'boolean'
      ? record.followTheme
      : mode === 'solid' &&
        !hasExplicitColor &&
        !(legacy !== 'ink' && typeof record.color !== 'string');
  return {
    ...record,
    // null used to mean the bundled wallpaper. It now means no image selected;
    // retain real uploaded IDs and the remembered color without rewriting data.
    mode,
    wallpaperId,
    color: parsedColor,
    followTheme,
    pattern: parseBackgroundPattern(record.pattern),
    patternOpacity: patternOpacityValue(record.patternOpacity),
    wallpaperOverlay: effectValue(
      record.wallpaperOverlay,
      DEFAULT_WALLPAPER_OVERLAY,
      WALLPAPER_OVERLAY_MAX,
    ),
    wallpaperBlur: effectValue(
      record.wallpaperBlur,
      DEFAULT_WALLPAPER_BLUR,
      WALLPAPER_BLUR_MAX,
    ),
  };
}

export function resolvedSolidColor(
  settings: Pick<BackgroundSettings, 'color' | 'followTheme'>,
  palette: ThemePalette = 'default',
  resolvedTheme: 'light' | 'dark' = 'dark',
): string {
  return settings.followTheme
    ? themeCanvasColor(palette, resolvedTheme)
    : settings.color;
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
