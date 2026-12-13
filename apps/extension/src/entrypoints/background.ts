import {
  AI_USAGE_KEY,
  createAiUsageRepository,
  parseAiReplyMetrics,
} from '@oripel/core/ai-usage';
import {
  createHistoryRepository,
  AI_HISTORY_KEY,
  type HistoryCommand,
} from '@oripel/core/ai-history';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import {
  AI_PROVIDER_IDS,
  extractStoredAiKeySecret,
} from '@oripel/core/ai-providers';
import { aiKeyStorageKey } from '../ai-key-storage';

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
      const keys = AI_PROVIDER_IDS.map(aiKeyStorageKey);
      const stored = await browser.storage.local.get(keys);
      return keys.flatMap((key) => {
        const secret = extractStoredAiKeySecret(stored[key]);
        return secret ? [secret] : [];
      });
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
  const usage = createAiUsageRepository({
    read: async () =>
      (await browser.storage.local.get(AI_USAGE_KEY))[AI_USAGE_KEY],
    write: (data) => browser.storage.local.set({ [AI_USAGE_KEY]: data }),
  });
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'oripel:ai-usage' ||
      sender.id !== browser.runtime.id ||
      sender.url?.split(/[?#]/u)[0] !==
        browser.runtime.getURL('/newtab.html') ||
      !('command' in message)
    )
      return;
    const command = message.command;
    if (!command || typeof command !== 'object' || !('action' in command))
      return;
    if (command.action === 'clear') return usage.clear().then(() => true);
    if (command.action === 'record' && 'metrics' in command) {
      const metrics = parseAiReplyMetrics(command.metrics);
      if (metrics) return usage.record(metrics).then(() => true);
    }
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
