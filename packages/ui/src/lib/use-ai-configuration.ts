import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AiService } from '@oripel/core/ai';
import {
  AI_PROVIDERS,
  aiModelId,
  aiProviderId,
  isAiModelId,
  type AiProviderId,
} from '@oripel/core/ai-providers';
import { updatePreferences, usePreferencesSelector } from './use-preferences';

export function selectAiModel(provider: AiProviderId, model: string) {
  if (!isAiModelId(model)) return;
  updatePreferences((current) =>
    aiProviderId(current.aiProvider) === provider
      ? { aiModels: { ...current.aiModels, [provider]: model } }
      : {},
  );
}

interface KeyConfiguration {
  status: 'loading' | 'configured' | 'unconfigured' | 'error' | 'unavailable';
  revision: number;
  providerId: AiProviderId;
}

export interface AiConfiguration extends KeyConfiguration {
  model: string;
  models: readonly string[];
  rememberModels(provider: AiProviderId, models: readonly string[]): void;
}

export function useAiConfiguration(
  service: AiService | undefined,
  onKeyChange: () => void,
) {
  const providerId = usePreferencesSelector(({ aiProvider }) =>
    aiProviderId(aiProvider),
  );
  const model = usePreferencesSelector(({ aiProvider, aiModels }) => {
    const provider = aiProviderId(aiProvider);
    return aiModelId(provider, aiModels?.[provider]);
  });
  const [configuration, setConfiguration] = useState<KeyConfiguration>({
    status: service ? 'loading' : 'unavailable',
    revision: 0,
    providerId,
  });
  const previousProvider = useRef(providerId);
  const [cached, setCached] = useState<
    Partial<Record<AiProviderId, readonly string[]>>
  >({});
  const rememberModels = useCallback(
    (provider: AiProviderId, models: readonly string[]) =>
      setCached((current) => ({ ...current, [provider]: models })),
    [],
  );
  useEffect(() => {
    if (previousProvider.current !== providerId) {
      previousProvider.current = providerId;
      onKeyChange();
    }
    if (!service) {
      setConfiguration((current) => ({
        ...current,
        providerId,
        status: 'unavailable',
      }));
      return;
    }
    let mounted = true;
    let version = 0;
    const refresh = (changed: boolean) => {
      const token = ++version;
      if (changed) {
        onKeyChange();
        setCached((current) => {
          const next = { ...current };
          delete next[providerId];
          return next;
        });
      }
      setConfiguration((current) => ({
        revision: current.revision + Number(changed),
        status: 'loading',
        providerId,
      }));
      const finish = (status: KeyConfiguration['status']) => {
        if (mounted && token === version)
          setConfiguration((current) => ({ ...current, status }));
      };
      void service.configured(providerId).then(
        (configured) => finish(configured ? 'configured' : 'unconfigured'),
        () => finish('error'),
      );
    };
    const stop = service.subscribe(() => refresh(true), providerId);
    refresh(false);
    return () => {
      mounted = false;
      stop();
    };
  }, [service, onKeyChange, providerId]);
  return useMemo<AiConfiguration>(
    () => ({
      ...configuration,
      providerId,
      status: !service
        ? 'unavailable'
        : configuration.providerId === providerId
          ? configuration.status
          : 'loading',
      model,
      models: [
        ...new Set([
          ...(cached[providerId] ?? AI_PROVIDERS[providerId].fallbackModels),
          model,
        ]),
      ],
      rememberModels,
    }),
    [configuration, providerId, service, model, cached, rememberModels],
  );
}
