import { AiHabitsSettings } from './ai-habits-settings';
import type { AiSettingsFocusRequest } from './settings-content';
import { SettingsMarginRow } from './settings-margin-note';
import type { AiUsageService } from '@oripel/core/ai-usage';
import { AiUsageSettings } from './ai-usage-chart';
import { useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { motionTiming } from '../lib/motion';
import { useReducedMotion } from '../lib/category-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MoreHorizontal,
  ExternalLink,
  Square,
} from 'lucide-react';
import {
  AiPermissionError,
  type AiConnectionTestResult,
  type AiService,
} from '@oripel/core/ai';
import {
  selectAiModel,
  type AiConfiguration,
} from '../lib/use-ai-configuration';
import {
  AI_PROVIDERS,
  aiEndpoints,
  normalizeAiBaseUrl,
  usesAiBaseUrl,
  OLLAMA_DEFAULT_BASE_URL,
  type AiBaseUrlProvider,
  type AiProviderId,
  AI_PROVIDER_IDS,
  isAiModelId,
  isAiProviderId,
  resolveAiCapabilities,
} from '@oripel/core/ai-providers';
import type { MessageKey } from '@oripel/core/i18n';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';
import {
  AI_HISTORY_EXECUTION_LOCK,
  type useAiHistory,
} from '../lib/use-ai-history';
import {
  usePreferencesSelector,
  updatePreferences,
} from '../lib/use-preferences';
import { useBookmarks } from '../lib/bookmark-context';
import { Button } from './button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Input } from './input';
import { Label } from './label';
import { Switch } from './switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from './dialog';

type Feedback = {
  message: string;
  failed?: boolean;
  details?: AiConnectionTestResult;
};

type FocusRequest = {
  from: HTMLElement | null;
  to: 'input' | 'replace' | 'more' | 'test';
};

const keyStatusKeys: Record<AiConfiguration['status'], MessageKey> = {
  loading: 'ai.settings.key.loading',
  configured: 'ai.settings.key.configured',
  unconfigured: 'ai.settings.key.unconfigured',
  mismatch: 'ai.settings.key.mismatch',
  error: 'ai.settings.key.error',
  unavailable: 'ai.settings.key.unavailable',
};

export function AiSettings({
  service,
  history,
  usage,
  configuration,
  active,
  displayed,
  focusRequest,
}: {
  service: AiService | undefined;
  history: ReturnType<typeof useAiHistory>;
  usage?: AiUsageService | undefined;
  configuration: AiConfiguration;
  active: boolean;
  displayed: boolean;
  focusRequest: AiSettingsFocusRequest | null;
}) {
  const { t, language } = useI18n();
  const { providerId, model } = configuration;
  const provider = AI_PROVIDERS[providerId];
  const capabilities = resolveAiCapabilities(providerId, model);
  const reduceMotion = useReducedMotion();
  const connectionRegion = useRef<HTMLDivElement>(null);
  const modelRegion = useRef<HTMLDivElement>(null);
  const guideRegion = useRef<HTMLDivElement>(null);
  const previousProvider = useRef(providerId);
  const clearHistoryButton = useRef<HTMLButtonElement>(null);
  const handledHistoryFocus = useRef(0);
  useEffect(() => {
    if (
      focusRequest?.section !== 'history' ||
      handledHistoryFocus.current === focusRequest.revision
    )
      return;
    const button = clearHistoryButton.current;
    if (!button) return;
    handledHistoryFocus.current = focusRequest.revision;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: 'nearest' });
  }, [focusRequest]);
  useLayoutEffect(() => {
    const changed = previousProvider.current !== providerId;
    previousProvider.current = providerId;
    if (!active || !changed || reduceMotion) return;
    const nodes = [
      connectionRegion.current,
      modelRegion.current,
      guideRegion.current,
    ];
    const animations = nodes.flatMap((node) =>
      node
        ? [
            node.animate(
              [
                { opacity: 0.38, transform: 'translateY(4px)' },
                { opacity: 1, transform: 'none' },
              ],
              motionTiming(node, 'provider'),
            ),
          ]
        : [],
    );
    return () => animations.forEach((animation) => animation.cancel());
  }, [providerId, reduceMotion, active]);

  const aiThinking = usePreferencesSelector(
    (prefs) => prefs.aiThinking !== false,
  );
  const aiShareCatalog = usePreferencesSelector(
    (prefs) => prefs.aiShareCatalog,
  );
  const aiShareBookmarks = usePreferencesSelector(
    (prefs) => prefs.aiShareBookmarks,
  );
  const bookmarks = useBookmarks();
  const [deleteKeyOpen, setDeleteKeyOpen] = useState(false);
  const deleteOnClose = useRef<AiProviderId | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearFeedback, setClearFeedback] = useState<Feedback | null>(null);
  const sessionCount = history.data?.sessions.length;
  const [key, setKey] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [mutation, setMutation] = useState<'save' | 'delete' | 'rebind' | null>(
    null,
  );
  const [keyError, setKeyError] = useState('');
  const [testResult, setTestResult] = useState<Feedback | null>(null);
  const [testing, setTesting] = useState(false);
  const activeTest = useRef<AbortController | null>(null);
  const changingKey = useRef(false);
  const keyInput = useRef<HTMLInputElement>(null);
  const testButton = useRef<HTMLButtonElement>(null);
  const replaceButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<FocusRequest | null>(null);
  const testFeedback = useRef<HTMLDivElement>(null);
  const configured = configuration.status === 'configured';
  const mismatch = configuration.status === 'mismatch';
  const hasStoredKey = configured || mismatch;
  const { baseUrl, ready } = configuration;
  const showForm =
    configuration.status === 'unconfigured' || (hasStoredKey && replacing);
  const busy = Boolean(mutation) || testing;

  const [scope, setScope] = useState({
    displayed,
    service,
    providerId,
    revision: configuration.revision,
    baseUrl,
  });
  if (
    scope.displayed !== displayed ||
    scope.service !== service ||
    scope.providerId !== providerId ||
    scope.baseUrl !== baseUrl ||
    scope.revision !== configuration.revision
  ) {
    setScope({
      displayed,
      service,
      providerId,
      revision: configuration.revision,
      baseUrl,
    });
    setTestResult(null);
    setTesting(false);
    if (
      !displayed ||
      scope.service !== service ||
      scope.providerId !== providerId ||
      scope.revision !== configuration.revision
    ) {
      setKey('');
      setReplacing(false);
      setKeyError('');
      setDeleteKeyOpen(false);
      if (!displayed) setClearOpen(false);
    }
  }

  useLayoutEffect(() => {
    return () => {
      activeTest.current?.abort();
      activeTest.current = null;
    };
  }, [configuration.revision, providerId, baseUrl, displayed, service]);

  useLayoutEffect(() => {
    if (!active) restoreFocus.current = null;
    const request = restoreFocus.current;
    if (!active || busy || !request) return;
    const target = {
      input: keyInput.current,
      replace: replaceButton.current,
      more: moreButton.current,
      test: testButton.current,
    }[request.to];
    const focused = document.activeElement;
    if (
      focused !== document.body &&
      focused !== request.from &&
      focused !== target
    ) {
      restoreFocus.current = null;
      return;
    }
    if (!target || target.disabled) return;
    restoreFocus.current = null;
    target.focus({ preventScroll: request.to === 'test' });
    if (request.to === 'test' && testResult)
      testFeedback.current?.scrollIntoView({ block: 'nearest' });
  });

  function changeReplacement(expanded: boolean, from: HTMLButtonElement) {
    restoreFocus.current = { from, to: expanded ? 'input' : 'replace' };
    setKey('');
    setKeyError('');
    setReplacing(expanded);
  }

  async function updateKey(
    action: 'save' | 'delete' | 'rebind',
    from: HTMLElement | null,
  ) {
    if (!service || changingKey.current || activeTest.current || !active)
      return;
    const focus: FocusRequest = {
      from,
      to: action === 'delete' ? 'input' : 'replace',
    };
    restoreFocus.current = focus;
    changingKey.current = true;
    setMutation(action);
    setKeyError('');
    try {
      if (action === 'save') await service.saveKey(key, providerId, baseUrl);
      else if (action === 'rebind') {
        if (!service.rebindKey) throw new Error(t('ai.settings.failed'));
        await service.rebindKey(
          providerId,
          baseUrl,
          configuration.boundBaseUrl ?? null,
        );
      } else await service.deleteKey(providerId);
      setKey('');
      setReplacing(false);
      setTestResult(null);
    } catch (cause) {
      focus.to = action === 'save' ? 'input' : 'more';
      setKeyError(localizedError(cause, language, t('ai.settings.failed')));
    } finally {
      changingKey.current = false;
      setMutation(null);
    }
  }

  async function testConnection(from: HTMLButtonElement) {
    if (
      !service ||
      !ready ||
      changingKey.current ||
      activeTest.current ||
      !active
    )
      return;
    const controller = new AbortController();
    activeTest.current = controller;
    restoreFocus.current = { from, to: 'test' };
    setTesting(true);
    setTestResult(null);
    try {
      const details = await service.testConnection(
        controller.signal,
        language,
        {
          provider: providerId,
          model: configuration.model,
          baseUrl,
        },
      );
      if (activeTest.current === controller)
        setTestResult({
          message: t('ai.settings.testSuccess'),
          details,
        });
    } catch (cause) {
      if (activeTest.current === controller)
        setTestResult({
          message:
            cause instanceof AiPermissionError
              ? cause.message
              : localizedError(cause, language, t('ai.settings.testFailed')),
          failed: true,
        });
    } finally {
      if (activeTest.current === controller) {
        activeTest.current = null;
        setTesting(false);
      }
    }
  }

  function cancelTest(from: HTMLButtonElement) {
    activeTest.current?.abort();
    activeTest.current = null;
    restoreFocus.current = { from, to: 'test' };
    setTesting(false);
    setTestResult({ message: t('ai.settings.testCancelled') });
  }

  async function clearSessions() {
    if (clearing) return;
    setClearing(true);
    setClearFeedback(null);
    try {
      if (!navigator.locks) throw new Error(t('ai.settings.noLocks'));
      const removed = await navigator.locks.request(
        AI_HISTORY_EXECUTION_LOCK,
        { ifAvailable: true },
        (lock) => {
          if (!lock) throw new Error(t('ai.settings.lockBusy'));
          return history.remove(null);
        },
      );
      setClearFeedback(
        removed
          ? { message: t('ai.settings.cleared') }
          : { message: t('ai.settings.clearFailed'), failed: true },
      );
    } catch (cause) {
      setClearFeedback({
        failed: true,
        message: localizedError(cause, language, t('ai.settings.clearFailed')),
      });
    } finally {
      setClearOpen(false);
      setClearing(false);
    }
  }

  const details = testResult?.details;
  const providerName =
    providerId === 'custom' ? t('ai.settings.customProvider') : provider.name;
  const endpoint = aiEndpoints(providerId, baseUrl)?.chatEndpoint;
  const host = endpoint ? new URL(endpoint).host : '';
  const statusDotClass =
    configuration.status === 'configured'
      ? 'bg-status-success'
      : configuration.status === 'error' || mismatch
        ? 'bg-destructive'
        : 'bg-muted-foreground/45';
  const statusBadgeText: Record<AiConfiguration['status'], string> = {
    loading: t('ai.settings.status.loading'),
    configured: t('ai.settings.status.configured'),
    unconfigured: t('ai.settings.status.unconfigured'),
    mismatch: t('ai.settings.status.mismatch'),
    error: t('ai.settings.status.error'),
    unavailable: t('ai.settings.status.unavailable'),
  };
  const sections = {
    service: (
      <section aria-labelledby="ai-service-title">
        <div className="settings-section-head">
          <h2 id="ai-service-title" className="type-section-title">
            {t('ai.settings.service')}
          </h2>
        </div>
        <SettingsMarginRow
          noteLabelledBy="ai-guide-title"
          note={
            <AiProviderGuide
              provider={providerId}
              name={providerName}
              contentRef={guideRegion}
            />
          }
        >
          <div className="settings-group" data-ai-service-card="">
            <div className="settings-group-row flex flex-wrap items-center justify-between gap-3">
              <Label htmlFor="ai-provider">{t('ai.settings.provider')}</Label>
              <Select
                value={providerId}
                disabled={!service || Boolean(mutation)}
                onValueChange={(aiProvider) => {
                  if (isAiProviderId(aiProvider))
                    updatePreferences({ aiProvider });
                }}
              >
                <SelectTrigger id="ai-provider" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AI_PROVIDER_IDS.map((id) => (
                    <SelectItem key={id} value={id}>
                      {id === 'custom'
                        ? t('ai.settings.customProvider')
                        : AI_PROVIDERS[id].name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div
              ref={connectionRegion}
              data-ai-provider-transition="connection"
              className="border-t border-border"
            >
              {usesAiBaseUrl(providerId) && (
                <AiBaseUrlSettings
                  key={providerId}
                  provider={providerId}
                  baseUrl={baseUrl}
                  disabled={!service || busy}
                />
              )}
              <div className="settings-group-row space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`size-2 shrink-0 rounded-full ${statusDotClass}`}
                      />
                      <p
                        id="ai-key-status"
                        role="status"
                        className="type-label"
                      >
                        {!provider.requiresKey &&
                        configuration.status === 'unconfigured'
                          ? t('ai.settings.optionalKey')
                          : t(keyStatusKeys[configuration.status], {
                              provider: providerName,
                            })}
                      </p>
                      <span className="rounded-full border border-border/80 bg-background/60 px-2 py-0.5 type-meta text-muted-foreground">
                        {statusBadgeText[configuration.status]}
                      </span>
                    </div>
                    {ready && (
                      <p
                        id="ai-test-usage"
                        className="type-meta text-muted-foreground"
                      >
                        {t('ai.settings.testUsage')}
                      </p>
                    )}
                  </div>
                  {(ready || hasStoredKey) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {ready && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          ref={testButton}
                          aria-label={t('ai.settings.test')}
                          aria-describedby="ai-test-usage"
                          onClick={(event) =>
                            void testConnection(event.currentTarget)
                          }
                        >
                          {testing && (
                            <Loader2
                              aria-hidden="true"
                              className="animate-spin motion-reduce:animate-none"
                            />
                          )}
                          {testing
                            ? t('ai.settings.testing')
                            : t('ai.settings.test')}
                        </Button>
                      )}
                      {testing && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(event) => cancelTest(event.currentTarget)}
                        >
                          {t('ai.settings.cancelRequest')}
                        </Button>
                      )}
                      {mismatch && endpoint && Boolean(service?.rebindKey) && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={(event) =>
                            void updateKey('rebind', event.currentTarget)
                          }
                        >
                          {mutation === 'rebind'
                            ? t('ai.settings.rebindingKey')
                            : t('ai.settings.rebindKey')}
                        </Button>
                      )}
                      {hasStoredKey && (
                        <>
                          <Button
                            size="sm"
                            variant={replacing ? 'secondary' : 'outline'}
                            disabled={busy || replacing}
                            ref={replaceButton}
                            aria-expanded={replacing}
                            onClick={(event) =>
                              changeReplacement(true, event.currentTarget)
                            }
                          >
                            {t('ai.settings.changeKey')}
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                ref={moreButton}
                                size="icon-sm"
                                variant="ghost"
                                aria-label={t('ai.settings.more')}
                                disabled={busy}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => setDeleteKeyOpen(true)}
                              >
                                {t('ai.settings.deleteKey')}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {mismatch && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 type-body text-destructive"
                  >
                    <AlertCircle
                      aria-hidden="true"
                      className="mt-1 size-4 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {configuration.boundBaseUrl
                        ? t('ai.settings.keyMismatchBound', {
                            baseUrl: configuration.boundBaseUrl,
                          })
                        : t('ai.settings.keyMismatchUnbound')}
                    </span>
                  </div>
                )}
                {ready && (testing || testResult) && (
                  <div
                    ref={testFeedback}
                    role={testResult?.failed ? 'alert' : 'status'}
                    className={
                      testResult?.failed
                        ? 'flex items-start gap-2.5 rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 type-body text-destructive'
                        : 'flex items-start gap-2.5 rounded-lg border border-border/80 bg-background/55 px-3.5 py-2.5 type-body text-foreground'
                    }
                  >
                    {testing ? (
                      <Loader2
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
                      />
                    ) : testResult?.failed ? (
                      <AlertCircle
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0"
                      />
                    ) : details ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0 text-status-success"
                      />
                    ) : (
                      <Square
                        aria-hidden="true"
                        className="mt-1 size-4 shrink-0 text-muted-foreground"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p>
                        {testing
                          ? t('ai.settings.testingMessage')
                          : testResult?.message}
                      </p>
                      {details && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-meta text-muted-foreground">
                          {details.responseModel && (
                            <span className="[overflow-wrap:anywhere]">
                              {t('ai.settings.responseModel', {
                                model: details.responseModel,
                              })}
                            </span>
                          )}
                          {details.durationMs !== undefined && (
                            <span className="tabular-nums">
                              {t('ai.settings.duration', {
                                duration: details.durationMs,
                              })}
                            </span>
                          )}
                          {details.inputTokens !== undefined && (
                            <span className="tabular-nums">
                              {t('ai.settings.inputTokens', {
                                count: details.inputTokens,
                              })}
                            </span>
                          )}
                          {details.outputTokens !== undefined && (
                            <span className="tabular-nums">
                              {t('ai.settings.outputTokens', {
                                count: details.outputTokens,
                              })}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              {showForm && (
                <div className="settings-group-row space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor={`${providerId}-key`}>
                      {t('ai.settings.keyLabel', { provider: providerName })}
                      {!provider.requiresKey &&
                        ` · ${t('ai.settings.optional')}`}
                    </Label>
                    <Input
                      ref={keyInput}
                      id={`${providerId}-key`}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      aria-describedby={
                        keyError
                          ? 'ai-key-status ai-key-feedback'
                          : 'ai-key-status'
                      }
                      aria-invalid={Boolean(keyError)}
                      value={key}
                      maxLength={256}
                      disabled={Boolean(mutation)}
                      placeholder={
                        replacing
                          ? t('ai.settings.replaceKeyPlaceholder')
                          : t('ai.settings.keyPlaceholder')
                      }
                      onChange={(event) => setKey(event.target.value)}
                    />
                    {(mutation || keyError) && (
                      <p
                        id="ai-key-feedback"
                        role={keyError ? 'alert' : 'status'}
                        className={
                          keyError
                            ? 'flex items-center gap-1.5 type-body text-destructive'
                            : 'type-meta text-muted-foreground'
                        }
                      >
                        {keyError && (
                          <AlertCircle
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                        )}
                        <span>
                          {mutation
                            ? mutation === 'save'
                              ? t('ai.settings.savingKey')
                              : t('ai.settings.deletingKey')
                            : keyError}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={busy || !key.trim()}
                      onClick={(event) =>
                        void updateKey('save', event.currentTarget)
                      }
                    >
                      {mutation === 'save'
                        ? t('ai.settings.saving')
                        : t('ai.settings.saveKey')}
                    </Button>
                    {replacing && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={(event) =>
                          changeReplacement(false, event.currentTarget)
                        }
                      >
                        {t('ai.settings.cancelReplace')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {!showForm && (mutation || keyError) && (
                <div className="settings-group-row">
                  <p
                    id="ai-key-feedback"
                    role={keyError ? 'alert' : 'status'}
                    className={
                      keyError
                        ? 'flex items-center gap-1.5 type-body text-destructive'
                        : 'type-body text-muted-foreground'
                    }
                  >
                    {keyError && (
                      <AlertCircle
                        aria-hidden="true"
                        className="size-3.5 shrink-0"
                      />
                    )}
                    <span>
                      {mutation
                        ? mutation === 'save'
                          ? t('ai.settings.savingKey')
                          : mutation === 'rebind'
                            ? t('ai.settings.rebindingKey')
                            : t('ai.settings.deletingKey')
                        : keyError}
                    </span>
                  </p>
                </div>
              )}
            </div>
          </div>
        </SettingsMarginRow>
      </section>
    ),
    model: (
      <section aria-labelledby="ai-model-title">
        <div className="settings-section-head">
          <h2 id="ai-model-title" className="type-section-title">
            {t('ai.settings.modelTitle')}
          </h2>
        </div>
        <div
          ref={modelRegion}
          data-ai-provider-transition="model"
          className="settings-group"
        >
          {displayed && (
            <AiModelSettings
              key={JSON.stringify([
                providerId,
                baseUrl,
                configuration.revision,
              ])}
              configuration={configuration}
              service={service}
              interactive={active}
            />
          )}
          {capabilities.supportsThinkingToggle ? (
            <div className="settings-group-row flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <Label htmlFor="ai-thinking">{t('ai.settings.thinking')}</Label>
                <p
                  id="ai-thinking-description"
                  className="type-meta text-muted-foreground"
                >
                  {t('ai.settings.thinkingDescription')}
                </p>
              </div>
              <Switch
                id="ai-thinking"
                aria-describedby="ai-thinking-description"
                checked={aiThinking}
                onCheckedChange={(aiThinking) =>
                  updatePreferences({ aiThinking })
                }
              />
            </div>
          ) : (
            <p className="settings-group-row type-meta text-muted-foreground">
              {t('ai.settings.providerReasoning')}
            </p>
          )}
        </div>
      </section>
    ),
    privacy: (
      <section aria-labelledby="ai-privacy-title">
        <div className="settings-section-head">
          <h2 id="ai-privacy-title" className="type-section-title">
            {t('ai.settings.privacyTitle')}
          </h2>
          <p className="type-body text-muted-foreground">
            {host
              ? t('ai.settings.privacyDescription', {
                  provider: providerName,
                  host,
                })
              : t('ai.settings.privacyCustom')}
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <Label htmlFor="ai-share-catalog">
                {t('ai.settings.shareCatalog')}
              </Label>
              <p
                id="ai-share-catalog-description"
                className="type-meta text-muted-foreground"
              >
                {t('ai.settings.shareCatalogDescription')}
              </p>
            </div>
            <Switch
              id="ai-share-catalog"
              aria-describedby="ai-share-catalog-description"
              checked={Boolean(aiShareCatalog)}
              onCheckedChange={(aiShareCatalog) =>
                updatePreferences({ aiShareCatalog })
              }
            />
          </div>
          <div className="settings-group-row space-y-2.5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <Label htmlFor="ai-share-bookmarks">
                  {t('ai.settings.shareBookmarks')}
                </Label>
                <p
                  id="ai-share-bookmarks-description"
                  className="type-meta text-muted-foreground"
                >
                  {t('ai.settings.shareBookmarksDescription')}
                </p>
              </div>
              <Switch
                id="ai-share-bookmarks"
                aria-describedby="ai-share-bookmarks-description"
                checked={Boolean(aiShareBookmarks)}
                onCheckedChange={(aiShareBookmarks) =>
                  updatePreferences({ aiShareBookmarks })
                }
              />
            </div>
            {bookmarks.status === 'permission' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/35 px-3 py-2">
                <p className="type-meta text-muted-foreground">
                  {t('ai.settings.shareBookmarksNeedPermission')}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => bookmarks.requestPermission()}
                >
                  {t('ai.settings.grantBookmarksPermission')}
                </Button>
              </div>
            )}
          </div>
          {history.enabled && (
            <div className="settings-group-row space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p role="status" className="type-body text-muted-foreground">
                  {sessionCount === undefined
                    ? language === 'en'
                      ? t('ai.settings.historyUnavailable')
                      : history.error || t('ai.settings.historyLoading')
                    : t('ai.settings.historyCount', { count: sessionCount })}
                </p>
                <Dialog
                  open={active && clearOpen}
                  onOpenChange={(open) => {
                    if (!clearing) setClearOpen(open);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button
                      ref={clearHistoryButton}
                      variant="outline"
                      size="sm"
                      disabled={
                        clearing ||
                        history.saving ||
                        (!sessionCount && !history.error)
                      }
                    >
                      {t('ai.settings.clearAll')}
                    </Button>
                  </DialogTrigger>
                  <DialogContent showCloseButton={false}>
                    <DialogTitle>{t('ai.settings.clearTitle')}</DialogTitle>
                    <DialogDescription>
                      {t('ai.settings.clearDescription')}
                    </DialogDescription>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline" disabled={clearing}>
                          {t('common.cancel')}
                        </Button>
                      </DialogClose>
                      <Button
                        variant="destructive"
                        disabled={clearing}
                        onClick={() => void clearSessions()}
                      >
                        {clearing
                          ? t('ai.settings.clearing')
                          : t('ai.settings.confirmClear')}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
              {clearFeedback && (
                <p
                  role={clearFeedback.failed ? 'alert' : 'status'}
                  className={
                    clearFeedback.failed
                      ? 'type-body text-destructive'
                      : 'type-body text-muted-foreground'
                  }
                >
                  {clearFeedback.message}
                </p>
              )}
            </div>
          )}
          <div className="settings-group-row space-y-3">
            <Collapsible>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="type-body text-muted-foreground">
                  {t('ai.settings.detailsSummary', {
                    provider: providerName,
                  })}
                </p>
                <CollapsibleTrigger asChild>
                  <Button variant="outline" size="sm" className="group/details">
                    <span>{t('ai.settings.viewDetails')}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]/details:rotate-180 motion-reduce:transition-none"
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="mt-3 space-y-2 border-t border-border/70 pt-3 type-meta text-muted-foreground">
                <p>{t('ai.settings.detailsKey')}</p>
                <p>{t('ai.settings.detailsSend')}</p>
                <p>{t('ai.settings.privacyMarginNote')}</p>
                <p>{t('ai.settings.detailsConfirm')}</p>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </section>
    ),
  };
  return (
    <div className="settings-margin-layout space-y-7">
      {sections.service}
      <Dialog open={active && deleteKeyOpen} onOpenChange={setDeleteKeyOpen}>
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const confirmedProvider = deleteOnClose.current;
            deleteOnClose.current = null;
            if (!active) return;
            moreButton.current?.focus();
            if (confirmedProvider === providerId)
              void updateKey('delete', moreButton.current);
          }}
        >
          <DialogTitle>{t('ai.settings.deleteKey')}</DialogTitle>
          <DialogDescription>
            {t('ai.settings.deleteKeyDescription', { provider: providerName })}
          </DialogDescription>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                deleteOnClose.current = providerId;
                setDeleteKeyOpen(false);
              }}
            >
              {t('ai.settings.deleteKey')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SettingsMarginRow>{sections.model}</SettingsMarginRow>
      <AiHabitsSettings
        focusRequest={
          focusRequest?.section === 'habits' ? focusRequest.revision : 0
        }
      />
      {usage && (
        <SettingsMarginRow>
          <AiUsageSettings service={usage} visible={active} />
        </SettingsMarginRow>
      )}
      <SettingsMarginRow>{sections.privacy}</SettingsMarginRow>
    </div>
  );
}

const guideLinks: Record<AiProviderId, string> = {
  deepseek: 'https://platform.deepseek.com/api_keys',
  'opencode-go': 'https://opencode.ai/console',
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/keys',
  ollama: 'https://ollama.com/download',
  custom: 'https://platform.openai.com/docs/api-reference/chat',
};

function AiProviderGuide({
  provider,
  name,
  contentRef,
}: {
  provider: AiProviderId;
  name: string;
  contentRef: Ref<HTMLDivElement>;
}) {
  const { t } = useI18n();
  return (
    <div
      ref={contentRef}
      data-ai-provider-transition="guide"
      className="space-y-2.5"
    >
      <h3 id="ai-guide-title" className="type-label text-foreground">
        {t('ai.guide.title', { provider: name })}
      </h3>
      <p>{t(`ai.guide.${provider}.intro`)}</p>
      <ol className="list-decimal space-y-1 pl-4">
        {([1, 2, 3] as const).map((step) => (
          <li key={step}>{t(`ai.guide.${provider}.step${step}`)}</li>
        ))}
      </ol>
      <p>{t(`ai.guide.${provider}.tip`)}</p>
      <Button asChild variant="link" size="sm" className="h-auto p-0 type-meta">
        <a href={guideLinks[provider]} target="_blank" rel="noreferrer">
          {t(`ai.guide.${provider}.link`)}
          <ExternalLink aria-hidden="true" />
        </a>
      </Button>
    </div>
  );
}

function AiBaseUrlSettings({
  provider,
  baseUrl,
  disabled,
}: {
  provider: AiBaseUrlProvider;
  baseUrl: string | undefined;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const current =
    baseUrl ?? (provider === 'ollama' ? OLLAMA_DEFAULT_BASE_URL : '');
  const [draft, setDraft] = useState(current);
  const [lastSaved, setLastSaved] = useState(current);
  const [checked, setChecked] = useState(false);
  if (current !== lastSaved) {
    setLastSaved(current);
    setDraft(current);
    setChecked(false);
  }
  const normalized = normalizeAiBaseUrl(draft);
  const invalid = checked && !normalized;
  function save(value?: string) {
    updatePreferences((prefs) => ({
      aiBaseUrls: { ...prefs.aiBaseUrls, [provider]: value },
    }));
    setDraft(value ?? OLLAMA_DEFAULT_BASE_URL);
    setChecked(false);
  }
  return (
    <form
      className="settings-group-row space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        setChecked(true);
        if (normalized) save(normalized);
      }}
    >
      <Label htmlFor="ai-base-url">{t('ai.settings.baseUrl')}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="ai-base-url"
          className="min-w-44 flex-1"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            provider === 'ollama'
              ? OLLAMA_DEFAULT_BASE_URL
              : 'https://api.example.com/v1'
          }
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'ai-base-url-error' : undefined}
          disabled={disabled}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => setChecked(draft !== '')}
        />
        <Button
          size="sm"
          variant="outline"
          type="submit"
          disabled={disabled || draft === current}
        >
          {t('common.save')}
        </Button>
        {provider === 'ollama' && (
          <Button
            size="sm"
            variant="ghost"
            type="button"
            disabled={
              disabled ||
              (draft === OLLAMA_DEFAULT_BASE_URL && baseUrl === undefined)
            }
            onClick={() => save()}
          >
            {t('ai.settings.resetBaseUrl')}
          </Button>
        )}
      </div>
      {invalid && (
        <p id="ai-base-url-error" className="type-meta text-destructive">
          {t('ai.error.invalidBaseUrl')}
        </p>
      )}
    </form>
  );
}

function AiModelSettings({
  configuration,
  service,
  interactive,
}: {
  configuration: AiConfiguration;
  service: AiService | undefined;
  interactive: boolean;
}) {
  const { t, language } = useI18n();
  const { providerId, model, models, rememberModels, baseUrl, canConnect } =
    configuration;
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | ''>('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(model);
  const [invalid, setInvalid] = useState(false);
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  async function refresh() {
    if (!interactive || !service || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus('loading');
    setError('');
    try {
      const received = await service.listModels(
        providerId,
        controller.signal,
        language,
        baseUrl,
      );
      if (active.current !== controller) return;
      rememberModels(providerId, received);
      setStatus('ready');
    } catch (cause) {
      if (active.current !== controller) return;
      setError(
        cause instanceof AiPermissionError
          ? cause.message
          : t('ai.settings.modelRefreshFailed'),
      );
      setStatus('');
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return (
    <div className="settings-group-row space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="ai-model" className="mr-auto">
          {t('ai.settings.model')}
        </Label>
        <Select
          value={model}
          disabled={!service}
          onValueChange={(value) => selectAiModel(providerId, value)}
        >
          <SelectTrigger id="ai-model" className="w-52 max-w-full">
            <SelectValue placeholder={t('ai.settings.chooseModel')} />
          </SelectTrigger>
          <SelectContent>
            {models.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canConnect || status === 'loading'}
          onClick={() => void refresh()}
        >
          {status === 'loading' && (
            <Loader2
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          )}
          {t('ai.settings.refreshModels')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!service}
          aria-expanded={editing}
          onClick={() => {
            if (!editing) {
              setDraft(model);
              setInvalid(false);
            }
            setEditing(!editing);
          }}
        >
          {t('ai.settings.manualModel')}
        </Button>
      </div>
      {editing && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = draft.trim();
            setInvalid(!isAiModelId(value));
            if (isAiModelId(value)) {
              rememberModels(providerId, [...new Set([...models, value])]);
              selectAiModel(providerId, value);
              setEditing(false);
            }
          }}
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="ai-custom-model">{t('ai.settings.modelId')}</Label>
            <Input
              id="ai-custom-model"
              autoComplete="off"
              spellCheck={false}
              maxLength={128}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? 'ai-model-id-error' : undefined}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setInvalid(false);
              }}
            />
          </div>
          <Button size="sm" type="submit" variant="outline">
            {t('common.save')}
          </Button>
          {invalid && (
            <p
              id="ai-model-id-error"
              className="w-full type-meta text-destructive"
            >
              {t('ai.settings.invalidModel')}
            </p>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="type-meta text-destructive">
          {error}
        </p>
      )}
      {status === 'ready' && (
        <p role="status" className="type-meta text-muted-foreground">
          {t('ai.settings.modelsRefreshed')}
        </p>
      )}
    </div>
  );
}
