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

export const THEME_CANVAS_COLORS: Record<
  ThemePalette,
  { light: string; dark: string }
> = {
  default: { light: '#eef0f2', dark: '#151819' },
  flexoki: { light: '#ebe7d8', dark: '#100f0f' },
  'rose-pine': { light: '#efe7df', dark: '#191724' },
  everforest: { light: '#eae4cc', dark: '#232a2e' },
  nord: { light: '#dfe5ee', dark: '#242933' },
  catppuccin: { light: '#e4e8f0', dark: '#181825' },
  kanagawa: { light: '#e6dfb0', dark: '#181820' },
  'tokyo-night': { light: '#dadbe2', dark: '#16161e' },
  gruvbox: { light: '#ebdcb2', dark: '#1d2021' },
  solarized: { light: '#e6dfc9', dark: '#00212b' },
  ayu: { light: '#eef1f4', dark: '#191e28' },
  one: { light: '#e6e7e9', dark: '#21252b' },
};

export function themeCanvasColor(
  palette: ThemePalette,
  resolvedTheme: 'light' | 'dark',
): string {
  const entry = THEME_CANVAS_COLORS[palette] ?? THEME_CANVAS_COLORS.default;
  return resolvedTheme === 'light' ? entry.light : entry.dark;
}
