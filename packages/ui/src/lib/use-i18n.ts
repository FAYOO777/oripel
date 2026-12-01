import {
  resolveLanguage,
  translate,
  type AppLanguage,
  type LanguagePreference,
  type MessageKey,
  type TranslationParams,
} from '@oripel/core/i18n';
import { useCallback, useLayoutEffect } from 'react';
import { usePreferencesSelector, updatePreferences } from './use-preferences';

export interface I18n {
  /** Resolved language actually rendered on this page. */
  language: AppLanguage;
  /** Stored preference: `system`, `zh-CN`, or `en`. */
  preference: LanguagePreference;
  t: (key: MessageKey, params?: TranslationParams) => string;
  setLanguage: (language: LanguagePreference) => void;
}

/**
 * Subscribes to the language preference only. Other preference changes keep
 * their own selectors and do not rerender every translated label.
 */
export function useI18n(): I18n {
  const preference = usePreferencesSelector(
    ({ language }) => language ?? 'system',
  );
  const language = resolveLanguage(preference, navigator.language);
  useLayoutEffect(() => {
    if (document.documentElement.lang !== language)
      document.documentElement.lang = language;
  }, [language]);
  const t = useCallback(
    (key: MessageKey, params?: TranslationParams) =>
      translate(language, key, params),
    [language],
  );
  const setLanguage = useCallback((next: LanguagePreference) => {
    updatePreferences({ language: next });
  }, []);
  return { language, preference, t, setLanguage };
}
