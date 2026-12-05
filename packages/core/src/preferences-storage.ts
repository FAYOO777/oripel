import {
  DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
  PREFERENCES_SCHEMA_VERSION,
  parsePreferences,
  parseSearchEnginePreferences,
  type Preferences,
} from './preferences';

type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;
type Patch =
  Partial<Preferences> | ((current: Preferences) => Partial<Preferences>);

export interface PreferenceStorageError {
  operation: 'read' | 'write' | 'migration' | 'protection';
  kind:
    | 'quota'
    | 'security'
    | 'unavailable'
    | 'invalid-data'
    | 'unsupported-version';
  key: string;
  name: string;
  message: string;
}

export interface PreferenceSaveStatus {
  state: 'saved' | 'unsaved' | 'unavailable';
  hasUnsavedChanges: boolean;
  readError: PreferenceStorageError | null;
  writeError: PreferenceStorageError | null;
  protectionError: PreferenceStorageError | null;
}

export const DEFAULT_SAVE_STATUS: PreferenceSaveStatus = {
  state: 'saved',
  hasUnsavedChanges: false,
  readError: null,
  writeError: null,
  protectionError: null,
};

function storageError(
  error: unknown,
  operation: PreferenceStorageError['operation'],
  key: string,
): PreferenceStorageError {
  const name =
    isRecord(error) && typeof error.name === 'string'
      ? error.name
      : 'StorageError';
  return {
    operation,
    key,
    name,
    message:
      isRecord(error) && typeof error.message === 'string'
        ? error.message
        : 'Local storage is unavailable',
    kind:
      name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
        ? 'quota'
        : name === 'SecurityError'
          ? 'security'
          : 'unavailable',
  };
}

function sameValue(first: unknown, second: unknown): boolean {
  if (Object.is(first, second)) return true;
  try {
    return JSON.stringify(first) === JSON.stringify(second);
  } catch {
    return false;
  }
}

function retainError(
  previous: PreferenceStorageError | null,
  next: PreferenceStorageError,
): PreferenceStorageError {
  return sameValue(previous, next) ? previous! : next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function decode(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

// Missing fields are compatible. Unreadable collections must never be replaced
// with defaults on the next ordinary preference update.
function hasReadableCollections(record: Record<string, unknown>): boolean {
  if (record.navigation === undefined) return true;
  if (!isRecord(record.navigation)) return false;
  const catalog = record.navigation.catalog;
  if (catalog === undefined) return true;
  return (
    isRecord(catalog) &&
    Array.isArray(catalog.categories) &&
    Array.isArray(catalog.sites) &&
    catalog.categories.every(
      (item) => isRecord(item) && typeof item.name === 'string',
    ) &&
    catalog.sites.every(
      (item) =>
        isRecord(item) && typeof item.url === 'string' && item.url.length > 0,
    )
  );
}

/** One synchronous store per page, shared by every preferences consumer. */
export function createPreferencesStore(accessStorage: StorageAccess) {
  let snapshot = DEFAULT_PREFERENCES;
  let baseSnapshot = DEFAULT_PREFERENCES;
  const pending: Record<string, unknown> = {};
  const pendingNavigation: Record<string, unknown> = {};
  let saveStatus = DEFAULT_SAVE_STATUS;
  let readError: PreferenceStorageError | null = null;
  let writeError: PreferenceStorageError | null = null;
  let protectionError: PreferenceStorageError | null = null;
  let cachedKey: string | undefined;
  let cachedRaw: string | null | undefined;
  let writable = false;
  let readFailed = false;
  let memoryOnly = false;

  const hasPending = () =>
    Object.keys(pending).length > 0 ||
    Object.keys(pendingNavigation).length > 0;

  function refreshStatus() {
    const hasUnsavedChanges = hasPending();
    const state = hasUnsavedChanges
      ? 'unsaved'
      : readError || writeError || protectionError
        ? 'unavailable'
        : 'saved';
    if (
      saveStatus.state !== state ||
      saveStatus.hasUnsavedChanges !== hasUnsavedChanges ||
      saveStatus.readError !== readError ||
      saveStatus.writeError !== writeError ||
      saveStatus.protectionError !== protectionError
    )
      saveStatus = {
        state,
        hasUnsavedChanges,
        readError,
        writeError,
        protectionError,
      };
  }

  function withPending(base: Preferences): Preferences {
    if (!hasPending()) return base;
    const next = {
      ...base,
      ...pending,
      navigation: { ...base.navigation, ...pendingNavigation },
    };
    // Another tab may remove a custom engine while this tab has an unsaved
    // default or ordering change referring to it.
    if (
      ['customSearchEngines', 'engine', 'engineOrder', 'enabledEngineIds'].some(
        (key) => Object.hasOwn(pending, key),
      )
    )
      return { ...next, ...parseSearchEnginePreferences(next) };
    return next;
  }

  function rememberChanges(
    current: Preferences,
    next: Preferences,
    requested: Partial<Preferences>,
  ) {
    for (const [key, value] of Object.entries(next)) {
      if (key === 'navigation') continue;
      // An explicit choice before the first readable record is still pending,
      // even when it happens to equal the temporary fallback shown on screen.
      if (
        readFailed &&
        cachedKey === undefined &&
        Object.hasOwn(requested, key)
      ) {
        pending[key] = value;
      } else if (!sameValue(value, Reflect.get(current, key))) {
        if (sameValue(value, Reflect.get(baseSnapshot, key)))
          delete pending[key];
        else pending[key] = value;
      }
    }
    for (const [key, value] of Object.entries(next.navigation)) {
      if (!sameValue(value, Reflect.get(current.navigation, key))) {
        if (sameValue(value, Reflect.get(baseSnapshot.navigation, key)))
          delete pendingNavigation[key];
        else pendingNavigation[key] = value;
      }
    }
  }

  function getSnapshot(): Preferences {
    let readingKey = PREFERENCES_KEY;
    try {
      const target = accessStorage();
      const v2 = target.getItem(PREFERENCES_KEY);
      const key = v2 === null ? LEGACY_PREFERENCES_KEY : PREFERENCES_KEY;
      readingKey = key;
      const raw = v2 === null ? target.getItem(key) : v2;
      readFailed = false;
      readError = null;
      if (key === cachedKey && raw === cachedRaw) return snapshot;
      // If migration failed, old-page writes must not erase unsaved edits in
      // this page. A subsequently available v2 still takes precedence.
      if (
        memoryOnly &&
        cachedKey === LEGACY_PREFERENCES_KEY &&
        key === LEGACY_PREFERENCES_KEY
      )
        return snapshot;
      cachedKey = key;
      cachedRaw = raw;
      memoryOnly = false;
      const record = decode(raw);
      const readable = record !== null && hasReadableCollections(record);
      const version = record?.schemaVersion;
      writable =
        readable &&
        (version === undefined ||
          version === 1 ||
          version === PREFERENCES_SCHEMA_VERSION);
      protectionError = writable
        ? null
        : retainError(protectionError, {
            operation: 'protection',
            kind: readable ? 'unsupported-version' : 'invalid-data',
            key,
            name: readable
              ? 'UnsupportedPreferencesVersion'
              : 'InvalidPreferencesData',
            message: readable
              ? 'Unsupported preferences schema version'
              : 'Unreadable preferences record or collection structure',
          });
      if (readable) {
        baseSnapshot = parsePreferences(raw);
        snapshot = withPending(baseSnapshot);
      }
      if (
        key === PREFERENCES_KEY &&
        writable &&
        writeError?.operation === 'migration' &&
        !hasPending()
      )
        writeError = null;
      // Invalid JSON/collection shapes retain the last readable snapshot and bytes.
      if (key === LEGACY_PREFERENCES_KEY && writable) {
        // Another new page may have completed migration since our first read.
        readingKey = PREFERENCES_KEY;
        if (target.getItem(PREFERENCES_KEY) !== null) return getSnapshot();
        const migrated = JSON.stringify({
          ...record,
          ...(raw === null ? { onboardingCompleted: false } : {}),
          schemaVersion: PREFERENCES_SCHEMA_VERSION,
        });
        try {
          target.setItem(PREFERENCES_KEY, migrated);
          cachedKey = PREFERENCES_KEY;
          cachedRaw = migrated;
          if (writeError?.operation === 'migration') writeError = null;
        } catch (error) {
          // Keep reading the legacy data; never remove or rewrite its backup.
          // A later explicit update can retry persisting to v2.
          memoryOnly = true;
          writeError = retainError(
            writeError,
            storageError(error, 'migration', PREFERENCES_KEY),
          );
        }
      }
    } catch (error) {
      readFailed = true;
      readError = retainError(
        readError,
        storageError(error, 'read', readingKey),
      );
      // Storage access failures retain the current in-memory collections.
    } finally {
      refreshStatus();
    }
    return snapshot;
  }

  function update(patch: Patch): boolean {
    const current = getSnapshot();
    const changes = typeof patch === 'function' ? patch(current) : patch;
    const next = {
      ...current,
      ...changes,
      navigation: changes.navigation
        ? { ...current.navigation, ...changes.navigation }
        : current.navigation,
    };
    rememberChanges(current, next, changes);
    snapshot = next;
    memoryOnly = true;
    if (readFailed || !writable) {
      refreshStatus();
      return false;
    }
    try {
      const raw = JSON.stringify({
        ...snapshot,
        schemaVersion: PREFERENCES_SCHEMA_VERSION,
      });
      accessStorage().setItem(PREFERENCES_KEY, raw);
      cachedKey = PREFERENCES_KEY;
      cachedRaw = raw;
      memoryOnly = false;
      baseSnapshot = snapshot;
      for (const key of Object.keys(pending)) delete pending[key];
      for (const key of Object.keys(pendingNavigation))
        delete pendingNavigation[key];
      writeError = null;
      refreshStatus();
      return true;
    } catch (error) {
      writeError = retainError(
        writeError,
        storageError(error, 'write', PREFERENCES_KEY),
      );
      refreshStatus();
      // Do not report a failed save as persisted or discard the in-memory edit.
      return false;
    }
  }

  function getSaveStatus() {
    getSnapshot();
    return saveStatus;
  }

  return {
    getSnapshot,
    update,
    getSaveStatus,
    retry: () => update({}),
    // Read-only inspection must never trigger migration or storage writes.
    peek: () => ({ preferences: snapshot, status: saveStatus }),
  };
}
