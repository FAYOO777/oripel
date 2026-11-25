import { aiNavigationVersion, applyAiPlan, type AiPlan } from '@oripel/core/ai';
import {
  applyAiSettingsPlan,
  type AiSettingsPlan,
} from '@oripel/core/ai-settings';
import {
  assertDataIdle,
  beginDataWrite,
  registerBackupGuard,
} from '@oripel/core/data-activity';
import { useSyncExternalStore } from 'react';
import { runAiMulti, type MultiExecutionIo } from './execute-ai-multi';
import {
  multiNavigationVersion,
  type AiMultiExecutionPlan,
} from '@oripel/core/ai-multi';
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
) {
  if (!navigator.locks) throw new Error('当前环境不支持安全执行锁。');
  return navigator.locks.request(
    'oripel:ai-navigation',
    { signal },
    async () => {
      await assertDataIdle();
      return runAiMulti(plan, signal, {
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
      });
    },
  );
}
