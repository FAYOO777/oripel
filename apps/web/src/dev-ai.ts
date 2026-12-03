import type { AiUsageService } from '@oripel/core/ai-usage';
import { createAiService, type AiService } from '@oripel/core/ai';

const DEV_KEY_STORAGE = 'oripel:dev-deepseek-key:v1';
const DEV_RELAY_ENDPOINT = '/__oripel/dev-deepseek';

export function createDevAiService(usage: AiUsageService): AiService {
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return createAiService(
    {
      async read() {
        return localStorage.getItem(DEV_KEY_STORAGE) ?? '';
      },
      async save(key) {
        localStorage.setItem(DEV_KEY_STORAGE, key);
        notify();
      },
      async remove() {
        localStorage.removeItem(DEV_KEY_STORAGE);
        notify();
      },
      subscribe(listener) {
        listeners.add(listener);
        const onStorage = (event: StorageEvent) => {
          if (
            event.storageArea === localStorage &&
            event.key === DEV_KEY_STORAGE
          )
            listener();
        };
        window.addEventListener('storage', onStorage);
        return () => {
          listeners.delete(listener);
          window.removeEventListener('storage', onStorage);
        };
      },
    },
    { endpoint: DEV_RELAY_ENDPOINT, usage },
  );
}
