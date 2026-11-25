import type { ThemeMode, THEME_ENVIRONMENT } from '@oripel/core/theme';

// Also serialized into the small parser-blocking startup asset. Keep this
// function self-contained: no React, preference writes, imports or network work.
export function applyDocumentTheme(
  mode: ThemeMode,
  environment: typeof THEME_ENVIRONMENT,
) {
  const resolved =
    mode === 'system'
      ? matchMedia(environment.systemQuery).matches
        ? 'dark'
        : 'light'
      : mode;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = resolved;
  root.dataset.themeMode = mode;
  root.style.colorScheme = resolved;
  root.style.backgroundColor = environment.colors[resolved];
  for (const [name, content] of [
    ['color-scheme', resolved],
    ['theme-color', environment.colors[resolved]],
  ]) {
    let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = name!;
      document.head.appendChild(meta);
    }
    meta.content = content!;
  }
}
