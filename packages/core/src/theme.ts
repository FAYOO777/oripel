export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = Exclude<ThemeMode, 'system'>;

export const THEME_PALETTES = [
  'default',
  'flexoki',
  'rose-pine',
  'everforest',
  'nord',
  'catppuccin',
  'kanagawa',
  'tokyo-night',
  'gruvbox',
  'solarized',
  'ayu',
  'one',
] as const;

export type ThemePalette = (typeof THEME_PALETTES)[number];

export const THEME_ENVIRONMENT = {
  systemQuery: '(prefers-color-scheme: dark)',
  colors: { dark: '#151819', light: '#ffffff' },
} as const;

export function parseThemeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'system' ? value : 'dark';
}

export function parseThemePalette(value: unknown): ThemePalette {
  return THEME_PALETTES.includes(value as ThemePalette)
    ? (value as ThemePalette)
    : 'default';
}
