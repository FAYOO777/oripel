import type { AiProviderId } from '@oripel/core/ai-providers';

export function devAiRoutes(provider: AiProviderId) {
  const chatEndpoint = `/__oripel/dev-${provider}`;
  return { chatEndpoint, modelsEndpoint: `${chatEndpoint}/models` };
}
