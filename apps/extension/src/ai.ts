import { aiUsage } from './ai-usage';
import { browser } from 'wxt/browser';
import { createAiService } from '@oripel/core/ai';
import {
  aiHostPermission,
  DEFAULT_AI_PROVIDER,
} from '@oripel/core/ai-providers';
import { aiKeyStorageKey } from './ai-key-storage';

// Dedicated extension-local secret; never enters preferences, sync or backups.
export const aiService = createAiService(
  {
    authorize: (provider = DEFAULT_AI_PROVIDER, baseUrl) => {
      const firefox = import.meta.env.BROWSER === 'firefox';
      const origin = aiHostPermission(provider, baseUrl, firefox);
      if (!origin && provider !== DEFAULT_AI_PROVIDER)
        return Promise.resolve(false);
      const origins = origin ? { origins: [origin] } : {};
      if (!firefox)
        return origin
          ? browser.permissions.request(origins)
          : Promise.resolve(true);
      // WXT's common Permissions type omits Firefox's documented consent field.
      const consent: Parameters<typeof browser.permissions.request>[0] & {
        data_collection: string[];
      } = {
        ...origins,
        data_collection: [
          'authenticationInfo',
          'personalCommunications',
          'bookmarksInfo',
          'browsingActivity',
        ],
      };
      return browser.permissions.request(consent);
    },
    async read(provider = DEFAULT_AI_PROVIDER) {
      try {
        const key = aiKeyStorageKey(provider);
        const value: unknown = (await browser.storage.local.get(key))[key];
        return typeof value === 'string' ? value : '';
      } catch {
        throw new Error('无法读取本地 API Key，请重试。');
      }
    },
    save: (key, provider = DEFAULT_AI_PROVIDER) =>
      browser.storage.local.set({ [aiKeyStorageKey(provider)]: key }),
    remove: (provider = DEFAULT_AI_PROVIDER) =>
      browser.storage.local.remove(aiKeyStorageKey(provider)),
    subscribe(listener, provider = DEFAULT_AI_PROVIDER) {
      const key = aiKeyStorageKey(provider);
      const changed = (changes: Record<string, unknown>, area: string) => {
        if (area === 'local' && Object.hasOwn(changes, key)) listener();
      };
      browser.storage.onChanged.addListener(changed);
      return () => browser.storage.onChanged.removeListener(changed);
    },
  },
  { usage: aiUsage },
);
