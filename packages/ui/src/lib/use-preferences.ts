import { useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
  type Preferences,
} from '@fff/core/preferences';

export function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      return parsePreferences(localStorage.getItem(PREFERENCES_KEY));
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // Preferences still work for the current tab when storage is unavailable.
    }
  }, [preferences]);

  function updatePreferences(patch: Partial<Preferences>) {
    setPreferences((current) => ({ ...current, ...patch }));
  }

  return [preferences, updatePreferences] as const;
}
