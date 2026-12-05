import type { AiProviderId } from '@oripel/core/ai-providers';

export function aiKeyStorageKey(provider: AiProviderId): string {
  return `oripel:${provider}-key:v1`;
}
