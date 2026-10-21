import { beginDataWrite, registerBackupGuard } from '@fff/core/data-activity';
import { useSyncExternalStore } from 'react';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  type Preferences,
} from '@fff/core/preferences';
import {
  createPreferencesStore,
  DEFAULT_SAVE_STATUS,
} from '@fff/core/preferences-storage';

const store = createPreferencesStore(() => localStorage);
registerBackupGuard(() => store.peek().status.state !== 'saved');
export const readPreferenceBackupState = store.peek;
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
  const finish = beginDataWrite();
  try {
    const persisted = store.update(patch);
    emit();
    return persisted;
  } finally {
    finish();
  }
}

export function usePreferences() {
  const preferences = useSyncExternalStore(
    subscribe,
    store.getSnapshot,
    () => DEFAULT_PREFERENCES,
  );
  return [preferences, updatePreferences] as const;
}

function retryPreferences() {
  const finish = beginDataWrite();
  try {
    const persisted = store.retry();
    emit();
    return persisted;
  } finally {
    finish();
  }
}

export function usePreferencePersistence() {
  const status = useSyncExternalStore(
    subscribe,
    store.getSaveStatus,
    () => DEFAULT_SAVE_STATUS,
  );
  return [status, retryPreferences] as const;
}
