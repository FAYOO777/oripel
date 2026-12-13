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
      'gpt-5.1',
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

export interface AiStoredKeyRecord {
  key: string;
  baseUrl?: string;
}

export function effectiveAiBaseUrl(
  provider: AiProviderId,
  baseUrl?: string,
): string | undefined {
  if (!usesAiBaseUrl(provider)) return;
  if (provider === 'ollama' && baseUrl === undefined)
    return normalizeAiBaseUrl(OLLAMA_DEFAULT_BASE_URL);
  return normalizeAiBaseUrl(baseUrl);
}

export function parseStoredAiKey(raw: unknown): AiStoredKeyRecord | undefined {
  if (typeof raw === 'string') return raw ? { key: raw } : undefined;
  if (!raw || typeof raw !== 'object') return;
  const record = raw as { key?: unknown; baseUrl?: unknown };
  if (typeof record.key !== 'string' || !record.key) return;
  const baseUrl = normalizeAiBaseUrl(record.baseUrl);
  return baseUrl ? { key: record.key, baseUrl } : { key: record.key };
}

export function extractStoredAiKeySecret(raw: unknown): string {
  return parseStoredAiKey(raw)?.key ?? '';
}

export function formatStoredAiKey(
  provider: AiProviderId,
  key: string,
  baseUrl?: string,
): string | { key: string; baseUrl: string } {
  const bound = effectiveAiBaseUrl(provider, baseUrl);
  return bound ? { key, baseUrl: bound } : key;
}

export type AiThinkingParamStyle =
  'none' | 'deepseek' | 'openai-reasoning-effort';
export type AiMaxTokensField = 'max_tokens' | 'max_completion_tokens';

export interface AiCapabilities {
  /** Whether the UI exposes a user-facing thinking toggle. */
  supportsThinkingToggle: boolean;
  /** Request body parameter style for controlling thinking/reasoning. */
  thinkingParam: AiThinkingParamStyle;
  /** Whether tool_choice can be omitted ('auto') when thinking is inactive; false forces required tool_choice. */
  autoToolWithoutThinking: boolean;
  /** Token limit field name in chat completions request body. */
  maxTokensField: AiMaxTokensField;
  /** Max tokens for planning/multi-step requests when thinking is off. */
  planningMaxTokens: number;
  /** Max tokens when thinking is active. */
  thinkingMaxTokens: number;
  /** Max tokens for single-shot non-planning requests. */
  singleMaxTokens: number;
  /** Request timeout in ms when planning with autoTool. */
  planningTimeoutMs: number;
  /** Request timeout in ms otherwise. */
  defaultTimeoutMs: number;
  /** Whether finish_reason === 'stop' is accepted for non-planning tool calls. */
  allowStopOnToolCall: boolean;
  /** Optional session header name required by the provider. */
  sessionHeader?: 'x-opencode-session';
}

const DEFAULT_AI_CAPABILITIES: AiCapabilities = {
  supportsThinkingToggle: false,
  thinkingParam: 'none',
  autoToolWithoutThinking: true,
  maxTokensField: 'max_tokens',
  planningMaxTokens: 12_000,
  thinkingMaxTokens: 24_000,
  singleMaxTokens: 1200,
  planningTimeoutMs: 90_000,
  defaultTimeoutMs: 30_000,
  allowStopOnToolCall: true,
};

/** Resolve request and UI capability policy for a provider and model. */
export function resolveAiCapabilities(
  providerId: string | undefined,
  model?: string,
): AiCapabilities {
  if (!isAiProviderId(providerId)) return DEFAULT_AI_CAPABILITIES;
  const normalizedModel = typeof model === 'string' ? model.trim() : '';
  if (providerId === 'deepseek') {
    return {
      ...DEFAULT_AI_CAPABILITIES,
      supportsThinkingToggle: true,
      thinkingParam: 'deepseek',
      autoToolWithoutThinking: false,
      allowStopOnToolCall: false,
    };
  }
  if (providerId === 'openai') {
    if (normalizedModel === 'gpt-5.1') {
      return {
        ...DEFAULT_AI_CAPABILITIES,
        supportsThinkingToggle: true,
        thinkingParam: 'openai-reasoning-effort',
        maxTokensField: 'max_completion_tokens',
      };
    }
    return {
      ...DEFAULT_AI_CAPABILITIES,
      maxTokensField: 'max_completion_tokens',
    };
  }
  if (providerId === 'opencode-go') {
    return {
      ...DEFAULT_AI_CAPABILITIES,
      sessionHeader: 'x-opencode-session',
    };
  }
  return DEFAULT_AI_CAPABILITIES;
}
