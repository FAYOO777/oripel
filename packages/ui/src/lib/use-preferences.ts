import { useSyncExternalStore } from 'react';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
  type Preferences,
} from '@fff/core/preferences';

// Page and navigation share the existing record, with a synchronous first read.
let snapshot = DEFAULT_PREFERENCES;
let cachedRaw: string | null | undefined;
const listeners = new Set<() => void>();

function getSnapshot() {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      snapshot = parsePreferences(raw);
    }
  } catch {
    // Retain in-memory changes when localStorage is unavailable.
  }
  return snapshot;
}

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
  const current = getSnapshot();
  snapshot = {
    ...current,
    ...(typeof patch === 'function' ? patch(current) : patch),
  };
  let persisted = false;
  try {
    const raw = JSON.stringify(snapshot);
    localStorage.setItem(PREFERENCES_KEY, raw);
    cachedRaw = raw;
    persisted = true;
  } catch {
    // Leave cachedRaw at the last stored value; failed writes stay in memory.
  }
  emit();
  return persisted;
}

export function usePreferences() {
  const preferences = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => DEFAULT_PREFERENCES,
  );
  return [preferences, updatePreferences] as const;
}
