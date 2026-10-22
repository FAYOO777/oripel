import { applyAiPlan, type AiPlan } from '@fff/core/ai';
import {
  assertDataIdle,
  beginDataWrite,
  registerBackupGuard,
} from '@fff/core/data-activity';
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

// One attempt per locally generated plan, including queued/cancelled/failed writes.
const attemptedAiPlans = new WeakSet<AiPlan>();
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
    'fff-start:ai-navigation',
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
