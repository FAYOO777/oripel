export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = Exclude<ThemeMode, 'system'>;

export const THEME_ENVIRONMENT = {
  systemQuery: '(prefers-color-scheme: dark)',
  colors: { dark: '#151819', light: '#ffffff' },
} as const;

export function parseThemeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'system' ? value : 'dark';
}
