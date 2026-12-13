import {
  translate,
  type AppLanguage,
  type MessageKey,
  type TranslationParams,
} from './i18n';

export class AiNoChangeError extends Error {
  constructor(
    readonly key: Extract<MessageKey, `ai.noChange.${string}`>,
    readonly params?: TranslationParams,
    language: AppLanguage = 'zh-CN',
  ) {
    super(translate(language, key, params));
  }
}

export class AiKeyError extends Error {
  constructor(
    readonly key: Extract<MessageKey, `ai.error.${string}`>,
    readonly params?: TranslationParams,
    language: AppLanguage = 'zh-CN',
  ) {
    super(translate(language, key, params));
  }
}
