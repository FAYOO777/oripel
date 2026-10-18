import { useSyncExternalStore } from 'react';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  type Preferences,
} from '@fff/core/preferences';
import { createPreferencesStore } from '@fff/core/preferences-storage';

const store = createPreferencesStore(() => localStorage);
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === PREFERENCES_KEY || event.key === null) emit();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

function updatePreferences(
  patch:
    Partial<Preferences> | ((current: Preferences) => Partial<Preferences>),
) {
  const persisted = store.update(patch);
  emit();
  return persisted;
}

export function usePreferences() {
  const preferences = useSyncExternalStore(
    subscribe,
    store.getSnapshot,
    () => DEFAULT_PREFERENCES,
  );
  return [preferences, updatePreferences] as const;
}
