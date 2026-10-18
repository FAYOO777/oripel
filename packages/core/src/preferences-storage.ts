import {
  DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_KEY,
  PREFERENCES_KEY,
  PREFERENCES_SCHEMA_VERSION,
  parsePreferences,
  type Preferences,
} from './preferences';

type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;
type Patch =
  Partial<Preferences> | ((current: Preferences) => Partial<Preferences>);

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
  let cachedKey: string | undefined;
  let cachedRaw: string | null | undefined;
  let writable = false;
  let readFailed = false;
  let memoryOnly = false;

  function getSnapshot(): Preferences {
    try {
      const target = accessStorage();
      const v2 = target.getItem(PREFERENCES_KEY);
      const key = v2 === null ? LEGACY_PREFERENCES_KEY : PREFERENCES_KEY;
      const raw = v2 === null ? target.getItem(key) : v2;
      readFailed = false;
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
      if (readable) snapshot = parsePreferences(raw);
      // Invalid JSON/collection shapes retain the last readable snapshot and bytes.
      if (key === LEGACY_PREFERENCES_KEY && writable) {
        // Another new page may have completed migration since our first read.
        if (target.getItem(PREFERENCES_KEY) !== null) return getSnapshot();
        const migrated = JSON.stringify({
          ...record,
          schemaVersion: PREFERENCES_SCHEMA_VERSION,
        });
        try {
          target.setItem(PREFERENCES_KEY, migrated);
          cachedKey = PREFERENCES_KEY;
          cachedRaw = migrated;
        } catch {
          // Keep reading the legacy data; never remove or rewrite its backup.
          // A later explicit update can retry persisting to v2.
          memoryOnly = true;
        }
      }
    } catch {
      readFailed = true;
      // Storage access failures retain the current in-memory collections.
    }
    return snapshot;
  }

  function update(patch: Patch): boolean {
    const current = getSnapshot();
    const changes = typeof patch === 'function' ? patch(current) : patch;
    snapshot = {
      ...current,
      ...changes,
      navigation: changes.navigation
        ? { ...current.navigation, ...changes.navigation }
        : current.navigation,
    };
    memoryOnly = true;
    if (readFailed || !writable) return false;
    try {
      const raw = JSON.stringify({
        ...snapshot,
        schemaVersion: PREFERENCES_SCHEMA_VERSION,
      });
      accessStorage().setItem(PREFERENCES_KEY, raw);
      cachedKey = PREFERENCES_KEY;
      cachedRaw = raw;
      memoryOnly = false;
      return true;
    } catch {
      // Do not report a failed save as persisted or discard the in-memory edit.
      return false;
    }
  }

  return { getSnapshot, update };
}
