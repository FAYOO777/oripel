export interface AiProvider {
  name: string;
  chatEndpoint: string;
  modelsEndpoint: string;
  defaultModel: string;
  fallbackModels: readonly string[];
  supportsDeepSeekThinking: boolean;
  requiresKey: boolean;
  headers?: Readonly<Record<string, string>>;
}

export const OLLAMA_DEFAULT_BASE_URL = 'http://localhost:11434/v1';

export const AI_PROVIDERS = {
  deepseek: {
    name: 'DeepSeek',
    chatEndpoint: 'https://api.deepseek.com/chat/completions',
    modelsEndpoint: 'https://api.deepseek.com/models',
    defaultModel: 'deepseek-flash',
    fallbackModels: ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner'],
    supportsDeepSeekThinking: true,
    requiresKey: true,
  },
  'opencode-go': {
    name: 'OpenCode Go',
    chatEndpoint: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
    modelsEndpoint: 'https://opencode.ai/inference/go/v1/models',
    defaultModel: 'deepseek-v4.1-flash',
    fallbackModels: [
      'deepseek-v4.1-flash',
      'deepseek-v4-pro',
      'kimi-k3.1-pro',
      'kimi-k3',
      'glm-5.4',
      'glm-5.3-flash',
      'qwen4-max',
      'qwen3.8-max',
      'minimax-m4',
      'minimax-m3',
      'mimo-v2.6-pro',
      'mimo-v2.6-flash',
      'gpt-6-luna',
      'claude-haiku-5-5',
      'gemini-4-argon',
      'grok-4.7',
    ],
    supportsDeepSeekThinking: false,
    requiresKey: true,
  },
  openai: {
    name: 'OpenAI',
    chatEndpoint: 'https://api.openai.com/v1/chat/completions',
    modelsEndpoint: 'https://api.openai.com/v1/models',
    defaultModel: 'gpt-4.1-mini',
    fallbackModels: [
      'gpt-4.1-mini',
      'gpt-4.1',
      'gpt-4o-mini',
      'gpt-4o',
      'o4-mini',
    ],
    supportsDeepSeekThinking: false,
    requiresKey: true,
  },
  gemini: {
    name: 'Google Gemini',
    chatEndpoint:
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    modelsEndpoint:
      'https://generativelanguage.googleapis.com/v1beta/openai/models',
    defaultModel: 'gemini-2.5-flash',
    fallbackModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    supportsDeepSeekThinking: false,
    requiresKey: true,
  },
  openrouter: {
    name: 'OpenRouter',
    chatEndpoint: 'https://openrouter.ai/api/v1/chat/completions',
    modelsEndpoint: 'https://openrouter.ai/api/v1/models',
    defaultModel: 'openai/gpt-4.1-mini',
    fallbackModels: [
      'openai/gpt-4.1-mini',
      'anthropic/claude-sonnet-4',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
    supportsDeepSeekThinking: false,
    requiresKey: true,
    headers: {
      'HTTP-Referer': 'https://github.com/FAYOO777/oripel',
      'X-Title': 'Oripel',
    },
  },
  ollama: {
    name: 'Ollama',
    chatEndpoint: `${OLLAMA_DEFAULT_BASE_URL}/chat/completions`,
    modelsEndpoint: `${OLLAMA_DEFAULT_BASE_URL}/models`,
    defaultModel: 'qwen2.5:7b',
    fallbackModels: ['qwen2.5:7b', 'llama3.2', 'deepseek-r1:8b', 'gemma3'],
    supportsDeepSeekThinking: false,
    requiresKey: false,
  },
  custom: {
    name: 'Custom OpenAI-compatible',
    chatEndpoint: '',
    modelsEndpoint: '',
    defaultModel: '',
    fallbackModels: [],
    supportsDeepSeekThinking: false,
    requiresKey: false,
  },
} as const satisfies Record<string, AiProvider>;

export type AiProviderId = keyof typeof AI_PROVIDERS;
export type AiModels = Partial<Record<AiProviderId, string>>;

export interface AiModelSelection {
  provider?: AiProviderId;
  model?: string;
  baseUrl?: string | undefined;
}

export const DEFAULT_AI_PROVIDER = 'deepseek' satisfies AiProviderId;

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && Object.hasOwn(AI_PROVIDERS, value);
}

export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDERS).filter(isAiProviderId);

export function isAiModelId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/u.test(value)
  );
}

export function aiProviderId(value: unknown): AiProviderId {
  return isAiProviderId(value) ? value : DEFAULT_AI_PROVIDER;
}

export function aiModelId(provider: AiProviderId, value: unknown): string {
  return isAiModelId(value) ? value : AI_PROVIDERS[provider].defaultModel;
}

export function createOpenCodeSessionId(): string {
  return `ses_${crypto.randomUUID().replaceAll('-', '')}`;
}

export type AiBaseUrlProvider = 'ollama' | 'custom';
export type AiBaseUrls = Partial<Record<AiBaseUrlProvider, string>>;

export function usesAiBaseUrl(provider: string): provider is AiBaseUrlProvider {
  return provider === 'ollama' || provider === 'custom';
}

export function normalizeAiBaseUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const text = value.trim();
  if (!/^https?:\/\/[^/\s]+/iu.test(text) || /[\s\p{Cc}\\?#]/u.test(text))
    return;
  const url = URL.parse(text);
  if (!url || url.username || url.password || url.hostname.includes('*'))
    return;
  if (
    url.protocol !== 'https:' &&
    (url.protocol !== 'http:' ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    return;
  const path = url.pathname
    .replace(/\/+$/u, '')
    .replace(/\/(?:chat\/completions|models)$/u, '')
    .replace(/\/+$/u, '');
  return url.origin + path;
}

export function aiEndpoints(provider: AiProviderId, baseUrl?: string) {
  if (
    !usesAiBaseUrl(provider) ||
    (provider === 'ollama' && baseUrl === undefined)
  ) {
    const { chatEndpoint, modelsEndpoint } = AI_PROVIDERS[provider];
    return { chatEndpoint, modelsEndpoint };
  }
  const base = normalizeAiBaseUrl(baseUrl);
  return base
    ? {
        chatEndpoint: `${base}/chat/completions`,
        modelsEndpoint: `${base}/models`,
      }
    : undefined;
}

export function aiHostPermission(
  provider: AiProviderId,
  baseUrl?: string,
  firefox = false,
) {
  if (provider === DEFAULT_AI_PROVIDER) return;
  const endpoint = aiEndpoints(provider, baseUrl)?.chatEndpoint;
  if (!endpoint) return;
  const url = new URL(endpoint);
  // Firefox match patterns accept a host without a port.
  return firefox ? `${url.protocol}//${url.hostname}/*` : `${url.origin}/*`;
}
