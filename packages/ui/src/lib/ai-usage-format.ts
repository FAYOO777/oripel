import type { AiReplyMetrics } from '@oripel/core/ai-usage';
import type { I18n } from './use-i18n';

export function aiUsageFormat({ t, language }: Pick<I18n, 't' | 'language'>) {
  const number = new Intl.NumberFormat(language).format;
  const decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 1 })
    .format;
  return {
    number,
    duration: (ms: number) =>
      t('ai.usage.seconds', { value: decimal(ms / 1000) }),
    tokens: (value: number) => t('ai.usage.tokens', { value: number(value) }),
    breakdown: (metrics: Omit<AiReplyMetrics, 'durationMs'>) => {
      const { promptTokens, completionTokens, reasoningTokens, cachedTokens } =
        metrics;
      return [
        promptTokens === undefined
          ? ''
          : t('ai.usage.input', { value: number(promptTokens) }),
        completionTokens === undefined
          ? ''
          : t('ai.usage.output', { value: number(completionTokens) }),
        reasoningTokens === undefined
          ? ''
          : t('ai.usage.reasoning', { value: number(reasoningTokens) }),
        cachedTokens === undefined
          ? ''
          : t('ai.usage.cached', { value: number(cachedTokens) }),
      ]
        .filter(Boolean)
        .join(' · ');
    },
  };
}
