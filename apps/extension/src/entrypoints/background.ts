import {
  createHistoryRepository,
  AI_HISTORY_KEY,
  type HistoryCommand,
} from '@oripel/core/ai-history';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

export default defineBackground(() => {
  // Only a random installation/profile namespace is stored, never bookmark data.
  // A single background owns initialization, avoiding first-tab creation races.
  const history = createHistoryRepository({
    read: async () =>
      (await browser.storage.local.get(AI_HISTORY_KEY))[AI_HISTORY_KEY],
    write: async (data) => {
      await browser.storage.local.set({ [AI_HISTORY_KEY]: data });
    },
    key: async () => {
      const v = (await browser.storage.local.get('fff-start:deepseek-key:v1'))[
        'fff-start:deepseek-key:v1'
      ];
      return typeof v === 'string' ? v : '';
    },
  });
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'fff-ai-history'
    )
      return;
    if (
      sender.id !== browser.runtime.id ||
      sender.url?.split(/[?#]/u)[0] !== browser.runtime.getURL('/newtab.html')
    )
      return Promise.resolve({ error: '历史仅供新标签页使用。' });
    return history((message as unknown as { command: HistoryCommand }).command)
      .then((data) => ({ data }))
      .catch((error: unknown) => ({
        error:
          error instanceof Error &&
          /历史|会话|单轮|API Key/u.test(error.message)
            ? error.message
            : '无法保存或读取本地历史，请重试。',
      }));
  });
  let scope: Promise<string> | undefined;
  browser.runtime.onMessage.addListener((message: unknown) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'fff-bookmark-scope'
    )
      return;
    scope ??= browser.storage.local
      .get('bookmarkProfileScope')
      .then(async (value) => {
        if (
          typeof value.bookmarkProfileScope === 'string' &&
          value.bookmarkProfileScope
        )
          return value.bookmarkProfileScope;
        const id = crypto.randomUUID();
        await browser.storage.local.set({ bookmarkProfileScope: id });
        return id;
      })
      .catch((error: unknown) => {
        scope = undefined;
        throw error;
      });
    return scope;
  });
});
