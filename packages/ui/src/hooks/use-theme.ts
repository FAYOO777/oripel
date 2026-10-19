import { useLayoutEffect } from 'react';
import { THEME_ENVIRONMENT, type ThemeMode } from '@fff/core/theme';
import { applyDocumentTheme } from '../lib/theme';

export function useTheme(mode: ThemeMode) {
  useLayoutEffect(() => {
    const media = matchMedia(THEME_ENVIRONMENT.systemQuery);
    const apply = () => applyDocumentTheme(mode, THEME_ENVIRONMENT);
    apply();
    if (mode === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [mode]);
}
