import type { AiPlan } from '@oripel/core/ai';
import type { AiSettingsPlan } from '@oripel/core/ai-settings';
import {
  assertDataIdle,
  beginDataWrite,
  registerBackupGuard,
} from '@oripel/core/data-activity';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { MultiExecutionIo } from './execute-ai-multi';
import type { AiMultiExecutionPlan } from '@oripel/core/ai-multi';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  type Preferences,
  parsePreferences,
} from '@oripel/core/preferences';
import {
  createPreferencesStore,
  DEFAULT_SAVE_STATUS,
} from '@oripel/core/preferences-storage';

const store = createPreferencesStore(() => localStorage);
registerBackupGuard(() => store.peek().status.state !== 'saved');
export const readPreferenceBackupState = store.peek;
const listeners = new Set<() => void>();

export function refreshPreferences() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === PREFERENCES_KEY || event.key === null) refreshPreferences();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

export function updatePreferences(
  patch:
    Partial<Preferences> | ((current: Preferences) => Partial<Preferences>),
) {
  const finish = beginDataWrite();
  try {
    const persisted = store.update(patch);
    refreshPreferences();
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

export const readPreferences = store.getSnapshot;

// Other tabs reparse the record, including unchanged arrays and objects.
// Local writes usually preserve those references and take the identity path.
export function equalPreferenceValues(
  first: unknown,
  second: unknown,
): boolean {
  if (Object.is(first, second)) return true;
  if (
    !first ||
    !second ||
    typeof first !== 'object' ||
    typeof second !== 'object' ||
    Array.isArray(first) !== Array.isArray(second)
  )
    return false;
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every(
      (key) =>
        Object.hasOwn(second, key) &&
        equalPreferenceValues(
          Reflect.get(first, key),
          Reflect.get(second, key),
        ),
    )
  );
}

export function usePreferencesSelector<T>(
  selector: (preferences: Preferences) => T,
  isEqual: (previous: T, next: T) => boolean = Object.is,
): T {
  const committed = useRef<{ value: T } | null>(null);
  const [getSnapshot, getServerSnapshot] = useMemo(() => {
    let cached: { snapshot: Preferences; value: T } | undefined;
    const select = (snapshot: Preferences) => {
      if (cached?.snapshot === snapshot) return cached.value;
      const next = selector(snapshot);
      const previous = cached ?? committed.current;
      const value =
        previous && isEqual(previous.value, next) ? previous.value : next;
      cached = { snapshot, value };
      return value;
    };
    return [
      () => select(store.getSnapshot()),
      () => select(DEFAULT_PREFERENCES),
    ];
  }, [selector, isEqual]);
  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    committed.current = { value };
  }, [value]);
  return value;
}

const EMPTY_BOOKMARK_FOLDER_ICONS: Record<string, string> = {};

export function useBookmarkFolderIcons(): Record<string, string> {
  return usePreferencesSelector(
    (preferences) =>
      preferences.bookmarkFolderIcons ?? EMPTY_BOOKMARK_FOLDER_ICONS,
    equalPreferenceValues,
  );
}

// Retained hidden trees keep their last pose and catch up when shown.
export function useBookmarkFolderIds(visible = true) {
  return usePreferencesSelector(
    ({ navigation }) => (visible ? navigation.openFolderIds : undefined),
    (previous, next) =>
      next === undefined || equalPreferenceValues(previous, next),
  );
}

function retryPreferences() {
  const finish = beginDataWrite();
  try {
    const persisted = store.retry();
    refreshPreferences();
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

// One attempt per locally generated plan, including queued/cancelled/failed writes.
const attemptedAiPlans = new WeakSet<AiPlan>();
const attemptedAiSettingsPlans = new WeakSet<AiSettingsPlan>();

export async function applyAiSettings(
  plan: AiSettingsPlan,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  if (attemptedAiSettingsPlans.has(plan))
    throw new Error('该设置计划已处理，请重新生成计划。');
  attemptedAiSettingsPlans.add(plan);
  if (!navigator.locks)
    throw new Error('当前环境不支持安全执行，请使用现有设置页面。');
  return navigator.locks.request(
    'oripel:ai-navigation',
    { signal },
    async () => {
      await assertDataIdle();
      const { applyAiSettingsPlan } = await import('@oripel/core/ai-settings');
      signal.throwIfAborted();
      return updatePreferences((current) => {
        if (store.peek().status.state !== 'saved')
          throw new Error(
            '当前数据尚未保存或无法读取，请先处理未保存提示，再重新生成计划。',
          );
        return applyAiSettingsPlan(plan, current);
      });
    },
  );
}

export async function executeAiCombinedPlan(
  plan: AiPlan,
  settingsPlan: AiSettingsPlan,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  if (attemptedAiPlans.has(plan) || attemptedAiSettingsPlans.has(settingsPlan))
    throw new Error('该组合计划已处理，请重新生成计划。');
  attemptedAiPlans.add(plan);
  attemptedAiSettingsPlans.add(settingsPlan);
  if (!navigator.locks)
    throw new Error('当前环境不支持安全执行，请使用现有管理页面。');
  return navigator.locks.request(
    'oripel:ai-navigation',
    { signal },
    async () => {
      await assertDataIdle();
      const [{ applyAiPlan }, { applyAiSettingsPlan }] = await Promise.all([
        import('@oripel/core/ai'),
        import('@oripel/core/ai-settings'),
      ]);
      signal.throwIfAborted();
      return updatePreferences((current) => {
        if (store.peek().status.state !== 'saved')
          throw new Error(
            '当前数据尚未保存或无法读取，请先处理未保存提示，再重新生成计划。',
          );
        const nextNav = applyAiPlan(plan, current.navigation);
        return applyAiSettingsPlan(settingsPlan, {
          ...current,
          navigation: nextNav,
        });
      });
    },
  );
}
export async function executeAiPlan(
  plan: AiPlan,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  if (attemptedAiPlans.has(plan))
    throw new Error('该计划已处理，请重新生成计划。');
  attemptedAiPlans.add(plan);
  if (!navigator.locks)
    throw new Error('当前环境不支持安全执行，请使用现有管理页面。');
  // Serialize AI confirmations across tabs. Ordinary management keeps its existing
  // synchronous update path; always re-read within that path before projecting.
  return navigator.locks.request(
    'oripel:ai-navigation',
    { signal },
    async () => {
      await assertDataIdle();
      const { applyAiPlan } = await import('@oripel/core/ai');
      signal.throwIfAborted();
      return updatePreferences((current) => {
        if (store.peek().status.state !== 'saved')
          throw new Error(
            '当前数据尚未保存或无法读取，请先处理未保存提示，再重新生成计划。',
          );
        return { navigation: applyAiPlan(plan, current.navigation) };
      });
    },
  );
}

export async function executeAiMulti(
  plan: AiMultiExecutionPlan,
  signal: AbortSignal,
  checkpoint: MultiExecutionIo['checkpoint'],
  bookmarks?: MultiExecutionIo['bookmarks'],
  language?: import('@oripel/core/i18n').AppLanguage,
) {
  if (!navigator.locks) throw new Error('当前环境不支持安全执行锁。');
  return navigator.locks.request(
    'oripel:ai-navigation',
    { signal },
    async () => {
      await assertDataIdle();
      const [
        { applyAiPlan, aiNavigationVersion },
        { multiNavigationVersion },
        { runAiMulti },
      ] = await Promise.all([
        import('@oripel/core/ai'),
        import('@oripel/core/ai-multi'),
        import('./execute-ai-multi'),
      ]);
      signal.throwIfAborted();
      return runAiMulti(
        plan,
        signal,
        {
          ...(bookmarks ? { bookmarks } : {}),
          read() {
            const raw = localStorage.getItem(PREFERENCES_KEY);
            // A fresh installation legitimately has no preference record yet.
            if (raw === null) return DEFAULT_PREFERENCES.navigation;
            if (JSON.parse(raw).schemaVersion !== 2)
              throw new Error('无法读取当前持久化偏好，请重新生成。');
            return parsePreferences(raw).navigation;
          },
          writable: () => store.getSaveStatus().state === 'saved',
          write: (step) =>
            updatePreferences((current) => {
              if (
                store.getSaveStatus().state !== 'saved' ||
                multiNavigationVersion(current.navigation) !==
                  multiNavigationVersion(JSON.parse(step.baseNavigation))
              )
                throw new Error('数据已变化，拒绝当前步骤。');
              return {
                navigation: applyAiPlan(
                  {
                    ...step,
                    baseNavigation: aiNavigationVersion(current.navigation),
                  },
                  current.navigation,
                ),
              };
            }),
          checkpoint,
        },
        language,
      );
    },
  );
}
