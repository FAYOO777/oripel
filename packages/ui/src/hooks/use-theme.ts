import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  THEME_ENVIRONMENT,
  type ThemeMode,
  type ThemePalette,
} from '@oripel/core/theme';
import { parseMotionDuration } from '../lib/motion';
import { applyDocumentTheme } from '../lib/theme';

export function useTheme(
  mode: ThemeMode,
  palette: ThemePalette = 'default',
  canvasColor?: string,
): 'light' | 'dark' {
  const initialized = useRef(false);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? matchMedia(THEME_ENVIRONMENT.systemQuery).matches
      : true,
  );

  useEffect(() => {
    const media = matchMedia(THEME_ENVIRONMENT.systemQuery);
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useLayoutEffect(
    () => () => {
      clearTimeout(cleanupTimer.current);
      document.documentElement.removeAttribute('data-theme-transition');
    },
    [],
  );

  useLayoutEffect(() => {
    const media = matchMedia(THEME_ENVIRONMENT.systemQuery);
    const apply = () => {
      const root = document.documentElement;
      const resolved =
        mode === 'system' ? (media.matches ? 'dark' : 'light') : mode;
      // Circle Reveal snapshots must use the final border colors, so the
      // normal short border transition is skipped while it is active.
      if (
        initialized.current &&
        !root.hasAttribute('data-theme-reveal') &&
        (root.dataset.theme !== resolved ||
          root.dataset.themePalette !== palette)
      ) {
        // Read before changing the theme; repeated changes continue the current
        // CSS transition instead of removing and restarting its styling.
        const duration = parseMotionDuration(
          getComputedStyle(root).getPropertyValue('--motion-theme'),
        );
        if (duration > 0) {
          clearTimeout(cleanupTimer.current);
          root.setAttribute('data-theme-transition', '');
          // Allow the final frame to settle before restoring normal hover timing.
          cleanupTimer.current = setTimeout(() => {
            root.removeAttribute('data-theme-transition');
          }, duration + 50);
        }
      }
      applyDocumentTheme(mode, THEME_ENVIRONMENT, palette, canvasColor);
      initialized.current = true;
    };
    apply();
    if (mode === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [mode, palette, canvasColor]);

  return resolvedTheme;
}
