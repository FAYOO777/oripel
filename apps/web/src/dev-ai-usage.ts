import {
  AI_USAGE_KEY,
  createAiUsageRepository,
  type AiUsageService,
} from '@oripel/core/ai-usage';

export function createDevAiUsage(): AiUsageService {
  const listeners = new Set<() => void>();
  const repository = createAiUsageRepository({
    async read() {
      try {
        return JSON.parse(
          localStorage.getItem(AI_USAGE_KEY) ?? 'null',
        ) as unknown;
      } catch {
        return undefined;
      }
    },
    async write(data) {
      localStorage.setItem(AI_USAGE_KEY, JSON.stringify(data));
      for (const listener of listeners) listener();
    },
  });
  // Serialize read-modify-write across preview tabs where Web Locks are available.
  async function write(task: () => Promise<void>) {
    if (navigator.locks) await navigator.locks.request(AI_USAGE_KEY, task);
    else await task();
  }
  return {
    read: repository.read,
    record: (metrics) => write(() => repository.record(metrics)),
    clear: () => write(repository.clear),
    subscribe(listener) {
      listeners.add(listener);
      const change = (event: StorageEvent) => {
        if (
          event.storageArea === localStorage &&
          (event.key === AI_USAGE_KEY || event.key === null)
        )
          listener();
      };
      window.addEventListener('storage', change);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', change);
      };
    },
  };
}
