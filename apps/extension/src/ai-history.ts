import { browser } from 'wxt/browser';
import {
  AI_HISTORY_KEY,
  type AiHistoryService,
  type HistoryData,
} from '@oripel/core/ai-history';
export const aiHistory: AiHistoryService = {
  async request(command) {
    const result = (await browser.runtime.sendMessage({
      type: 'fff-ai-history',
      command,
    })) as { data?: HistoryData; error?: string };
    if (!result?.data)
      throw new Error(result?.error || '无法保存或读取本地历史，请重试。');
    return result.data;
  },
  subscribe(listener) {
    const change = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.hasOwn(changes, AI_HISTORY_KEY))
        listener();
    };
    browser.storage.onChanged.addListener(change);
    return () => browser.storage.onChanged.removeListener(change);
  },
};
