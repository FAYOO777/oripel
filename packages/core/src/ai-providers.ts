export interface AiProvider {
  name: string;
  chatEndpoint: string;
  modelsEndpoint: string;
  defaultModel: string;
  fallbackModels: readonly string[];
  supportsDeepSeekThinking: boolean;
  optionalHostPermission: string | undefined;
}

export const AI_PROVIDERS = {
  deepseek: {
    name: 'DeepSeek',
    chatEndpoint: 'https://api.deepseek.com/chat/completions',
    modelsEndpoint: 'https://api.deepseek.com/models',
    defaultModel: 'deepseek-flash',
    fallbackModels: ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner'],
    supportsDeepSeekThinking: true,
    optionalHostPermission: undefined,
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
    optionalHostPermission: 'https://opencode.ai/*',
  },
} as const satisfies Record<string, AiProvider>;

export type AiProviderId = keyof typeof AI_PROVIDERS;
export type AiModels = Partial<Record<AiProviderId, string>>;

export interface AiModelSelection {
  provider?: AiProviderId;
  model?: string;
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
