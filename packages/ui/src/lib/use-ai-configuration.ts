import { useEffect, useState } from 'react';
import type { AiService } from '@oripel/core/ai';

export interface AiConfiguration {
  status: 'loading' | 'configured' | 'unconfigured' | 'error' | 'unavailable';
  revision: number;
}

export function useAiConfiguration(
  service: AiService | undefined,
  onKeyChange: () => void,
) {
  const [configuration, setConfiguration] = useState<AiConfiguration>({
    status: service ? 'loading' : 'unavailable',
    revision: 0,
  });
  useEffect(() => {
    if (!service) {
      setConfiguration((current) => ({ ...current, status: 'unavailable' }));
      return;
    }
    let mounted = true;
    let version = 0;
    const refresh = (changed: boolean) => {
      const token = ++version;
      if (changed) onKeyChange();
      setConfiguration((current) => ({
        revision: current.revision + Number(changed),
        status: 'loading',
      }));
      const finish = (status: AiConfiguration['status']) => {
        if (mounted && token === version)
          setConfiguration((current) => ({ ...current, status }));
      };
      void service.configured().then(
        (configured) => finish(configured ? 'configured' : 'unconfigured'),
        () => finish('error'),
      );
    };
    const stop = service.subscribe(() => refresh(true));
    refresh(false);
    return () => {
      mounted = false;
      stop();
    };
  }, [service, onKeyChange]);
  return configuration;
}
