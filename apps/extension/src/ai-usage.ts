import { browser } from 'wxt/browser';
import {
  AI_USAGE_KEY,
  parseAiUsage,
  type AiReplyMetrics,
  type AiUsageService,
} from '@oripel/core/ai-usage';

type Mutation =
  { action: 'record'; metrics: AiReplyMetrics } | { action: 'clear' };

async function mutate(command: Mutation) {
  const saved: unknown = await browser.runtime.sendMessage({
    type: 'oripel:ai-usage',
    command,
  });
  if (saved !== true) throw new Error('Usage write failed');
}

export const aiUsage: AiUsageService = {
  async read() {
    return parseAiUsage(
      (await browser.storage.local.get(AI_USAGE_KEY))[AI_USAGE_KEY],
    );
  },
  record: (metrics) => mutate({ action: 'record', metrics }),
  clear: () => mutate({ action: 'clear' }),
  subscribe(listener) {
    const change = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.hasOwn(changes, AI_USAGE_KEY)) listener();
    };
    browser.storage.onChanged.addListener(change);
    return () => browser.storage.onChanged.removeListener(change);
  },
};
