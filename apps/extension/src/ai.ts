import { aiUsage } from './ai-usage';
import { browser } from 'wxt/browser';
import { createAiService } from '@oripel/core/ai';

// Dedicated extension-local secret; never enters preferences, sync or backups.
const KEY = 'oripel:deepseek-key:v1';
export const aiService = createAiService(
  {
    authorize: () => {
      if (import.meta.env.BROWSER !== 'firefox') return Promise.resolve(true);
      // WXT's common Permissions type omits Firefox's documented consent field.
      const consent: Parameters<typeof browser.permissions.request>[0] & {
        data_collection: string[];
      } = {
        data_collection: [
          'authenticationInfo',
          'personalCommunications',
          'bookmarksInfo',
          'browsingActivity',
        ],
      };
      return browser.permissions.request(consent);
    },
    async read() {
      try {
        const value: unknown = (await browser.storage.local.get(KEY))[KEY];
        return typeof value === 'string' ? value : '';
      } catch {
        throw new Error('无法读取本地 API Key，请重试。');
      }
    },
    save: (key) => browser.storage.local.set({ [KEY]: key }),
    remove: () => browser.storage.local.remove(KEY),
    subscribe(listener) {
      const changed = (changes: Record<string, unknown>, area: string) => {
        if (area === 'local' && Object.hasOwn(changes, KEY)) listener();
      };
      browser.storage.onChanged.addListener(changed);
      return () => browser.storage.onChanged.removeListener(changed);
    },
  },
  { usage: aiUsage },
);
