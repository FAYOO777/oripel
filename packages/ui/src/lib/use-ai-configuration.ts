import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AiService } from '@oripel/core/ai';
import {
  AI_PROVIDERS,
  aiModelId,
  aiEndpoints,
  usesAiBaseUrl,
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
  status:
    | 'loading'
    | 'configured'
    | 'unconfigured'
    | 'mismatch'
    | 'error'
    | 'unavailable';
  revision: number;
  providerId: AiProviderId;
  boundBaseUrl?: string | undefined;
}

export interface AiConfiguration extends KeyConfiguration {
  baseUrl: string | undefined;
  canConnect: boolean;
  ready: boolean;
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
  const baseUrl = usePreferencesSelector(({ aiProvider, aiBaseUrls }) => {
    const provider = aiProviderId(aiProvider);
    return usesAiBaseUrl(provider) ? aiBaseUrls?.[provider] : undefined;
  });
  const [configuration, setConfiguration] = useState<KeyConfiguration>({
    status: service ? 'loading' : 'unavailable',
    revision: 0,
    providerId,
  });
  const scope = JSON.stringify([providerId, baseUrl]);
  const previousScope = useRef(scope);
  const [cached, setCached] = useState<
    Partial<Record<string, readonly string[]>>
  >({});
  const rememberModels = useCallback(
    (provider: AiProviderId, models: readonly string[]) =>
      setCached((current) => ({
        ...current,
        [JSON.stringify([provider, baseUrl])]: models,
      })),
    [baseUrl],
  );
  useEffect(() => {
    if (previousScope.current !== scope) {
      previousScope.current = scope;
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
          delete next[scope];
          return next;
        });
      }
      setConfiguration((current) => ({
        revision: current.revision + Number(changed),
        status: 'loading',
        providerId,
      }));
      const finish = (
        status: KeyConfiguration['status'],
        boundBaseUrl?: string,
      ) => {
        if (mounted && token === version)
          setConfiguration((current) => ({
            ...current,
            status,
            boundBaseUrl,
          }));
      };
      const inspect: Promise<{
        configured: boolean;
        mismatch: boolean;
        boundBaseUrl?: string;
      }> = service.inspectKey
        ? service.inspectKey(providerId, baseUrl)
        : service
            .configured(providerId)
            .then((configured) => ({ configured, mismatch: false }));
      void inspect.then(
        (result) =>
          finish(
            result.configured
              ? result.mismatch
                ? 'mismatch'
                : 'configured'
              : 'unconfigured',
            result.boundBaseUrl,
          ),
        () => finish('error'),
      );
    };
    const stop = service.subscribe(() => refresh(true), providerId);
    refresh(false);
    return () => {
      mounted = false;
      stop();
    };
  }, [service, onKeyChange, providerId, scope]);
  return useMemo<AiConfiguration>(() => {
    const status = !service
      ? 'unavailable'
      : configuration.providerId === providerId
        ? configuration.status
        : 'loading';
    const provider = AI_PROVIDERS[providerId];
    const canConnect = Boolean(
      aiEndpoints(providerId, baseUrl) &&
      (status === 'configured' ||
        (!provider.requiresKey && status === 'unconfigured')),
    );
    return {
      ...configuration,
      providerId,
      status,
      baseUrl,
      canConnect,
      ready: canConnect && Boolean(model),
      model,
      models: [
        ...new Set([...(cached[scope] ?? provider.fallbackModels), model]),
      ].filter(Boolean),
      rememberModels,
    };
  }, [
    configuration,
    providerId,
    service,
    baseUrl,
    model,
    cached,
    scope,
    rememberModels,
  ]);
}
