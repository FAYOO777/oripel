import { aiUsage } from './ai-usage';
import { browser } from 'wxt/browser';
import { createAiService } from '@oripel/core/ai';
import {
  aiHostPermission,
  DEFAULT_AI_PROVIDER,
  formatStoredAiKey,
  parseStoredAiKey,
  type AiProviderId,
} from '@oripel/core/ai-providers';
import { aiKeyStorageKey } from './ai-key-storage';

type FirefoxPermissions = {
  origins?: string[];
  data_collection?: string[];
};

const dataCollection = [
  'authenticationInfo',
  'personalCommunications',
  'bookmarksInfo',
  'browsingActivity',
];

export function createAiAuthorizer(
  permissions: typeof browser.permissions,
  firefox: boolean,
  hasUserActivation = () => navigator.userActivation.isActive,
) {
  let firefoxSnapshot: FirefoxPermissions | undefined;
  let snapshotRevision = 0;
  async function readFirefoxPermissions() {
    const revision = ++snapshotRevision;
    const granted: FirefoxPermissions | undefined = await permissions
      .getAll()
      .catch(() => undefined);
    if (revision === snapshotRevision) firefoxSnapshot = granted;
    return granted;
  }
  const hasDataConsent = (granted?: FirefoxPermissions) =>
    dataCollection.every((name) => granted?.data_collection?.includes(name));
  if (firefox) {
    const refresh = () => {
      firefoxSnapshot = undefined;
      void readFirefoxPermissions();
    };
    permissions.onAdded.addListener(refresh);
    permissions.onRemoved.addListener(refresh);
    refresh();
  }

  return async (
    provider: AiProviderId = DEFAULT_AI_PROVIDER,
    baseUrl?: string,
  ) => {
    const origin = aiHostPermission(provider, baseUrl, firefox);
    if (!origin && provider !== DEFAULT_AI_PROVIDER) return false;
    const origins = origin ? { origins: [origin] } : {};
    if (!firefox) {
      return (
        !origin ||
        (await permissions.contains(origins)) ||
        permissions.request(origins)
      );
    }

    // Gecko requires request() before the first await of the input handler.
    // The snapshot only decides whether to prompt. Actual consent is checked below.
    const consent = { ...origins, data_collection: dataCollection };
    const checked = permissions.contains(consent).catch(() => false);
    const knownGranted =
      hasDataConsent(firefoxSnapshot) &&
      (!origin || firefoxSnapshot?.origins?.includes(origin));
    if (!knownGranted && hasUserActivation()) {
      if (!(await permissions.request(consent))) return false;
      return hasDataConsent(await readFirefoxPermissions());
    }
    return (await checked) && hasDataConsent(await readFirefoxPermissions());
  };
}

// Dedicated extension-local secret; never enters preferences, sync or backups.
export const aiService = createAiService(
  {
    authorize: createAiAuthorizer(
      browser?.permissions,
      import.meta.env?.BROWSER === 'firefox',
    ),
    async read(provider = DEFAULT_AI_PROVIDER) {
      try {
        const key = aiKeyStorageKey(provider);
        const value: unknown = (await browser.storage.local.get(key))[key];
        return parseStoredAiKey(value) ?? '';
      } catch {
        throw new Error('无法读取本地 API Key，请重试。');
      }
    },
    save: (key, provider = DEFAULT_AI_PROVIDER, baseUrl?: string) =>
      browser.storage.local.set({
        [aiKeyStorageKey(provider)]: formatStoredAiKey(provider, key, baseUrl),
      }),
    remove: (provider = DEFAULT_AI_PROVIDER) =>
      browser.storage.local.remove(aiKeyStorageKey(provider)),
    subscribe(listener, provider = DEFAULT_AI_PROVIDER) {
      const key = aiKeyStorageKey(provider);
      const changed = (changes: Record<string, unknown>, area: string) => {
        if (area === 'local' && Object.hasOwn(changes, key)) listener();
      };
      browser.storage.onChanged.addListener(changed);
      return () => browser.storage.onChanged.removeListener(changed);
    },
  },
  { usage: aiUsage },
);
