import type { AiUsageService } from '@oripel/core/ai-usage';
import { createAiService, type AiService } from '@oripel/core/ai';
import {
  AI_PROVIDER_IDS,
  usesAiBaseUrl,
  DEFAULT_AI_PROVIDER,
  formatStoredAiKey,
  parseStoredAiKey,
  type AiProviderId,
} from '@oripel/core/ai-providers';
import { devAiRoutes } from './dev-ai-routes';

const keyStorage = (provider: AiProviderId) => `oripel:dev-${provider}-key:v1`;

export function createDevAiService(usage: AiUsageService): AiService {
  const notify = (key: string) =>
    window.dispatchEvent(
      new StorageEvent('storage', { key, storageArea: localStorage }),
    );
  return createAiService(
    {
      async read(provider = DEFAULT_AI_PROVIDER) {
        const raw = localStorage.getItem(keyStorage(provider));
        if (!raw) return '';
        try {
          return parseStoredAiKey(JSON.parse(raw)) ?? '';
        } catch {
          return raw;
        }
      },
      async save(key, provider = DEFAULT_AI_PROVIDER, baseUrl?: string) {
        const storageKey = keyStorage(provider);
        const formatted = formatStoredAiKey(provider, key, baseUrl);
        localStorage.setItem(
          storageKey,
          typeof formatted === 'string' ? formatted : JSON.stringify(formatted),
        );
        notify(storageKey);
      },
      async remove(provider = DEFAULT_AI_PROVIDER) {
        const storageKey = keyStorage(provider);
        localStorage.removeItem(storageKey);
        notify(storageKey);
      },
      subscribe(listener, provider = DEFAULT_AI_PROVIDER) {
        const storageKey = keyStorage(provider);
        const onStorage = (event: StorageEvent) => {
          if (
            event.storageArea === localStorage &&
            (event.key === storageKey || event.key === null)
          )
            listener();
        };
        window.addEventListener('storage', onStorage);
        return () => {
          window.removeEventListener('storage', onStorage);
        };
      },
    },
    {
      endpoints: Object.fromEntries(
        AI_PROVIDER_IDS.filter((provider) => !usesAiBaseUrl(provider)).map(
          (provider) => [provider, devAiRoutes(provider)],
        ),
      ),
      usage,
    },
  );
}
