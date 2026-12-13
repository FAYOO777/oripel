import {
  aiActionLabel,
  localizedActionTitle,
} from '@oripel/core/ai-discussion';
import {
  resolveLanguage,
  translate,
  type AppLanguage,
} from '@oripel/core/i18n';
import { normalizeAiHabits, parseLearnedHabit } from '@oripel/core/ai-habits';
import { aiUsageFormat } from '../lib/ai-usage-format';
import {
  AI_PROVIDERS,
  createOpenCodeSessionId,
  resolveAiCapabilities,
} from '@oripel/core/ai-providers';
import type { AiReplyMetrics } from '@oripel/core/ai-usage';
import {
  AiExplorations,
  AiMessageContent,
  AiMessageLines,
  AiReasoning,
  AiPlanDisclosure,
  AiSettledDisclosure,
} from './ai-message-content';
import {
  AiCompactSiteRow,
  AiCompactStepRow,
  AiOrderList,
  AiOverviewCard,
  AiOptionCards,
  AiSuggestionChips,
  AiIconMatchPreviewCard,
  AiSettingsPreviewCard,
  AiSitePreviewCard,
} from './ai-preview-cards';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from './dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from './dialog';
import { THEME_ENVIRONMENT } from '@oripel/core/theme';
import { applyDocumentTheme } from '../lib/theme';
import { AiNoChangeError } from '@oripel/core/ai-no-change';
import { compileDraft } from '@oripel/core/ai-plan';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import { orderedCategories, type WebsiteLogo } from '@oripel/core/navigation';
import { useNavigationViewing } from '../lib/navigation-viewing-context';
import {
  aiSettingsVersion,
  buildSettingsContext,
  previewAiSettingsPlan,
  toggleAiSettingsPatchItem,
  type AiSettingsPatch,
  type AiSettingsPlan,
  type AiSettingsPlanItem,
} from '@oripel/core/ai-settings';
import {
  AI_EXPLORATION_MAX_HOPS,
  PlanningConversation,
  buildBookmarkContext,
  buildCatalogContext,
  inspectDraft,
  mayShareQuery,
  queryFingerprint,
  draftLabels,
  type AiExplorationStep,
  type Draft,
  type AiOverview,
  type AiDiscussionOption,
  type AiSuggestion,
} from '@oripel/core/ai-discussion';
import type { BrandIndexEntry } from '@oripel/core/brand-match';
import {
  historyExecutionMessage,
  type HistoryEntry,
  type HistoryStepItem,
} from '@oripel/core/ai-history';
import { cleanAiDisplayText, describeAiStep } from '../lib/ai-step-display';
import {
  AI_HISTORY_EXECUTION_LOCK,
  type useAiHistory,
} from '../lib/use-ai-history';
import type { AiContextData } from '@oripel/core/ai-context';
import {
  getAiMultiPlan,
  getAiSingleStepKey,
  multiStepLabel,
  multiNavigationVersion,
  validateAiMultiPlan,
  type AiMultiExecutionPlan,
  type MultiStepOutcome,
} from '@oripel/core/ai-multi';
import { loadBrandIndex } from '../lib/website-logos';
import { motionTiming } from '../lib/motion';
import { AI_IMAGE_TYPES, AiImageError, prepareAiImage } from '../lib/ai-image';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useImperativeHandle,
  useId,
  type Ref,
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Loader2,
  ImagePlus,
  MoreHorizontal,
  Square,
  PanelLeft,
  SquarePen,
  Trash2,
  MessageSquare,
  Plus,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { SidebarTrigger, useSidebar } from './sidebar';
import { OripelLogo } from './navigation-presentation';
import {
  AI_PROMPT_MAX_LENGTH,
  AiAuthenticationError,
  AiMalformedResponseError,
  AiImageRequestError,
  type AiImageAttachment,
  AiPermissionError,
  AiSensitiveInputError,
  aiNavigationVersion,
  type AiPreview,
  type AiPlan,
  type AiService,
} from '@oripel/core/ai';
import { useBookmarks } from '../lib/bookmark-context';
import {
  bookmarkPlanVersion,
  findOripelWorkspaceFolder,
} from '@oripel/core/bookmarks';
import { PreferenceSaveNotice } from './preference-save-notice';
import {
  applyAiSettings,
  executeAiCombinedPlan,
  executeAiPlan,
  executeAiMulti,
  usePreferencePersistence,
  equalPreferenceValues,
  readPreferences,
  updatePreferences,
  usePreferencesSelector,
} from '../lib/use-preferences';
import { Button } from './button';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';
import { Label } from './label';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from './input-group';
import { ScrollArea } from './scroll-area';
import {
  AiSlashCommands,
  matchAiSlashCommands,
  type AiSlashCommand,
} from './ai-slash-commands';

import {
  selectAiModel,
  type AiConfiguration,
} from '../lib/use-ai-configuration';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';

export interface AiAssistantHandle {
  prepareEnter(): void;
  invalidateConfiguration(): void;
  prepareLeave(): boolean;
  focusInitial(): void;
}
type TurnState =
  | 'loading'
  | 'ready'
  | 'pending'
  | 'running'
  | 'saved'
  | 'unsaved'
  | 'failed'
  | 'cancelled';
interface Turn {
  id: number;
  text: string;
  image?: AiImageAttachment;
  result: AiPreview | null;
  message?: string;
  reasoning?: string;
  explorations?: AiExplorationStep[];
  overview?: AiOverview;
  options?: AiDiscussionOption[];
  suggestions?: AiSuggestion[];
  metrics?: AiReplyMetrics;
  learnedHabit?: string;
  state: TurnState;
  error: string;
  note: string;
  draftVersion?: number | undefined;
  draft?: Draft | null;
  draftBlocked?: string;
  suggestCatalogShare?: boolean;
  suggestBookmarksShare?: boolean;
  confirmedAt?: number;
  verifiedAt?: number;
  multiPlan?: AiMultiExecutionPlan | undefined;
  multiOutcomes?: MultiStepOutcome[] | undefined;
  multiBaseSteps?: Draft['steps'] | undefined;
  multiBaseNavigation?: string | undefined;
  multiCandidateSteps?: NonNullable<AiPreview['steps']> | undefined;
  multiSelectedKeys?: string[] | undefined;
  siteIconPicked?: boolean;
  settingsCandidates?: AiSettingsPlanItem[] | undefined;
  settingsBasePatch?: AiSettingsPatch | undefined;
}
interface Job {
  controller: AbortController;
  action: 'ask' | 'execute' | 'multi';
  turnId: number | null;
  native: boolean;
}

function hasProtectedExecution(job: Job | null, turns: readonly Turn[]) {
  if (!job) return false;
  if (job.native || job.action === 'multi') return true;
  // A single local write can be cancelled while queued. Once it has an
  // outcome, the final history checkpoint must retain that outcome.
  return (
    job.action === 'execute' &&
    turns.some(
      (turn) =>
        turn.id === job.turnId &&
        (turn.verifiedAt !== undefined || turn.state === 'failed'),
    )
  );
}

const noHistory: HistoryEntry[] = [];
const conversationColumn = 'mx-auto w-full max-w-3xl';
const insetConversationColumn = cn(
  conversationColumn,
  'w-[calc(100%-2rem)] sm:w-[calc(100%-3rem)]',
);

type BadgeTone = 'pending' | 'running' | 'saved' | 'failed' | 'muted';

const badgeToneClass: Record<BadgeTone, string> = {
  pending:
    'border-foreground/20 bg-foreground/8 text-foreground dark:border-foreground/25 dark:bg-foreground/10',
  running: 'border-foreground/15 bg-muted/70 text-foreground dark:bg-muted/60',
  saved:
    'border-status-success-border bg-status-success-bg text-status-success-foreground',
  failed: 'border-destructive/35 bg-destructive/10 text-destructive',
  muted: 'border-border/80 bg-muted/40 text-muted-foreground',
};

function StatusBadge({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 type-meta font-medium',
        badgeToneClass[tone],
      )}
    >
      {tone === 'running' && (
        <Loader2
          aria-hidden="true"
          className="size-3 animate-spin motion-reduce:animate-none"
        />
      )}
      {tone === 'saved' && (
        <CheckCircle2 aria-hidden="true" className="size-3" />
      )}
      {tone === 'failed' && (
        <AlertCircle aria-hidden="true" className="size-3" />
      )}
      {tone === 'pending' && (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-foreground"
        />
      )}
      <span>{label}</span>
    </span>
  );
}

function stepTone(state: string): BadgeTone {
  if (state === 'saved' || state === 'completed') return 'saved';
  if (state === 'failed') return 'failed';
  if (state === 'running') return 'running';
  if (state === 'waiting') return 'pending';
  return 'muted';
}

function historyEntryBadge(
  state: HistoryEntry['state'],
  t: (key: import('@oripel/core/i18n').MessageKey) => string,
): {
  label: string;
  tone: BadgeTone;
} {
  if (state === 'saved')
    return { label: t('ai.assistant.state.saved'), tone: 'saved' };
  if (state === 'failed')
    return { label: t('ai.assistant.state.failed'), tone: 'failed' };
  if (state === 'unsaved')
    return { label: t('ai.assistant.state.check'), tone: 'failed' };
  if (state === 'cancelled')
    return { label: t('ai.assistant.state.cancelled'), tone: 'muted' };
  if (state === 'running' || state === 'loading')
    return { label: t('ai.assistant.state.unconfirmed'), tone: 'muted' };
  return { label: t('ai.assistant.state.notRun'), tone: 'muted' };
}

function singleIntentPhrase(intent: AiPlan['intent']): string {
  switch (intent.action) {
    case 'create_site':
      return intent.category
        ? `在「${intent.category}」分类新增网站「${intent.name}」`
        : `新增网站「${intent.name}」`;
    case 'create_category':
      return `新建分类「${intent.name}」`;
    case 'rename_category':
      return `将分类「${intent.target}」重命名为「${intent.name}」`;
    case 'delete_category':
      return `删除空分类「${intent.target}」`;
    case 'edit_site':
      return intent.name && intent.name !== intent.target
        ? `将「${intent.target}」重命名为「${intent.name}」`
        : `更新网站「${intent.target}」`;
    case 'move_site':
      return `将「${intent.target}」移动到「${intent.category}」分类`;
    case 'delete_site':
      return `删除网站「${intent.target}」`;
    case 'create_bookmark':
      return `在「${intent.category}」新增书签「${intent.name}」`;
    case 'edit_bookmark':
      return `更新书签「${intent.target}」`;
    case 'move_bookmark':
      return `将书签「${intent.target}」移动到「${intent.category}」`;
    case 'delete_bookmark':
      return `删除书签「${intent.target}」`;
    default:
      return '完成 1 项操作';
  }
}

function summarizeSavedTurn(item: Turn, language: AppLanguage): string {
  const settingsPlan = item.result?.settingsPlan;
  const plan = item.result?.plan;
  const steps = item.draft?.steps ?? [];
  const resultSteps = item.result?.steps ?? [];

  if (settingsPlan) {
    const count = settingsPlan.changes.length;
    if (resultSteps.length)
      return translate(language, 'ai.saved.settingsAndNavigation', {
        count,
        operations: resultSteps.length,
      });
    if (plan) {
      if (language === 'zh-CN')
        return translate(language, 'ai.saved.settingsAndAction', {
          count,
          action: singleIntentPhrase(plan.intent),
        });
      return plan.bookmark
        ? translate(language, 'ai.saved.settingsAndBookmark', { count })
        : translate(language, 'ai.saved.settingsAndNavigation', {
            count,
            operations: 1,
          });
    }
    const items = settingsPlan.items;
    // Preview values are frozen in the language that rendered the confirmation.
    // Use counts in English to avoid carrying labels across a language change.
    if (language === 'en' || !items.length)
      return translate(language, 'ai.saved.settings', { count });
    const details = items
      .slice(0, 3)
      .map(({ label, to }) =>
        translate(language, 'ai.saved.settingsValue', { label, value: to }),
      )
      .join('、');
    return translate(
      language,
      items.length <= 3 ? 'ai.saved.settingsDetails' : 'ai.saved.settingsMore',
      { details, count: items.length },
    );
  }

  if (language === 'en') {
    if (plan?.iconMatches)
      return translate(language, 'ai.saved.icons', {
        count: plan.iconMatches.length,
      });
    if (plan)
      return translate(language, 'ai.saved.action', {
        action: aiActionLabel(
          plan.intent.action,
          (key) => translate(language, key),
          cleanHistoryTitle(item.result?.title ?? ''),
        ),
      });
    return translate(language, 'ai.saved.changes', {
      count: resultSteps.length || item.result?.total || 1,
    });
  }
  if (resultSteps.length > 0) {
    const createSites = steps.filter(
      (step) => step.intent.action === 'create_site',
    );
    if (createSites.length === steps.length && createSites.length > 0) {
      const cat = createSites[0]!.intent.category;
      if (cat && createSites.every((s) => s.intent.category === cat)) {
        const names = createSites.map((s) => s.intent.name).filter(Boolean);
        if (names.length > 0) {
          return names.length <= 3
            ? `已在「${cat}」分类新增 ${names.join('、')} 共 ${names.length} 个网站。`
            : `已在「${cat}」分类新增 ${names.slice(0, 3).join('、')} 等 ${names.length} 个网站。`;
        }
      }
    }
    return `已完成 ${resultSteps.length} 项修改并保存。`;
  }

  if (plan) return `已${singleIntentPhrase(plan.intent)}。`;
  return `已完成 ${item.result?.total ?? 1} 项修改并保存。`;
}

function cleanHistoryTitle(title: string): string {
  return title.replace(/^最终计划 v\d+ · /u, '').trim();
}

function filterHistoryLines(lines: readonly string[]): string[] {
  return lines
    .filter(
      (line) =>
        !/^用户确认时间：/u.test(line) &&
        !/^结果核验时间：/u.test(line) &&
        !/^(?:预计影响|依赖)[:：]/u.test(line) &&
        !/^草案 v\d+ · 只读记录/u.test(line) &&
        !/^草案操作数量：/u.test(line) &&
        !/^草案预览 · 尚未执行/u.test(line) &&
        !/^历史操作 · 只读/u.test(line),
    )
    .map((line) => line.replace(/^最终计划 v\d+ · /u, ''));
}

function filterPlainDiscussionLines(lines: readonly string[]): string[] {
  const draftLabelSet = new Set(Object.values(draftLabels));
  return filterHistoryLines(lines).filter(
    (line) =>
      line !== '操作草案 · 只读' &&
      line !== '需要补充信息' &&
      !draftLabelSet.has(line),
  );
}

function summarizeHistoryEntry(
  entry: HistoryEntry,
  language: AppLanguage,
): string {
  if (language === 'en') {
    const t = (key: import('@oripel/core/i18n').MessageKey) =>
      translate(language, key);
    const title = cleanHistoryTitle(entry.title);
    const multi = /^多步骤计划 · (\d+) 项$/u.exec(title);
    if (entry.note && !/\p{Script=Han}/u.test(entry.note)) return entry.note;
    if (multi)
      return translate(language, 'ai.saved.changes', { count: multi[1]! });
    const action = localizedActionTitle(title, t);
    return action && action !== title
      ? translate(language, 'ai.saved.action', { action })
      : t('ai.assistant.savedSuccess');
  }
  if (entry.note && !/^本地目录较长/u.test(entry.note)) return entry.note;
  const lines = filterHistoryLines(entry.lines);
  const nameLine = lines.find((line) => /^名称：/u.test(line));
  const categoryLine = lines.find((line) => /^分类：/u.test(line));
  const title = cleanHistoryTitle(entry.title);
  if (nameLine && categoryLine) {
    const name = nameLine.replace(/^名称：/u, '').trim();
    const category = categoryLine.replace(/^分类：/u, '').trim();
    if (name && category) {
      return title
        ? `已在「${category}」${title}「${name}」。`
        : `已将「${name}」保存至「${category}」。`;
    }
  }
  if (title && title !== '管理讨论') return `已完成${title}。`;
  return '已完成操作并保存。';
}

function snapshotSteps(item: Turn, language: AppLanguage): HistoryStepItem[] {
  const preview = item.result;
  if (!preview) return [];
  const status =
    item.state === 'pending'
      ? 'waiting'
      : item.state === 'saved'
        ? 'completed'
        : item.state === 'unsaved'
          ? 'unsaved'
          : item.state === 'running'
            ? 'unknown'
            : item.state === 'failed'
              ? 'failed'
              : 'not_run';
  const steps =
    preview.steps?.map((step, index) => ({
      ...describeAiStep(step, language).step,
      ...(item.multiOutcomes?.[index] || item.state !== 'ready'
        ? { status: item.multiOutcomes?.[index]?.state ?? status }
        : {}),
    })) ?? [];
  if (preview.plan) {
    const { intent } = preview.plan;
    steps.push({
      ...describeAiStep(
        {
          title:
            intent.name || intent.target || cleanHistoryTitle(preview.title),
          action: intent.action,
          lines: preview.lines,
        },
        language,
      ).step,
      status:
        intent.scope === 'bookmarks' &&
        item.state === 'failed' &&
        preview.settingsPlan
          ? 'unknown'
          : status,
    });
  }
  const settingsStatus =
    item.multiOutcomes &&
    item.state === 'failed' &&
    item.multiOutcomes.some((step) => step.state !== 'completed')
      ? 'not_run'
      : status;
  for (const setting of preview.settingsPlan?.items ?? []) {
    steps.push({
      title: setting.label,
      renameFrom: setting.from,
      renameTo: setting.to,
      status: settingsStatus,
    });
  }
  return steps;
}

function archiveTurns(items: Turn[], note: string): Turn[] {
  return items.map((item) =>
    item.state === 'pending' ? { ...item, state: 'cancelled', note } : item,
  );
}

function currentSummaryLanguage() {
  return resolveLanguage(readPreferences().language, navigator.language);
}

function toHistoryInputs(items: Turn[], language: AppLanguage) {
  return items.map(({ image, ...item }) => ({
    ...item,
    ...(image ? { hasImage: true as const } : {}),
    steps: snapshotSteps(item, language),
    summary:
      item.state === 'saved' &&
      (item.result?.kind === 'multi' ||
        Boolean(item.result?.plan) ||
        Boolean(item.result?.settingsPlan) ||
        Boolean(item.draftVersion))
        ? summarizeSavedTurn(item, language)
        : undefined,
  }));
}

function formatCardTitle(
  raw: string,
  settled: boolean,
  language: 'zh-CN' | 'en',
  t: (
    key: import('@oripel/core/i18n').MessageKey,
    params?: Record<string, string | number>,
  ) => string,
): string {
  const cleaned = cleanHistoryTitle(raw);
  if (language === 'en') {
    if (cleaned === '需要补充信息') return t('ai.multi.target');
    if (cleaned === '操作草案 · 只读') return t('ai.assistant.cardDraft');
    if (cleaned === '组合草案 · 只读')
      return t('ai.assistant.cardCombinedDraft');
    if (cleaned === '设置草案 · 只读')
      return t('ai.assistant.cardSettingsDraft');
    const multi = /^多步骤计划 · (\d+) 项$/u.exec(cleaned);
    if (multi)
      return t(
        settled
          ? 'ai.assistant.cardOperationDetails'
          : 'ai.assistant.cardPendingActions',
        { count: multi[1]! },
      );
    if (settled && /^待确认操作 · /u.test(cleaned))
      return t('ai.assistant.cardOperationDetails', {
        count: cleaned.replace(/^待确认操作 · /u, '').replace(/ 项$/u, ''),
      });
  }
  if (/^多步骤计划 · /u.test(cleaned)) {
    return cleaned.replace(
      /^多步骤计划 · /u,
      settled ? '操作详情 · ' : '待确认操作 · ',
    );
  }
  if (settled && /^待确认操作 · /u.test(cleaned)) {
    return cleaned.replace(/^待确认操作 · /u, '操作详情 · ');
  }
  if (language === 'en') return localizedActionTitle(cleaned, t);
  return cleaned;
}

function mergeAiReplyMetrics(
  prev?: AiReplyMetrics,
  next?: AiReplyMetrics,
): AiReplyMetrics | undefined {
  if (!prev) return next;
  if (!next) return prev;
  const sum = (a?: number, b?: number) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
  const promptTokens = sum(prev.promptTokens, next.promptTokens);
  const completionTokens = sum(prev.completionTokens, next.completionTokens);
  const totalTokens = sum(prev.totalTokens, next.totalTokens);
  const reasoningTokens = sum(prev.reasoningTokens, next.reasoningTokens);
  const cachedTokens = sum(prev.cachedTokens, next.cachedTokens);
  return {
    durationMs: prev.durationMs + next.durationMs,
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
    ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
    ...(cachedTokens !== undefined ? { cachedTokens } : {}),
  };
}

function AiReplyUsage({ metrics }: { metrics: AiReplyMetrics }) {
  const i18n = useI18n();
  const format = aiUsageFormat(i18n);
  const elapsed = format.duration(metrics.durationMs);
  const tokens =
    metrics.totalTokens === undefined ? '' : format.tokens(metrics.totalTokens);
  const detail = format.breakdown(metrics);
  return (
    <p
      className="type-meta tabular-nums text-muted-foreground"
      title={detail || undefined}
    >
      {tokens ? [elapsed, tokens].join(' · ') : elapsed}
      {detail && <span className="sr-only"> · {detail}</span>}
    </p>
  );
}

const historySidebarKey = 'oripel:pel-history-sidebar:v1';

function AiAssistantView({
  service,
  history: h,
  active,
  showNavigationTrigger,
  onRequestClose,
  configuration,
  onRequestSettings,
  onRequestHabits,
  onRequestHistorySettings,
  revealTheme,
  ref,
}: {
  service?: AiService | undefined;
  history: ReturnType<typeof useAiHistory>;
  active: boolean;
  showNavigationTrigger: boolean;
  onRequestClose: () => void;
  configuration: AiConfiguration;
  onRequestSettings: () => void;
  onRequestHabits: () => void;
  onRequestHistorySettings: () => void;
  revealTheme?: (origin: HTMLElement | null, apply: () => void) => void;
  ref?: Ref<AiAssistantHandle>;
}) {
  const { t, language } = useI18n();
  const sessionLabel = (title?: string) =>
    !title || title === translate('zh-CN', 'ai.assistant.newSessionTitle')
      ? t('ai.assistant.newSessionTitle')
      : title;
  const planning = useRef(new PlanningConversation());
  const brandIndexRef = useRef<readonly BrandIndexEntry[]>([]);
  const [restriction, setRestriction] = useState(false);
  useEffect(() => {
    void loadBrandIndex().then((entries) => {
      brandIndexRef.current = entries;
    });
  }, []);
  const historyRef = useRef(h);
  useLayoutEffect(() => {
    historyRef.current = h;
  });
  const [sessionFocus, setSessionFocus] = useState(0);
  const [desktopOpen, setDesktopOpen] = useState(() => {
    try {
      return localStorage.getItem(historySidebarKey) === 'open';
    } catch {
      return false;
    }
  });
  const [drawer, setDrawer] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarAnimated, setSidebarAnimated] = useState(false);
  const historyView = drawer ? drawerOpen : desktopOpen;
  useLayoutEffect(() => {
    if (!active || !drawer) setDrawerOpen(false);
  }, [active, drawer]);
  function toggleHistory() {
    setSidebarAnimated(true);
    if (drawer) {
      setDrawerOpen(!drawerOpen);
      return;
    }
    setDesktopOpen(!desktopOpen);
    try {
      localStorage.setItem(historySidebarKey, desktopOpen ? 'closed' : 'open');
    } catch {
      // Keep the toggle usable when local storage is unavailable.
    }
  }
  const [confirmation, setConfirmation] = useState<{
    action: 'new' | 'select' | 'delete';
    id?: string;
  } | null>(null);
  const historyAnchor = useRef<{ top: number; height: number } | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);
  useLayoutEffect(() => {
    const n = viewport.current,
      a = historyAnchor.current;
    if (n && a) {
      n.scrollTop = a.top + n.scrollHeight - a.height;
      scrollPosition.current = n.scrollTop;
      following.current = false;
      historyAnchor.current = null;
    }
  }, [visibleCount]);
  const configured = configuration.ready;
  const [authenticationError, setAuthenticationError] = useState('');
  const [text, setText] = useState('');
  const [image, setImage] = useState<AiImageAttachment | null>(null);
  const [imagePreparing, setImagePreparing] = useState(false);
  const [imageError, setImageError] = useState('');
  const imagePicker = useRef<HTMLInputElement>(null);
  const imageRevision = useRef(0);

  function clearImage() {
    imageRevision.current++;
    setImage(null);
    setImagePreparing(false);
    setImageError('');
  }

  async function attachImage(file: File) {
    const revision = ++imageRevision.current;
    setImageError('');
    setImagePreparing(true);
    try {
      const prepared = await prepareAiImage(file);
      if (imageRevision.current === revision) setImage(prepared);
    } catch (cause) {
      if (imageRevision.current === revision)
        setImageError(
          t(
            `ai.image.${cause instanceof AiImageError ? cause.code : 'decode'}`,
          ),
        );
    } finally {
      if (imageRevision.current === revision) setImagePreparing(false);
    }
  }
  const [slashCommand, setSlashCommand] = useState<AiSlashCommand | null>(null);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashRevealRevision, setSlashRevealRevision] = useState(0);
  const slashCommands =
    configured && service && !slashCommand && !slashDismissed
      ? matchAiSlashCommands(text, language)
      : [];
  const slashOpen = slashCommands.length > 0;
  const safeSlashIndex = slashOpen
    ? Math.min(Math.max(slashIndex, 0), slashCommands.length - 1)
    : 0;
  function selectSlashCommand(command: AiSlashCommand) {
    setSlashCommand(command);
    setText('');
    setSlashDismissed(false);
    setSlashIndex(0);
    requestAnimationFrame(() => {
      const field = composer.current;
      if (!field) return;
      field.focus({ preventScroll: true });
      field.setSelectionRange(0, 0);
    });
  }
  const [turns, setTurns] = useState<Turn[]>([]);
  const openCodeSessionRef = useRef(createOpenCodeSessionId());
  const [progress, setProgress] = useState<{
    id: number;
    reasoning: string;
    thinking: boolean;
    statusText?: string;
  } | null>(null);
  const pastEntries = h.readonly
    ? (h.selected?.entries ?? noHistory)
    : h.restored;
  const hasMessages = Boolean(turns.length || pastEntries.length);
  const composerBoxRef = useRef<HTMLFormElement>(null);
  const composerSurfaceRef = useRef<HTMLDivElement>(null);
  const chatContentRef = useRef<HTMLDivElement>(null);
  const composerAnimation = useRef<Animation | null>(null);
  const prevComposerState = useRef<{
    hasMessages: boolean;
    top: number | null;
  }>({ hasMessages, top: null });
  useLayoutEffect(() => {
    const node = composerBoxRef.current;
    const prev = prevComposerState.current;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!active || reducedMotion) {
      composerAnimation.current?.cancel();
      composerAnimation.current = null;
      const nextTop = node ? node.getBoundingClientRect().top : null;
      prevComposerState.current = { hasMessages, top: nextTop };
      return;
    }
    const visualOffset =
      node && composerAnimation.current
        ? new DOMMatrix(getComputedStyle(node).transform).m42
        : 0;
    composerAnimation.current?.cancel();
    composerAnimation.current = null;
    const nextTop = node ? node.getBoundingClientRect().top : null;
    const changed = prev.hasMessages !== hasMessages;
    const prevTop = prev.top !== null ? prev.top + visualOffset : null;
    prevComposerState.current = { hasMessages, top: nextTop };
    if (!changed || !node || prevTop === null || nextTop === null) return;
    const deltaY = prevTop - nextTop;
    if (Math.abs(deltaY) < 1) return;
    const anim = node.animate(
      [
        { transform: `translateY(${deltaY}px)` },
        { transform: 'translateY(0)' },
      ],
      motionTiming(node, 'popup'),
    );
    composerAnimation.current = anim;
    anim.onfinish = () => {
      if (composerAnimation.current === anim) composerAnimation.current = null;
    };
  }, [hasMessages, active]);
  useLayoutEffect(() => () => composerAnimation.current?.cancel(), []);
  const messageFlowRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const sessionEntranceAnimations = useRef<Animation[]>([]);
  const prevSessionView = useRef<{
    sessionId: string | null;
    hasMessages: boolean;
  }>({
    sessionId: h.selected?.id ?? null,
    hasMessages,
  });
  const cancelSessionEntrance = () => {
    for (const anim of sessionEntranceAnimations.current) anim.cancel();
    sessionEntranceAnimations.current = [];
  };
  useLayoutEffect(() => {
    const nextSessionId = h.selected?.id ?? null;
    const prev = prevSessionView.current;
    prevSessionView.current = { sessionId: nextSessionId, hasMessages };
    if (prev.sessionId !== nextSessionId)
      openCodeSessionRef.current = createOpenCodeSessionId();
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!active || reducedMotion) {
      cancelSessionEntrance();
      return;
    }
    const enteredMessages =
      (!prev.hasMessages && hasMessages) ||
      (prev.hasMessages &&
        hasMessages &&
        prev.sessionId !== null &&
        nextSessionId !== null &&
        prev.sessionId !== nextSessionId);
    const returnedToEmpty = prev.hasMessages && !hasMessages;
    if (!enteredMessages && !returnedToEmpty) return;

    cancelSessionEntrance();
    const nextAnimations: Animation[] = [];
    const play = (
      node: HTMLElement | null,
      offsetY: number,
      duration: number,
    ) => {
      if (!node) return;
      const easing =
        getComputedStyle(node).getPropertyValue('--motion-ease').trim() ||
        'cubic-bezier(0.45, 0, 0.55, 1)';
      const anim = node.animate(
        [
          { opacity: 0, transform: `translateY(${offsetY}px)` },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration, easing },
      );
      anim.addEventListener(
        'finish',
        () => {
          sessionEntranceAnimations.current =
            sessionEntranceAnimations.current.filter((item) => item !== anim);
        },
        { once: true },
      );
      nextAnimations.push(anim);
    };
    if (enteredMessages) play(messageFlowRef.current, 8, 240);
    else if (returnedToEmpty) {
      play(emptyRef.current, 6, 220);
    }
    sessionEntranceAnimations.current = nextAnimations;
  }, [hasMessages, h.selected?.id, active]);
  useLayoutEffect(() => () => cancelSessionEntrance(), []);
  const turnsRef = useRef<Turn[]>([]);
  const sessionTitle = useRef<string | undefined>(undefined);
  const nextId = useRef(0);
  const job = useRef<Job | null>(null);
  const [task, setTask] = useState<Job | null>(null);
  const handledPlans = useRef(new WeakSet<AiPlan>());
  const handledSettingsPlans = useRef(new WeakSet<AiSettingsPlan>());
  const shownCatalogTruncation = useRef('');
  const aiShareCatalog = usePreferencesSelector(
    (prefs) => prefs.aiShareCatalog,
  );
  const aiShareBookmarks = usePreferencesSelector(
    (prefs) => prefs.aiShareBookmarks,
  );
  // Only live cards need to reflect plan staleness in the rendered UI.
  // Requests read current preferences, and the writers revalidate under lock.
  const hasPendingNavigation =
    active &&
    turns.some(
      (item) =>
        item.state === 'pending' &&
        ((item.draftVersion && item.result?.kind === 'multi') ||
          (item.result?.plan && !item.result.plan.bookmark)),
    );
  const navigation = usePreferencesSelector(
    (prefs) => (hasPendingNavigation ? prefs.navigation : undefined),
    (previous, next) =>
      next === undefined || equalPreferenceValues(previous, next),
  );
  const hasPendingSettings =
    active &&
    turns.some((item) => item.state === 'pending' && item.result?.settingsPlan);
  const settingsVersion = usePreferencesSelector(
    (prefs) => (hasPendingSettings ? aiSettingsVersion(prefs) : undefined),
    (previous, next) => next === undefined || previous === next,
  );
  const hasSitePreview =
    active && turns.some((item) => item.result?.sitePreview);
  const navigationViewing = useNavigationViewing();
  const previewOptions = (siteIconPicked = false) => ({
    language,
    autoMatchNewSiteIcon: !siteIconPicked,
    brandIndex: brandIndexRef.current,
    ...(navigationViewing?.viewing
      ? { defaultCategoryId: navigationViewing.viewing }
      : {}),
  });
  const siteCategories = usePreferencesSelector(
    (prefs) =>
      hasSitePreview
        ? orderedCategories(
            prefs.navigation.categoryOrder,
            favoriteCatalog(prefs.navigation).categories,
          )
        : undefined,
    (previous, next) =>
      next === undefined || equalPreferenceValues(previous, next),
  );
  const [saveStatus] = usePreferencePersistence();
  const bookmarks = useBookmarks();
  const staleMultiBookmarks = useMemo(() => {
    const stale = new Set<number>();
    if (!active || !navigation) return stale;
    for (const turn of turns) {
      const plan = turn.multiPlan;
      if (
        turn.state !== 'pending' ||
        !plan?.steps.some((step) => step.bookmark)
      )
        continue;
      try {
        if (bookmarks.status !== 'ready' || !bookmarks.canWrite) throw Error();
        validateAiMultiPlan(plan, navigation, bookmarks.nodes);
      } catch {
        stale.add(turn.id);
      }
    }
    return stale;
  }, [
    active,
    navigation,
    turns,
    bookmarks.status,
    bookmarks.canWrite,
    bookmarks.nodes,
  ]);

  const currentBookmarks = useRef(bookmarks);
  useLayoutEffect(() => {
    currentBookmarks.current = bookmarks;
  }, [bookmarks]);
  // Keep event guards synchronous: two events can precede React's next render.
  const updateTurns = useCallback((update: (value: Turn[]) => Turn[]) => {
    turnsRef.current = update(turnsRef.current);
    setTurns(turnsRef.current);
    historyRef.current.stage(
      toHistoryInputs(turnsRef.current, currentSummaryLanguage()),
      false,
      sessionTitle.current,
    );
  }, []);
  const changeJob = useCallback((value: Job | null) => {
    job.current = value;
    setTask(value);
  }, []);
  const cancel = useCallback(
    (note = '', { preservePlanning = false } = {}) => {
      const running = job.current;
      if (!running || hasProtectedExecution(running, turnsRef.current)) return;
      if (!preservePlanning) {
        planning.current.clear();
        setRestriction(planning.current.restricted);
      }
      running.controller.abort();
      if (running.action === 'ask') setProgress(null);
      changeJob(null);
      if (running.turnId !== null)
        updateTurns((items) =>
          items.map((item) =>
            item.id === running.turnId
              ? { ...item, state: 'cancelled', error: '', note }
              : item,
          ),
        );
    },
    [changeJob, updateTurns],
  );
  useEffect(() => () => job.current?.controller.abort(), [service]);
  function isJob(value: Job) {
    return job.current === value;
  }
  function contextData(): AiContextData {
    const preferences = readPreferences();
    const latest = currentBookmarks.current;
    return {
      navigation: preferences.navigation,
      bookmarks: latest.nodes,
      ready: latest.status === 'ready',
      language,
      bookmarkWorkspaceId:
        preferences.bookmarkWorkspace === 'oripel'
          ? findOripelWorkspaceFolder(
              latest.nodes,
              preferences.bookmarkWorkspaceFolderId,
            )?.id
          : undefined,
      preferences,
    };
  }
  function currentDraft(item: Turn) {
    return (
      item.draftVersion === planning.current.version &&
      item.draft === planning.current.draft &&
      !planning.current.restricted
    );
  }
  function prepareDraft(draft: Draft, version: number, fallback: AiPreview) {
    if (draft.missing.length || draft.unhandled.length)
      return { result: fallback, state: 'ready' as const, draftBlocked: '' };
    try {
      if (planning.current.restricted)
        throw Error('你已要求只规划。解除限制后仍需另行点击确认并执行。');
      const result = compileDraft(
        draft,
        contextData(),
        planning.current.urls,
        previewOptions(),
      );
      const multiPlan = getAiMultiPlan(result);
      if (
        (result.plan?.bookmark ||
          multiPlan?.steps.some((step) => Boolean(step.bookmark))) &&
        !currentBookmarks.current.canWrite
      )
        throw Error('请先在书签页面授权原生书签，再继续生成最终计划。');
      result.title = `最终计划 v${version} · ${result.title}`;
      const isMulti = result.kind === 'multi' && Boolean(result.steps?.length);
      return {
        result,
        multiPlan,
        ...(isMulti
          ? {
              multiBaseSteps: result.steps!.map(({ key, dependsOn }) => ({
                ...draft.steps.find((step) => step.key === key)!,
                dependsOn,
              })),
              multiBaseNavigation: multiPlan?.baseline,
              multiCandidateSteps: result.steps,
              multiSelectedKeys: result.steps!.map((step) => step.key),
            }
          : {}),
        settingsCandidates: result.settingsPlan?.items,
        settingsBasePatch: result.settingsPlan?.patch,
        state: 'pending' as const,
        draftBlocked: '',
      };
    } catch (cause) {
      const message = localizedError(
        cause,
        language,
        t('ai.assistant.failedRetry'),
      );
      if (cause instanceof AiNoChangeError && draft.steps.length <= 1)
        return {
          result: {
            kind: 'query' as const,
            title: '管理讨论',
            lines: [],
            total: 0,
          },
          state: 'ready' as const,
          draftBlocked: '',
          note: message,
          draft: null,
          draftVersion: undefined,
        };
      return {
        result: fallback,
        state: 'ready' as const,
        draftBlocked: /结构|Schema/u.test(message)
          ? '步骤中的参数尚不明确，请继续补充。'
          : message,
      };
    }
  }
  function updateSingleSiteDraftStep(
    turnId: number,
    patch: Partial<Draft['steps'][number]['intent']>,
  ) {
    const item = turnsRef.current.find((entry) => entry.id === turnId);
    if (
      !item ||
      item.state !== 'pending' ||
      !item.draft ||
      !item.draftVersion ||
      !currentDraft(item) ||
      job.current
    )
      return;
    const stepKey = (item.result && getAiSingleStepKey(item.result)) ?? 's1';
    const step = item.draft.steps.find(({ key }) => key === stepKey);
    if (!step) return;
    const nextDraft: Draft = {
      ...item.draft,
      steps: [
        { key: 's1', dependsOn: [], intent: { ...step.intent, ...patch } },
      ],
    };
    const siteIconPicked = item.siteIconPicked || patch.icon !== undefined;
    const compiled = compileDraft(
      nextDraft,
      contextData(),
      planning.current.urls,
      previewOptions(siteIconPicked),
    );
    compiled.title = `最终计划 v${item.draftVersion} · ${compiled.title}`;
    planning.current.draft = nextDraft;
    updateTurns((items) =>
      items.map((entry) =>
        entry.id === turnId
          ? {
              ...entry,
              draft: nextDraft,
              siteIconPicked,
              result: compiled,
              multiPlan: getAiMultiPlan(compiled),
              error: '',
            }
          : entry,
      ),
    );
  }
  function changeSiteCategory(turnId: number, categoryName: string) {
    updateSingleSiteDraftStep(turnId, { category: categoryName });
  }
  function changeSiteIcon(turnId: number, logo: WebsiteLogo | null) {
    updateSingleSiteDraftStep(turnId, {
      icon:
        logo && (logo.type === 'brand' || logo.type === 'icon') ? logo.id : '',
    });
  }
  function toggleIconMatchItem(
    turnId: number,
    siteId: string,
    checked: boolean,
  ) {
    const item = turnsRef.current.find((entry) => entry.id === turnId);
    if (
      !item ||
      item.state !== 'pending' ||
      !item.result?.plan ||
      !item.result.iconMatchPreview ||
      job.current
    )
      return;
    const currentIds = new Set(
      item.result.plan.iconMatches?.map((m) => m.siteId) ?? [],
    );
    if (checked) currentIds.add(siteId);
    else currentIds.delete(siteId);
    const nextMatches = item.result.iconMatchPreview.matches
      .filter((m) => currentIds.has(m.siteId))
      .map((m) => ({ siteId: m.siteId, logo: m.logo }));
    const nextPlan = {
      ...item.result.plan,
      iconMatches: nextMatches,
    };
    const nextResult = {
      ...item.result,
      total: nextMatches.length,
      plan: nextPlan,
    };
    updateTurns((items) =>
      items.map((entry) =>
        entry.id === turnId ? { ...entry, result: nextResult } : entry,
      ),
    );
  }

  function toggleSettingItem(turnId: number, itemId: string, checked: boolean) {
    const item = turnsRef.current.find((entry) => entry.id === turnId);
    if (
      !item ||
      item.state !== 'pending' ||
      !item.result?.settingsPlan ||
      !item.settingsBasePatch ||
      job.current
    )
      return;
    const preferences = readPreferences();
    const nextPatch = toggleAiSettingsPatchItem(
      item.settingsBasePatch,
      item.result.settingsPlan.patch,
      itemId,
      checked,
      preferences,
    );
    if (!Object.keys(nextPatch).length) return;
    try {
      if (item.draft && item.draftVersion && currentDraft(item)) {
        const nextDraft: Draft = {
          ...item.draft,
          settings: nextPatch,
        };
        const compiled = compileDraft(
          nextDraft,
          contextData(),
          planning.current.urls,
          previewOptions(item.siteIconPicked),
        );
        compiled.title = `最终计划 v${item.draftVersion} · ${compiled.title}`;
        planning.current.draft = nextDraft;
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === turnId
              ? {
                  ...entry,
                  draft: nextDraft,
                  result: compiled,
                  multiPlan: getAiMultiPlan(compiled),
                  error: '',
                }
              : entry,
          ),
        );
        return;
      }
      const sp = previewAiSettingsPlan(nextPatch, preferences);
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === turnId && entry.result
            ? {
                ...entry,
                result: {
                  ...entry.result,
                  lines: sp.lines,
                  total: sp.plan.changes.length,
                  settingsPlan: sp.plan,
                },
                error: '',
              }
            : entry,
        ),
      );
    } catch (cause) {
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === turnId
            ? {
                ...entry,
                error:
                  cause instanceof Error
                    ? cause.message
                    : '无法更新设置预览，请保留至少一个有效配置。',
              }
            : entry,
        ),
      );
    }
  }
  function toggleMultiStepItem(
    turnId: number,
    stepKey: string,
    checked: boolean,
  ) {
    const item = turnsRef.current.find((entry) => entry.id === turnId);
    if (
      !item ||
      item.state !== 'pending' ||
      !item.multiBaseSteps ||
      !item.multiCandidateSteps ||
      !item.draft ||
      !item.draftVersion ||
      !currentDraft(item) ||
      staleMultiBookmarks.has(item.id) ||
      job.current
    )
      return;
    const nextSelected = new Set(
      item.multiSelectedKeys ?? item.multiBaseSteps.map((step) => step.key),
    );
    if (checked) {
      const candidate = item.multiCandidateSteps.find(
        (step) => step.key === stepKey,
      );
      if (
        !candidate ||
        candidate.dependsOn.some((dep) => !nextSelected.has(dep))
      )
        return;
      nextSelected.add(stepKey);
    } else {
      nextSelected.delete(stepKey);
      let changed = true;
      while (changed) {
        changed = false;
        for (const candidate of item.multiCandidateSteps) {
          if (
            nextSelected.has(candidate.key) &&
            candidate.dependsOn.some((dep) => !nextSelected.has(dep))
          ) {
            nextSelected.delete(candidate.key);
            changed = true;
          }
        }
      }
    }
    const selectedSteps = item.multiBaseSteps.filter((step) =>
      nextSelected.has(step.key),
    );
    const activeSettings = item.result?.settingsPlan?.patch;
    if (!selectedSteps.length) {
      if (activeSettings) {
        const nextDraft: Draft = {
          ...item.draft,
          steps: [],
          settings: activeSettings,
        };
        const compiled = compileDraft(
          nextDraft,
          contextData(),
          planning.current.urls,
          previewOptions(),
        );
        compiled.title = `最终计划 v${item.draftVersion} · ${compiled.title}`;
        planning.current.draft = nextDraft;
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === turnId
              ? {
                  ...entry,
                  draft: nextDraft,
                  result: compiled,
                  multiPlan: undefined,
                  multiSelectedKeys: [],
                  error: '',
                }
              : entry,
          ),
        );
      } else {
        updateTurns((items) =>
          items.map((entry) => {
            if (entry.id !== turnId) return entry;
            if (!entry.result) {
              return {
                ...entry,
                multiPlan: undefined,
                multiSelectedKeys: [],
                error: '',
              };
            }
            const nextResult = { ...entry.result, total: 0 };
            delete nextResult.plan;
            return {
              ...entry,
              result: nextResult,
              multiPlan: undefined,
              multiSelectedKeys: [],
              error: '',
            };
          }),
        );
      }
      return;
    }
    const keyMap = new Map(
      selectedSteps.map((step, index) => [step.key, `s${index + 1}`]),
    );
    const remapRef = (value: string) =>
      value.startsWith('@step:')
        ? `@step:${keyMap.get(value.slice(6)) ?? value.slice(6)}`
        : value;
    const remappedSteps: Draft['steps'] = selectedSteps.map((step, index) => ({
      key: `s${index + 1}`,
      dependsOn: step.dependsOn
        .map((dep) => keyMap.get(dep))
        .filter((dep): dep is string => Boolean(dep)),
      intent: {
        ...step.intent,
        target: remapRef(step.intent.target),
        category: remapRef(step.intent.category),
        ...(step.intent.sourceFolder !== undefined
          ? { sourceFolder: remapRef(step.intent.sourceFolder) }
          : {}),
      },
    }));
    const nextDraft: Draft = {
      ...item.draft,
      steps: remappedSteps,
      ...(activeSettings ? { settings: activeSettings } : {}),
    };
    try {
      const compiled = compileDraft(
        nextDraft,
        contextData(),
        planning.current.urls,
        previewOptions(),
      );
      compiled.title = `最终计划 v${item.draftVersion} · ${compiled.title}`;
      planning.current.draft = nextDraft;
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === turnId
            ? {
                ...entry,
                draft: nextDraft,
                result: compiled,
                multiPlan: getAiMultiPlan(compiled),
                multiSelectedKeys: selectedSteps.map((step) => step.key),
                error: '',
              }
            : entry,
        ),
      );
    } catch (cause) {
      const message = localizedError(
        cause,
        language,
        t('ai.assistant.failedRetry'),
      );
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === turnId ? { ...entry, error: message } : entry,
        ),
      );
    }
  }
  function finishDraft(item: Turn) {
    if (
      !item.draftVersion ||
      planning.current.draft !== item.draft ||
      planning.current.version !== item.draftVersion
    )
      return;
    const final = turnsRef.current.find((t) => t.id === item.id);
    if (!final) return;
    const summary = [
      final.state === 'saved'
        ? t('ai.assistant.savedMessage')
        : t('ai.assistant.failedMessage'),
      final.note,
      final.error,
      ...(final.multiOutcomes?.map((o, i) =>
        t('ai.assistant.stepLabel', {
          step: i + 1,
          state: multiStepLabel(o.state, language),
          message: o.message,
        }),
      ) ?? []),
      ...(final.result?.steps?.map((s) => `${s.title} ${s.lines.join('；')}`) ??
        final.result?.lines ??
        []),
    ].join('\n');
    planning.current.settle(item.draftVersion, summary);
  }
  async function ask(prompt?: string) {
    if (
      !service ||
      !configured ||
      job.current ||
      !active ||
      historyRef.current.isRemoving() ||
      (historyRef.current.enabled &&
        (!historyRef.current.data || historyRef.current.error))
    )
      return;
    const attachment = prompt === undefined ? image : null;
    if (prompt === undefined && imagePreparing) return;
    const rawText = text.trim();
    const imagePrompt =
      attachment && !rawText ? t('ai.image.defaultPrompt') : '';
    const instruction =
      prompt ??
      (slashCommand
        ? rawText
          ? `${slashCommand.template}${rawText}`
          : slashCommand.requiresInput === false
            ? slashCommand.template
            : imagePrompt
              ? `${slashCommand.template}${imagePrompt}`
              : ''
        : rawText || imagePrompt);
    if (!instruction) return;
    if (instruction.length > AI_PROMPT_MAX_LENGTH) {
      setInputNotice(
        t('ai.assistant.promptLength', { max: AI_PROMPT_MAX_LENGTH }),
      );
      return;
    }
    if (prompt !== undefined) composer.current?.focus({ preventScroll: true });
    planning.current.restrict(instruction);
    setRestriction(planning.current.restricted);
    const { providerId, model, baseUrl } = configuration;
    const id = ++nextId.current;
    const thinking =
      resolveAiCapabilities(providerId, model).supportsThinkingToggle &&
      readPreferences().aiThinking !== false;
    let reasoning = '';
    setProgress({ id, reasoning, thinking });
    const running: Job = {
      controller: new AbortController(),
      action: 'ask',
      turnId: id,
      native: false,
    };
    service.prepareRequest?.(providerId, running.controller.signal, baseUrl);
    changeJob(running);
    try {
      if (historyRef.current.readonly) {
        planning.current.restore(historyRef.current.selected?.entries ?? []);
        planning.current.restrict(instruction);
        setRestriction(planning.current.restricted);
        await historyRef.current.resume();
      }
    } catch {
      if (isJob(running)) changeJob(null);
      return;
    }
    if (!isJob(running)) return;
    updateTurns((items) => [
      ...items.map((item) =>
        item.state === 'pending'
          ? item.draftVersion
            ? planning.current.restricted
              ? {
                  ...item,
                  state: 'ready' as const,
                  draftBlocked: t('ai.assistant.planOnlyBlocked'),
                }
              : item
            : {
                ...item,
                state: 'cancelled' as const,
                note: t('ai.assistant.cancelledNewRequest'),
              }
          : item,
      ),
      {
        id,
        text: instruction,
        ...(attachment ? { image: attachment } : {}),
        result: null,
        state: 'loading',
        error: '',
        note: '',
      },
    ]);
    if (prompt === undefined) {
      setText('');
      setSlashCommand(null);
      clearImage();
    }
    try {
      await historyRef.current.flush();
      if (!isJob(running)) return;
      if (!brandIndexRef.current.length)
        brandIndexRef.current = await loadBrandIndex().catch(() => []);
      if (!isJob(running)) return;
      const preferences = readPreferences();
      const shareCatalog = Boolean(preferences.aiShareCatalog);
      const shareBookmarks = Boolean(preferences.aiShareBookmarks);
      const catalogContext = shareCatalog
        ? buildCatalogContext(preferences.navigation)
        : null;
      const { bookmarkWorkspaceId } = contextData();
      const bookmarksContext =
        shareBookmarks && currentBookmarks.current.status === 'ready'
          ? buildBookmarkContext(
              currentBookmarks.current.nodes,
              bookmarkWorkspaceId,
              language,
            )
          : null;
      const settingsContext = buildSettingsContext(preferences);
      const explorations: AiExplorationStep[] = [];
      const seenQueries = new Set<string>();
      let accumulatedMetrics: AiReplyMetrics | undefined;
      let accumulatedReasoning = '';
      let response!: Awaited<ReturnType<typeof service.discuss>>;
      let checked!: ReturnType<typeof inspectDraft>;
      let hop = 0;

      while (true) {
        let hopReasoning = '';
        const hopStatus =
          hop > 0 ? t('ai.assistant.planningAfterExplore') : undefined;
        if (hopStatus) {
          setProgress({
            id,
            reasoning: accumulatedReasoning,
            thinking: false,
            statusText: hopStatus,
          });
        }
        response = await service.discuss(
          hop === 0
            ? instruction
            : '请基于以上本地查询结果继续完成用户的请求，直接给出最终答复或完整草案。',
          running.controller.signal,
          planning.current.context(),
          catalogContext?.json,
          settingsContext,
          language,
          bookmarksContext?.json,
          {
            provider: providerId,
            model,
            baseUrl,
            sessionId: openCodeSessionRef.current,
            thinking,
            autoLearnHabits: preferences.autoLearnHabits !== false,
            habits: preferences.habits ?? [],
            ...(bookmarkWorkspaceId
              ? { bookmarkWorkspace: 'oripel' as const }
              : {}),
            ...(hop === 0 && attachment ? { image: attachment } : {}),
            onProgress(text, thinkingNow) {
              if (!isJob(running)) return;
              hopReasoning = text;
              const combined = accumulatedReasoning
                ? hopReasoning
                  ? `${accumulatedReasoning}\n\n${hopReasoning}`
                  : accumulatedReasoning
                : hopReasoning;
              reasoning = combined;
              setProgress({
                id,
                reasoning: combined,
                thinking: thinkingNow,
                ...(hopStatus && !thinkingNow ? { statusText: hopStatus } : {}),
              });
            },
          },
        );
        if (!isJob(running)) return;
        setAuthenticationError('');
        accumulatedMetrics = mergeAiReplyMetrics(
          accumulatedMetrics,
          response.metrics,
        );
        if (hopReasoning.trim()) {
          accumulatedReasoning = accumulatedReasoning
            ? `${accumulatedReasoning}\n\n${hopReasoning}`
            : hopReasoning;
          reasoning = accumulatedReasoning;
        }
        checked = inspectDraft(
          response,
          contextData(),
          planning.current.urls,
          previewOptions(),
        );
        const canExplore = Boolean(
          response.query &&
          response.continueAfterQuery &&
          hop < AI_EXPLORATION_MAX_HOPS &&
          checked.queryInfo &&
          !checked.queryInfo.failed,
        );
        if (canExplore) {
          const fp = queryFingerprint(response.query!);
          if (!seenQueries.has(fp)) {
            seenQueries.add(fp);
            const scopeStatus =
              response.query!.scope === 'bookmarks'
                ? t('ai.assistant.exploringBookmarks')
                : response.query!.scope === 'categories'
                  ? t('ai.assistant.exploringCategories')
                  : t('ai.assistant.exploringSites');
            setProgress({
              id,
              reasoning,
              thinking: false,
              statusText: scopeStatus,
            });
            explorations.push({
              label:
                language === 'en'
                  ? t(
                      response.query!.scope === 'bookmarks'
                        ? 'nav.bookmarks'
                        : response.query!.scope === 'categories'
                          ? 'sites.tabCategories'
                          : 'sites.tabWebsites',
                    )
                  : checked.queryInfo!.label,
              summary:
                language === 'en'
                  ? checked.queryInfo!.label
                  : t('ai.query.matches', {
                      count: checked.queryInfo!.total,
                    }),
            });
            if (response.title && !sessionTitle.current)
              sessionTitle.current = response.title;
            planning.current.accept(
              hop === 0 ? instruction : '继续整理',
              response,
              checked.queryInfo!.lines,
              checked.feedback,
            );
            hop += 1;
            continue;
          }
        }
        break;
      }

      const compiled = response.draft
        ? prepareDraft(
            response.draft,
            planning.current.version + 1,
            checked.preview,
          )
        : { result: checked.preview, state: 'ready' as const };
      planning.current.accept(
        hop === 0 ? instruction : '继续整理',
        response,
        mayShareQuery(instruction, response.query) ? checked.local : undefined,
        [
          ...new Set([
            ...checked.feedback,
            ...('draftBlocked' in compiled &&
            compiled.draftBlocked &&
            !planning.current.restricted
              ? [compiled.draftBlocked]
              : []),
          ]),
        ],
      );
      const noChange = 'note' in compiled ? compiled.note : undefined;
      if (noChange) planning.current.settle(planning.current.version, noChange);
      const draftBlocked =
        'draftBlocked' in compiled ? compiled.draftBlocked : '';
      const hasRichGuidance = Boolean(response.overview || response.options);
      const needsCatalogInfo =
        !shareCatalog &&
        (checked.status === 'needs_info' ||
          Boolean(draftBlocked) ||
          checked.feedback.length > 0 ||
          Boolean(response.draft?.missing.length) ||
          (!hasRichGuidance &&
            /分类|目标|未找到|不存在|提供.*(?:分类|名称|网址)/u.test(
              response.message,
            )));
      const needsBookmarksInfo =
        !shareBookmarks &&
        /书签|bookmark/iu.test(instruction) &&
        (/共享书签|书签目录|书签权限/u.test(response.message) ||
          Boolean(response.draft?.unhandled.length) ||
          (!hasRichGuidance && !response.draft?.steps.length));
      const catalogSummary = catalogContext?.truncated
        ? `${catalogContext.includedSites}/${catalogContext.totalSites}`
        : '';
      const catalogNote =
        catalogSummary && shownCatalogTruncation.current !== catalogSummary
          ? t('ai.saved.catalog', { count: catalogSummary })
          : '';
      if (catalogSummary) shownCatalogTruncation.current = catalogSummary;
      const candidate = parseLearnedHabit(response.learnedHabit);
      let learnedHabit: string | undefined;
      if (candidate && preferences.autoLearnHabits !== false) {
        const current = readPreferences();
        const habits = current.habits ?? [];
        if (
          current.autoLearnHabits !== false &&
          !habits.some(
            (habit) => habit.toLowerCase() === candidate.toLowerCase(),
          ) &&
          updatePreferences({
            habits: normalizeAiHabits([...habits, candidate]),
          })
        )
          learnedHabit = candidate;
      }
      if (response.title && !sessionTitle.current)
        sessionTitle.current = response.title;
      updateTurns((items) =>
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                ...compiled,
                message: response.message,
                reasoning,
                ...(explorations.length ? { explorations } : {}),
                ...(response.overview ? { overview: response.overview } : {}),
                ...(response.options ? { options: response.options } : {}),
                ...(response.suggestions
                  ? { suggestions: response.suggestions }
                  : {}),
                ...(accumulatedMetrics ? { metrics: accumulatedMetrics } : {}),
                ...(learnedHabit ? { learnedHabit } : {}),
                ...(noChange || catalogNote
                  ? { note: noChange || catalogNote }
                  : {}),
                ...(needsCatalogInfo ? { suggestCatalogShare: true } : {}),
                ...(needsBookmarksInfo ? { suggestBookmarksShare: true } : {}),
                draftVersion:
                  response.draft && !noChange
                    ? planning.current.version
                    : undefined,
                draft: noChange ? null : response.draft,
              }
            : response.draft && item.draftVersion && item.state === 'pending'
              ? {
                  ...item,
                  state: 'cancelled',
                  note: t('ai.assistant.superseded'),
                }
              : item,
        ),
      );
    } catch (cause) {
      if (job.current === running) {
        const error =
          cause instanceof AiMalformedResponseError ||
          cause instanceof AiImageRequestError ||
          cause instanceof AiPermissionError ||
          cause instanceof AiSensitiveInputError
            ? cause.message
            : localizedError(cause, language, t('ai.assistant.failedRetry'));
        if (cause instanceof AiAuthenticationError)
          setAuthenticationError(t('ai.error.authentication'));
        updateTurns((items) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  // The service detects saved secrets without exposing them to UI.
                  text:
                    cause instanceof AiSensitiveInputError
                      ? t('ai.assistant.sensitiveHidden')
                      : item.text,
                  state: 'failed',
                  reasoning,
                  error,
                }
              : item,
          ),
        );
      }
    } finally {
      if (job.current === running) {
        setProgress(null);
        changeJob(null);
      }
    }
  }
  function staleSettings(plan: AiSettingsPlan) {
    return (
      settingsVersion !== undefined && plan.baseSettings !== settingsVersion
    );
  }
  function stale(plan: AiPlan, latestBookmarks = bookmarks) {
    if (!plan.bookmark)
      return (
        navigation !== undefined &&
        plan.baseNavigation !== aiNavigationVersion(navigation)
      );
    if (latestBookmarks.status !== 'ready' || !latestBookmarks.canWrite)
      return true;
    try {
      return (
        plan.bookmark.baseline !==
        bookmarkPlanVersion(latestBookmarks.nodes, plan.bookmark.command)
      );
    } catch {
      return true;
    }
  }
  async function runConfirmation(running: Job, work: () => Promise<void>) {
    const epoch = h.data?.epoch;
    changeJob(running);
    const execute = async () => {
      if (!isJob(running)) return;
      if (h.enabled) await h.assertEpoch(epoch);
      if (!isJob(running)) return;
      await work();
      await historyRef.current.flush().catch(() => {});
    };
    try {
      if (h.enabled) {
        if (!navigator.locks) throw new Error(t('ai.assistant.noLocks'));
        await navigator.locks.request(
          AI_HISTORY_EXECUTION_LOCK,
          { mode: 'shared' },
          execute,
        );
      } else await execute();
    } catch (cause) {
      if (isJob(running))
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === running.turnId
              ? {
                  ...entry,
                  state: 'failed',
                  error: localizedError(
                    cause,
                    language,
                    t('ai.assistant.failedShort'),
                  ),
                }
              : entry,
          ),
        );
    } finally {
      if (isJob(running)) changeJob(null);
    }
  }

  async function confirmPlan(id: number, origin?: HTMLElement | null) {
    const item = turnsRef.current.find((entry) => entry.id === id);
    const plan = item?.result?.plan;
    const settingsPlan = item?.result?.settingsPlan;
    const preferences = readPreferences();
    const prevThemeMode = preferences.themeMode;
    const nextThemeMode = settingsPlan?.patch.themeMode;
    const prevThemePalette = preferences.themePalette ?? 'default';
    const nextThemePalette = settingsPlan?.patch.themePalette;
    const shouldRevealTheme = Boolean(
      revealTheme &&
      ((nextThemeMode && nextThemeMode !== prevThemeMode) ||
        (nextThemePalette && nextThemePalette !== prevThemePalette)),
    );
    if (
      (!plan && !settingsPlan) ||
      item?.result?.kind !== 'plan' ||
      item.state !== 'pending' ||
      (Boolean(item.draftVersion) && !currentDraft(item)) ||
      job.current ||
      (plan && handledPlans.current.has(plan)) ||
      (settingsPlan && handledSettingsPlans.current.has(settingsPlan)) ||
      !configured ||
      !active ||
      (plan && stale(plan, currentBookmarks.current)) ||
      (settingsPlan && staleSettings(settingsPlan)) ||
      historyRef.current.isRemoving() ||
      (historyRef.current.enabled &&
        (historyRef.current.readonly ||
          !historyRef.current.data ||
          historyRef.current.error))
    )
      return;

    const running: Job = {
      controller: new AbortController(),
      action: 'execute',
      turnId: id,
      native: Boolean(plan?.bookmark),
    };
    await runConfirmation(running, async () => {
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === id
            ? { ...entry, state: 'running', error: '', confirmedAt: Date.now() }
            : entry,
        ),
      );
      let partialError: string | undefined;
      try {
        await historyRef.current.flush();
        if (!isJob(running)) return;
        if (plan) handledPlans.current.add(plan);
        if (settingsPlan) handledSettingsPlans.current.add(settingsPlan);
        let saved = false;
        let note = '';
        if (plan && settingsPlan) {
          if (plan.bookmark) {
            await bookmarks.executePlan(
              plan.bookmark,
              running.controller.signal,
            );
            try {
              saved = await applyAiSettings(
                settingsPlan,
                running.controller.signal,
              );
              if (!saved)
                note = t('ai.saved.settingsPendingAfterBookmark', {
                  count: settingsPlan.changes.length,
                });
            } catch (settingsCause) {
              partialError = t('ai.saved.settingsFailedAfterBookmark', {
                reason: localizedError(
                  settingsCause,
                  language,
                  t('ai.assistant.failedRetry'),
                ),
              });
              throw settingsCause;
            }
          } else {
            saved = await executeAiCombinedPlan(
              plan,
              settingsPlan,
              running.controller.signal,
            );
            if (!saved)
              note = t('ai.saved.mixedPending', {
                count: settingsPlan.changes.length,
              });
          }
        } else if (settingsPlan) {
          saved = await applyAiSettings(
            settingsPlan,
            running.controller.signal,
          );
        } else {
          saved = plan!.bookmark
            ? await bookmarks
                .executePlan(plan!.bookmark, running.controller.signal)
                .then(() => true)
            : await executeAiPlan(plan!, running.controller.signal);
          if (plan!.intent.action === 'match_site_icons') {
            note = saved
              ? t('ai.saved.icons', { count: plan!.iconMatches?.length ?? 0 })
              : '';
          }
        }
        if (settingsPlan && saved)
          note = summarizeSavedTurn(item, currentSummaryLanguage());
        if (job.current === running) {
          if (shouldRevealTheme && revealTheme) {
            applyDocumentTheme(
              prevThemeMode,
              THEME_ENVIRONMENT,
              prevThemePalette,
            );
            revealTheme(origin ?? null, () =>
              applyDocumentTheme(
                nextThemeMode ?? prevThemeMode,
                THEME_ENVIRONMENT,
                nextThemePalette ?? prevThemePalette,
              ),
            );
          }
          if (!saved && !item.draftVersion) {
            planning.current.clear();
            setRestriction(planning.current.restricted);
          }
          updateTurns((items) =>
            items.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    state: saved ? 'saved' : 'unsaved',
                    note,
                    verifiedAt: Date.now(),
                  }
                : entry,
            ),
          );
        }
      } catch (cause) {
        if (!item.draftVersion) planning.current.clear();
        setRestriction(planning.current.restricted);
        if (job.current === running)
          updateTurns((items) =>
            items.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    state: 'failed',
                    error:
                      partialError ??
                      localizedError(
                        cause,
                        language,
                        t('ai.assistant.failedRetry'),
                      ),
                  }
                : entry,
            ),
          );
      } finally {
        finishDraft(item);
      }
    });
  }
  async function confirmMulti(id: number, origin?: HTMLElement | null) {
    const item = turnsRef.current.find((entry) => entry.id === id);
    const plan = item?.multiPlan;
    const settingsPlan = item?.result?.settingsPlan;
    const preferences = readPreferences();
    const prevThemeMode = preferences.themeMode;
    const nextThemeMode = settingsPlan?.patch.themeMode;
    const prevThemePalette = preferences.themePalette ?? 'default';
    const nextThemePalette = settingsPlan?.patch.themePalette;
    const shouldRevealTheme = Boolean(
      revealTheme &&
      ((nextThemeMode && nextThemeMode !== prevThemeMode) ||
        (nextThemePalette && nextThemePalette !== prevThemePalette)),
    );
    if (
      !plan ||
      item.result?.kind !== 'multi' ||
      item.state !== 'pending' ||
      (Boolean(item.draftVersion) && !currentDraft(item)) ||
      (settingsPlan &&
        (handledSettingsPlans.current.has(settingsPlan) ||
          staleSettings(settingsPlan))) ||
      job.current ||
      !active ||
      !configured ||
      historyRef.current.isRemoving() ||
      (historyRef.current.enabled &&
        (historyRef.current.readonly ||
          !historyRef.current.data ||
          historyRef.current.error))
    )
      return;
    const hasBookmarkSteps = plan.steps.some((step) => Boolean(step.bookmark));
    const running: Job = {
      controller: new AbortController(),
      action: 'multi',
      turnId: id,
      native: hasBookmarkSteps,
    };
    await runConfirmation(running, async () => {
      const update = (
        outcomes: MultiStepOutcome[],
        state: TurnState = 'running',
        note = '',
      ) =>
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  state,
                  multiOutcomes: outcomes,
                  note,
                  confirmedAt: entry.confirmedAt ?? Date.now(),
                  ...(state !== 'running' ? { verifiedAt: Date.now() } : {}),
                }
              : entry,
          ),
        );
      update(
        plan.steps.map(() => ({ state: 'waiting', at: null, message: '' })),
      );
      try {
        await historyRef.current.flush();
        if (settingsPlan) handledSettingsPlans.current.add(settingsPlan);
        const result = await executeAiMulti(
          plan,
          running.controller.signal,
          async (outcomes) => {
            update(outcomes);
            await historyRef.current.flush();
          },
          hasBookmarkSteps
            ? () => ({
                ready: currentBookmarks.current.status === 'ready',
                canWrite: currentBookmarks.current.canWrite,
                nodes: currentBookmarks.current.nodes,
                execute: (bmPlan, signal) =>
                  bookmarks.executePlan(bmPlan, signal),
              })
            : undefined,
          language,
        );
        const operations = result.outcomes.filter(
          (step) => step.state === 'completed',
        ).length;
        if (result.complete && settingsPlan) {
          const count = settingsPlan.changes.length;
          try {
            const saved = await applyAiSettings(
              settingsPlan,
              running.controller.signal,
            );
            if (shouldRevealTheme && revealTheme) {
              applyDocumentTheme(
                prevThemeMode,
                THEME_ENVIRONMENT,
                prevThemePalette,
              );
              revealTheme(origin ?? null, () =>
                applyDocumentTheme(
                  nextThemeMode ?? prevThemeMode,
                  THEME_ENVIRONMENT,
                  nextThemePalette ?? prevThemePalette,
                ),
              );
            }
            update(
              result.outcomes,
              saved ? 'saved' : 'unsaved',
              saved
                ? summarizeSavedTurn(item, currentSummaryLanguage())
                : t('ai.saved.settingsPendingAfterNavigation', {
                    count,
                    operations,
                  }),
            );
          } catch (settingsCause) {
            update(
              result.outcomes,
              'failed',
              t('ai.saved.settingsFailedAfterNavigation', {
                operations,
                reason: localizedError(
                  settingsCause,
                  language,
                  t('ai.assistant.failedRetry'),
                ),
              }),
            );
          }
        } else {
          update(
            result.outcomes,
            result.complete ? 'saved' : 'failed',
            settingsPlan
              ? `${result.message} ${t('ai.saved.settingsSkipped')}`
              : result.message,
          );
        }
      } catch (cause) {
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  state: 'failed',
                  error:
                    (cause instanceof Error
                      ? localizedError(
                          cause,
                          language,
                          t('ai.assistant.failedRetry'),
                        )
                      : t('ai.assistant.resultUnconfirmed')) +
                    (settingsPlan ? ` ${t('ai.saved.settingsSkipped')}` : ''),
                  multiOutcomes: entry.multiOutcomes?.map((step) =>
                    step.state === 'waiting'
                      ? { ...step, state: 'not_run' }
                      : step.state === 'running'
                        ? {
                            ...step,
                            state: 'unknown',
                            message: t('ai.multi.interrupted'),
                          }
                        : step,
                  ),
                }
              : entry,
          ),
        );
      } finally {
        if (item.draftVersion) finishDraft(item);
        else planning.current.clear();
        setRestriction(planning.current.restricted);
      }
    });
  }
  function cancelPlan(id: number) {
    if (job.current) return;
    const target = turnsRef.current.find((t) => t.id === id);
    if (
      !target ||
      target.state !== 'pending' ||
      (target.draftVersion && !currentDraft(target))
    )
      return;
    if (target?.draftVersion)
      planning.current.settle(
        target.draftVersion,
        '用户已取消该计划，未执行修改。',
      );
    updateTurns((items) =>
      items.map((item) =>
        item.id === id && item.state === 'pending'
          ? { ...item, state: 'cancelled' }
          : item,
      ),
    );
  }

  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLOListElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  const reviewed = useRef(new Set<number>());
  const { toggleSidebar } = useSidebar();
  const [inputNotice, setInputNotice] = useState('');
  const showInputLimit =
    text.length >= AI_PROMPT_MAX_LENGTH * 0.9 || inputNotice;
  const limitId = useId();
  useEffect(() => setInputNotice(''), [text, active]);
  useEffect(() => {
    if (sessionFocus) composer.current?.focus({ preventScroll: true });
  }, [sessionFocus]);
  const following = useRef(true);
  const scrollPosition = useRef(0);
  const [away, setAway] = useState(false);
  const titleId = useId();
  const hintId = useId();
  const composing = useRef(false);
  const menuLatest = useRef(false);
  const pending = turns.some((item) => item.state === 'pending');
  const busy = Boolean(task);
  const newSessionDisabled =
    busy || Boolean(h.error) || h.saving || !h.data || imagePreparing;
  const historyQuickReply =
    !turns.length && configured && service && h.data && !h.error
      ? pastEntries.at(-1)
      : undefined;
  const executionProtected = hasProtectedExecution(task, turns);
  const executionStatus =
    task?.action === 'multi'
      ? t('ai.multi.executing')
      : task?.native
        ? t('ai.multi.checking')
        : t('ai.multi.recording');
  const focusInitial = useCallback(() => {
    const field = root.current?.querySelector<HTMLElement>(
      !service ? 'h1' : '#ai-request',
    );
    if (field && !field.matches(':disabled'))
      field.focus({ preventScroll: true });
    else
      root.current
        ?.querySelector<HTMLElement>('h1')
        ?.focus({ preventScroll: true });
  }, [service]);
  const closeSidebar = useCallback(() => {
    setDrawerOpen(false);
    const trigger = root.current?.querySelector<HTMLButtonElement>(
      'button.ai-session-action',
    );
    if (trigger && !trigger.disabled && trigger.getClientRects().length)
      trigger.focus({ preventScroll: true });
    else focusInitial();
  }, [focusInitial]);
  const historyEpoch = useRef(h.data?.epoch);
  const observedEpoch = h.data?.epoch;
  useLayoutEffect(() => {
    const previous = historyEpoch.current;
    historyEpoch.current = observedEpoch;
    if (!previous || previous === observedEpoch) return;
    cancel();
    planning.current.clear(true);
    shownCatalogTruncation.current = '';
    setRestriction(false);
    setConfirmation(null);
    updateTurns(() => []);
  }, [observedEpoch, cancel, updateTurns]);
  useEffect(() => {
    if (!h.enabled) return;
    function archiveOnPageHide(event: PageTransitionEvent) {
      const history = historyRef.current;
      if (
        event.persisted ||
        history.readonly ||
        hasProtectedExecution(job.current, turnsRef.current)
      )
        return;
      // The latest staged snapshot remains read-only on reload if the final write is interrupted.
      history.archive(
        toHistoryInputs(
          archiveTurns(turnsRef.current, t('ai.assistant.archived')),
          language,
        ),
        sessionTitle.current,
      );
    }
    window.addEventListener('pagehide', archiveOnPageHide);
    return () => window.removeEventListener('pagehide', archiveOnPageHide);
  }, [h.enabled, language, t]);
  useImperativeHandle(ref, () => ({
    prepareEnter() {},
    prepareLeave() {
      if (hasProtectedExecution(job.current, turnsRef.current)) return false;
      cancel('', { preservePlanning: true });
      return true;
    },
    focusInitial,
    invalidateConfiguration() {
      setAuthenticationError('');
      planning.current.clear();
      setRestriction(planning.current.restricted);
      // A Key change must not interrupt verification or its final checkpoint.
      if (hasProtectedExecution(job.current, turnsRef.current)) return;
      cancel(t('ai.assistant.keyChanged'));
      updateTurns((items) =>
        items.map((item) =>
          item.state === 'pending'
            ? {
                ...item,
                state: 'cancelled',
                note: t('ai.assistant.keyChangedPlan'),
              }
            : item,
        ),
      );
    },
  }));
  useEffect(() => {
    if (active) focusInitial();
  }, [active, focusInitial]);
  useLayoutEffect(() => {
    if (!active || !viewport.current) return;
    const node = viewport.current;
    // A new long confirmation card starts at its overview, not its last button.
    // Never pull a reader away from an older message.
    const latest = turns.at(-1);
    if (latest?.state === 'pending' && !reviewed.current.has(latest.id)) {
      reviewed.current.add(latest.id);
      const card = content.current?.querySelector<HTMLElement>(
        `[data-ai-turn="${latest.id}"] [aria-label="${t('ai.assistant.result')}"]`,
      );
      if (following.current && card && card.offsetHeight > node.clientHeight) {
        node.scrollTop +=
          card.getBoundingClientRect().top - node.getBoundingClientRect().top;
        following.current = false;
        scrollPosition.current = node.scrollTop;
        setAway(true);
        return;
      }
    }
    node.scrollTop = !(turnsRef.current.length || pastEntries.length)
      ? 0
      : following.current
        ? node.scrollHeight
        : scrollPosition.current;
  }, [active, turns, pastEntries, t]);
  useEffect(() => {
    if (!active) return;
    const resize = new ResizeObserver((entries) => {
      // Match the ai-workspace container query, including fractional widths.
      for (const entry of entries) {
        if (entry.target === root.current)
          setDrawer(entry.contentRect.width < 800);
      }
      if (
        viewport.current?.clientHeight &&
        (turnsRef.current.length || pastEntries.length)
      ) {
        const node = viewport.current;
        if (following.current) node.scrollTop = node.scrollHeight;
        const atBottom =
          node.scrollHeight - node.clientHeight - node.scrollTop <= 48;
        if (atBottom) following.current = true;
        setAway(!atBottom);
      }
      const field = composer.current;
      if (field) {
        field.style.height = 'auto';
        field.style.height = `${field.scrollHeight}px`;
      }
    });
    if (messageFlowRef.current) resize.observe(messageFlowRef.current);
    if (root.current) resize.observe(root.current);
    return () => resize.disconnect();
  }, [active, pastEntries.length]);
  useLayoutEffect(() => {
    if (!active || !composer.current) return;
    composer.current.style.height = 'auto';
    composer.current.style.height = `${composer.current.scrollHeight}px`;
    if (
      following.current &&
      viewport.current &&
      (turnsRef.current.length || pastEntries.length)
    )
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [text, active, pastEntries.length]);
  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        composing.current ||
        event.keyCode === 229 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest('[role="dialog"], [role="menu"], [role="listbox"]')
      )
        return;
      event.preventDefault();
      if (historyView && drawer) {
        closeSidebar();
        return;
      }
      onRequestClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, closeSidebar, onRequestClose, historyView, drawer]);

  useEffect(() => {
    // Freeze each recovered card's outcome. A later write failure must not make
    // an earlier, successfully saved operation look unsaved again.
    if (
      saveStatus.state !== 'saved' ||
      !turns.some((item) => item.state === 'unsaved')
    )
      return;
    updateTurns((items) =>
      items.map((item) =>
        item.state === 'unsaved'
          ? {
              ...item,
              state: 'saved',
              note: t('ai.assistant.retrySaved'),
            }
          : item,
      ),
    );
  }, [saveStatus.state, turns, updateTurns, t]);
  function status(item: Turn) {
    if (
      item.draftVersion &&
      item.state === 'pending' &&
      (staleMultiBookmarks.has(item.id) ||
        (item.multiPlan &&
          navigation &&
          item.multiPlan.baseline !== multiNavigationVersion(navigation)) ||
        (item.result?.plan && stale(item.result.plan)))
    )
      return t('ai.assistant.stalePlan');
    if (item.draftVersion && item.draftBlocked && item.state === 'ready')
      return t('ai.assistant.previewBlocked', { reason: item.draftBlocked });
    if (item.draftVersion && item.state === 'ready')
      return t('ai.assistant.discussionDraft');
    if (item.result?.title === '管理讨论')
      return t('ai.assistant.discussionItem');
    if (item.result?.kind === 'multi') {
      if (item.state === 'pending') return t('ai.assistant.previewPending');
      if (item.state === 'running') return t('ai.assistant.runningSteps');
      if (item.state === 'cancelled')
        return item.note || t('ai.assistant.cancelledNoSteps');
      return item.note || t('ai.assistant.stoppedCheck');
    }
    if (item.state === 'loading')
      return progress?.id === item.id
        ? progress.statusText ||
            (progress.thinking
              ? t('ai.assistant.thinking')
              : t('ai.assistant.processing'))
        : t('ai.assistant.processing');
    if (item.state === 'saved')
      return item.note || t('ai.assistant.savedSuccess');
    if (item.state === 'unsaved')
      return saveStatus.state === 'saved'
        ? t('ai.assistant.retrySaved')
        : t('ai.assistant.unsavedWarning');
    const hasExecutablePlan = Boolean(
      item.result?.plan || item.result?.settingsPlan,
    );
    if (item.state === 'failed')
      return hasExecutablePlan
        ? t('ai.assistant.failedCheck')
        : t('ai.assistant.requestFailed');
    if (item.state === 'cancelled')
      return hasExecutablePlan
        ? t('ai.assistant.cancelledUnchanged')
        : t('ai.assistant.cancelledRequest');
    if (item.state === 'running') return t('ai.assistant.runningNoRepeat');
    if (item.state === 'pending' && hasExecutablePlan) {
      const planStale = Boolean(
        (item.result?.plan && stale(item.result.plan)) ||
        (item.result?.settingsPlan && staleSettings(item.result.settingsPlan)),
      );
      return planStale
        ? t('ai.assistant.planExpired')
        : t('ai.assistant.pendingConfirm');
    }
    if (item.result?.title === '需要补充信息')
      return t('ai.assistant.noChanges');
    return t('ai.assistant.queryDone');
  }
  function historyAction(
    action: 'new' | 'select' | 'delete',
    id?: string,
    confirmed = false,
  ) {
    if (job.current) return;
    if (action === 'select' && id === h.selected?.id && !h.readonly) {
      return;
    }
    const hasDraft = Boolean(text.trim() || image);
    if (action === 'new' && !hasMessages && !hasDraft && !pending) {
      setDrawerOpen(false);
      focusInitial();
      return;
    }
    if (
      !confirmed &&
      (action === 'delete' || pending || (action === 'new' && hasDraft))
    ) {
      confirmationTrigger.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (drawer && drawerOpen) {
        setDrawerOpen(false);
        confirmationTrigger.current =
          root.current?.querySelector<HTMLElement>(
            'button.ai-session-action',
          ) ?? null;
      }
      setConfirmation(id ? { action, id } : { action });
      return;
    }
    setConfirmation(null);
    if (action === 'delete' && id !== h.selected?.id) {
      void h.remove(id!);
      return;
    }
    planning.current.clear(true);
    shownCatalogTruncation.current = '';
    setRestriction(planning.current.restricted);
    if (action === 'delete') {
      void h.remove(id!).then((removed) => {
        if (removed) {
          openCodeSessionRef.current = createOpenCodeSessionId();
          sessionTitle.current = undefined;
          turnsRef.current = [];
          setTurns([]);
          setText('');
          clearImage();
          setSlashCommand(null);
        }
      });
      return;
    }
    if (h.enabled && !h.readonly) {
      updateTurns((items) => archiveTurns(items, t('ai.assistant.archived')));
      h.archive(
        toHistoryInputs(turnsRef.current, language),
        sessionTitle.current,
      );
    }
    if (action === 'new') {
      void h
        .flush()
        .then(() => {
          if (h.start()) {
            openCodeSessionRef.current = createOpenCodeSessionId();
            sessionTitle.current = undefined;
            turnsRef.current = [];
            setTurns([]);
            setText('');
            clearImage();
            setSlashCommand(null);
            setDrawerOpen(false);
            setVisibleCount(20);
            setSessionFocus((n) => n + 1);
            following.current = true;
          }
        })
        .catch(() => {});
    } else {
      const target = h.data?.sessions.find((item) => item.id === id);
      if (target) {
        openCodeSessionRef.current = createOpenCodeSessionId();
        sessionTitle.current = undefined;
        turnsRef.current = [];
        setTurns([]);
        setText('');
        clearImage();
        setSlashCommand(null);
        h.select(target);
        setDrawerOpen(false);
        setSessionFocus((n) => n + 1);
        following.current = true;
        setVisibleCount(20);
      }
    }
  }
  function returnFromConfirmation() {
    setConfirmation(null);
    requestAnimationFrame(() => {
      if (
        root.current?.closest('[inert]') ||
        document.activeElement !== document.body
      )
        return;
      const trigger = confirmationTrigger.current;
      if (
        trigger?.isConnected &&
        trigger.getClientRects().length &&
        !trigger.matches(':disabled')
      )
        trigger.focus({ preventScroll: true });
      else focusInitial();
    });
  }
  function exploreDetails() {
    // Keep the disclosure in place while it opens. The message-flow observer
    // measures the new scroll range, including disclosures in chat history.
    if (viewport.current) {
      following.current = false;
      scrollPosition.current = viewport.current.scrollTop;
    }
  }
  function showLatest() {
    following.current = true;
    setAway(false);
    if (viewport.current) {
      const reduced = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      if (reduced) {
        viewport.current.scrollTop = viewport.current.scrollHeight;
      } else {
        viewport.current.scrollTo({
          top: viewport.current.scrollHeight,
          behavior: 'smooth',
        });
      }
      viewport.current.focus({ preventScroll: true });
    }
  }
  const historyContent = Boolean(
    confirmation && confirmation.action !== 'delete',
  );
  useEffect(() => {
    if (confirmation && confirmation.action !== 'delete')
      root.current
        ?.querySelector<HTMLElement>(
          `[aria-label="${t('ai.assistant.confirm')}"] button`,
        )
        ?.focus({ preventScroll: true });
  }, [confirmation, t]);

  const settingsHint =
    authenticationError ||
    (configuration.providerId === 'custom' && !configuration.baseUrl
      ? t('ai.error.invalidBaseUrl')
      : configuration.providerId === 'custom' && !configuration.model
        ? t('ai.error.missingModel')
        : configuration.status === 'mismatch'
          ? t('ai.error.keyBaseUrlMismatch')
          : configuration.status === 'unconfigured' && !configured
            ? t('ai.assistant.needKey', {
                provider: AI_PROVIDERS[configuration.providerId].name,
              })
            : configuration.status === 'error'
              ? t('ai.assistant.keyReadError')
              : '');
  return (
    <section
      ref={root}
      role="region"
      aria-labelledby={titleId}
      data-ai-assistant=""
      data-configured={configured}
      data-history-readonly={h.readonly}
      data-sidebar-open={historyView}
      data-sidebar-animated={sidebarAnimated || undefined}
      className="ai-assistant relative flex h-full min-h-0 min-w-0 overflow-hidden"
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      {h.enabled && (
        <>
          <div
            className="ai-session-sidebar-shell"
            aria-hidden={!historyView || undefined}
            inert={!historyView}
          >
            <aside
              className="ai-session-sidebar flex min-h-0 flex-col border-r border-border/60 bg-muted/35 dark:bg-background/35"
              aria-label={t('ai.assistant.historyList')}
            >
              <div className="flex h-12 shrink-0 items-center justify-between gap-1.5 px-2.5">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('ai.assistant.newSession')}
                  className="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 type-label text-sidebar-foreground"
                  disabled={newSessionDisabled}
                  onClick={() => historyAction('new')}
                >
                  <Plus className="size-4 text-muted-foreground" />
                  {t('ai.assistant.newSession')}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('ai.assistant.closeHistory')}
                  title={t('ai.assistant.closeHistory')}
                  className="ai-sidebar-drawer-close"
                  onClick={closeSidebar}
                >
                  <PanelLeft />
                </Button>
              </div>
              <ScrollArea
                className="min-h-0 flex-1"
                viewportProps={{
                  className:
                    'py-1.5 pl-2 pr-5 [&>div]:w-full [&>div]:table-fixed',
                }}
              >
                <p className="px-2 py-1.5 type-meta text-muted-foreground">
                  {t('ai.assistant.history')}
                </p>
                {!h.data ? (
                  <p className="px-2 py-2 type-meta text-muted-foreground">
                    {h.error
                      ? t('ai.assistant.historyUnavailable')
                      : t('ai.assistant.historyLoading')}
                  </p>
                ) : !h.data.sessions.length ? (
                  <p className="px-2 py-2 type-meta text-muted-foreground">
                    {t('ai.assistant.historyEmpty')}
                  </p>
                ) : null}
                <nav
                  aria-label={t('ai.assistant.history')}
                  className="space-y-0.5"
                >
                  {(h.data?.sessions ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="group flex min-w-0 items-center rounded-md transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-sidebar-accent/45 data-[current=true]:bg-sidebar-accent data-[current=true]:hover:bg-sidebar-accent"
                      data-current={h.selected?.id === item.id || undefined}
                    >
                      <Button
                        variant="ghost"
                        disabled={busy || h.saving}
                        aria-current={
                          h.selected?.id === item.id ? 'page' : undefined
                        }
                        className="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 type-label text-left text-sidebar-foreground transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-transparent aria-[current=page]:bg-transparent aria-[current=page]:text-sidebar-accent-foreground dark:hover:bg-transparent"
                        title={sessionLabel(item.title)}
                        onClick={() => historyAction('select', item.id)}
                      >
                        <MessageSquare className="size-3.5 shrink-0 text-muted-foreground group-data-[current=true]:text-foreground" />
                        <span className="min-w-0 truncate">
                          {sessionLabel(item.title)}
                        </span>
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={t('ai.assistant.sessionOptions', {
                              title: sessionLabel(item.title),
                            })}
                            disabled={busy || h.saving}
                            className="mr-1 shrink-0 opacity-70 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 group-data-[current=true]:opacity-100 sm:opacity-0"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          <p className="px-2 py-1 type-meta text-muted-foreground">
                            {new Date(item.updatedAt).toLocaleString()}
                          </p>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => historyAction('delete', item.id)}
                          >
                            <Trash2 />
                            {t('ai.assistant.deleteSession')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))}
                </nav>
              </ScrollArea>
            </aside>
          </div>
          <div
            aria-hidden="true"
            className="ai-sidebar-backdrop"
            onClick={closeSidebar}
          />
        </>
      )}
      <div className="ai-chat-pane flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="ai-header flex h-12 shrink-0 items-center gap-1 px-2 sm:gap-2 sm:px-5">
          {showNavigationTrigger && (
            <SidebarTrigger
              aria-label={t('ai.assistant.openNav')}
              className="md:hidden"
            >
              <OripelLogo />
            </SidebarTrigger>
          )}
          {h.enabled && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={
                historyView
                  ? t('ai.assistant.collapseHistory')
                  : t('ai.assistant.expandHistory')
              }
              className="ai-session-action"
              aria-expanded={historyView}
              title={
                historyView
                  ? t('ai.assistant.collapseHistory')
                  : t('ai.assistant.expandHistory')
              }
              disabled={busy}
              onClick={toggleHistory}
            >
              <PanelLeft className="hidden md:block" />
              <MessageSquare className="md:hidden" />
            </Button>
          )}
          {h.enabled && !historyView && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('ai.assistant.newSession')}
              title={t('ai.assistant.newSession')}
              disabled={newSessionDisabled}
              onClick={() => historyAction('new')}
            >
              <SquarePen />
            </Button>
          )}
          <h1
            id={titleId}
            tabIndex={-1}
            className="min-w-fit flex-1 truncate whitespace-nowrap type-label text-muted-foreground outline-none"
          >
            Pel
          </h1>
          {configured && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-w-0 shrink max-w-[44%] gap-1 text-muted-foreground sm:max-w-52"
                  aria-label={t('ai.assistant.switchModel', {
                    model: configuration.model,
                  })}
                  title={configuration.model}
                  disabled={busy}
                >
                  <span className="truncate">{configuration.model}</span>
                  <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-64 max-w-[min(24rem,90vw)] overflow-y-auto"
              >
                <DropdownMenuRadioGroup
                  value={configuration.model}
                  onValueChange={(model) =>
                    selectAiModel(configuration.providerId, model)
                  }
                >
                  {configuration.models.map((model) => (
                    <DropdownMenuRadioItem
                      key={model}
                      value={model}
                      className="[overflow-wrap:anywhere]"
                    >
                      {model}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('ai.assistant.moreAria')}
                title={t('ai.assistant.more')}
                disabled={busy}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(event) => {
                if (!active) event.preventDefault();
                if (menuLatest.current) {
                  event.preventDefault();
                  menuLatest.current = false;
                  queueMicrotask(showLatest);
                }
              }}
            >
              <DropdownMenuItem
                disabled={executionProtected}
                onSelect={onRequestSettings}
              >
                {t('ai.assistant.pelSettings')}
              </DropdownMenuItem>
              <DropdownMenuItem className="md:hidden" onSelect={toggleSidebar}>
                {t('ai.assistant.openNav')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="md:hidden"
                disabled={executionProtected}
                onSelect={onRequestClose}
              >
                {t('ai.assistant.backSearch')}
              </DropdownMenuItem>
              {hasMessages && away && !historyContent && (
                <DropdownMenuItem
                  onSelect={() => {
                    menuLatest.current = true;
                  }}
                >
                  {t('ai.assistant.viewLatest')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <p
          role="status"
          className="sr-only"
          aria-live="polite"
          aria-atomic="true"
        >
          {executionProtected
            ? executionStatus
            : busy
              ? task?.action === 'execute'
                ? t('ai.assistant.running')
                : t('ai.assistant.processing')
              : turns.length
                ? status(turns[turns.length - 1]!)
                : ''}
        </p>
        {h.enabled && h.error && (
          <div
            role="alert"
            className={cn(
              insetConversationColumn,
              'mt-3 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 type-body text-destructive [overflow-wrap:anywhere]',
            )}
          >
            <p className="flex min-w-0 items-start gap-2">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>
                {t('ai.assistant.historyUnsaved', {
                  error:
                    language === 'en'
                      ? t('ai.assistant.historyUnavailable')
                      : h.error,
                })}
              </span>
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void h.retry().catch(() => {})}
              >
                {t('ai.assistant.retryHistory')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={onRequestHistorySettings}
              >
                {t('ai.assistant.openHistorySettings')}
              </Button>
            </div>
          </div>
        )}
        <Dialog
          open={confirmation?.action === 'delete'}
          onOpenChange={(open) => {
            if (!open) returnFromConfirmation();
          }}
        >
          <DialogContent showCloseButton={false}>
            <DialogTitle>{t('ai.assistant.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('ai.assistant.deleteDescription', {
                title: sessionLabel(
                  h.data?.sessions.find((s) => s.id === confirmation?.id)
                    ?.title,
                ),
              })}
            </DialogDescription>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={returnFromConfirmation}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (confirmation)
                    historyAction('delete', confirmation.id, true);
                }}
              >
                {t('sites.confirmDelete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {confirmation && confirmation.action !== 'delete' && (
          <section
            aria-label={t('ai.assistant.confirm')}
            className={cn(
              insetConversationColumn,
              'settings-group my-4 space-y-3 p-4 type-body',
            )}
          >
            <p>
              {t(
                pending
                  ? 'ai.assistant.discardPlan'
                  : 'ai.assistant.discardDraft',
              )}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() =>
                  historyAction(confirmation.action, confirmation.id, true)
                }
              >
                {t('ai.assistant.confirm')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={returnFromConfirmation}
              >
                {t('ai.assistant.back')}
              </Button>
            </div>
          </section>
        )}
        <div
          ref={chatContentRef}
          className={cn(
            historyContent ? 'hidden' : 'flex min-h-0 flex-1 flex-col',
            !hasMessages && 'overflow-y-auto',
          )}
          inert={historyContent}
        >
          <div
            data-empty={!hasMessages || undefined}
            className={cn(
              'ai-messages relative flex flex-col',
              hasMessages ? 'min-h-0 flex-1' : 'mt-auto shrink-0',
            )}
          >
            <ScrollArea
              className={hasMessages ? 'min-h-0 flex-1' : 'shrink-0'}
              viewportProps={{
                ref: viewport,
                role: 'region',
                'aria-label': t('ai.assistant.conversation'),
                style: { overflowAnchor: 'none' },
                className:
                  (hasMessages
                    ? 'px-4 pt-5 pb-12 sm:px-6 '
                    : 'px-4 pt-4 pb-2 sm:px-6 ') +
                  '[&>div]:w-full [&>div]:table-fixed',
                onScroll: (event) => {
                  const node = event.currentTarget;
                  if (!active || !node.clientHeight) return;
                  scrollPosition.current = node.scrollTop;
                  if (!turnsRef.current.length && !pastEntries.length) return;
                  following.current =
                    node.scrollHeight - node.clientHeight - node.scrollTop <=
                    48;
                  setAway(!following.current);
                },
              }}
            >
              {!hasMessages && (
                <div
                  ref={emptyRef}
                  className={cn(
                    conversationColumn,
                    'ai-empty flex flex-col items-center gap-1.5 pt-2 pb-4 text-center',
                  )}
                >
                  <h2 className="type-display">
                    {t('ai.assistant.emptyTitle')}
                  </h2>
                  {configured && !aiShareCatalog && (
                    <p className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 type-meta text-muted-foreground">
                      <span>{t('ai.assistant.shareHint')}</span>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 type-meta"
                        onClick={onRequestSettings}
                      >
                        {t('ai.assistant.goSettings')}
                      </Button>
                    </p>
                  )}
                </div>
              )}
              <div
                ref={messageFlowRef}
                data-ai-message-flow=""
                className={conversationColumn}
              >
                {pastEntries.length > 0 && (
                  <div
                    role="region"
                    aria-label={t('ai.assistant.chatHistory')}
                    className="space-y-8"
                  >
                    {pastEntries.length > visibleCount && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          const n = viewport.current;
                          if (n)
                            historyAnchor.current = {
                              top: n.scrollTop,
                              height: n.scrollHeight,
                            };
                          setVisibleCount((n) => n + 20);
                        }}
                      >
                        {t('ai.assistant.loadEarlier')}
                      </Button>
                    )}
                    {pastEntries.slice(-visibleCount).map((entry) => {
                      const isPlainDiscussionHistory =
                        !entry.operation || entry.state === 'ready';
                      const entryBadge =
                        !isPlainDiscussionHistory && entry.operation
                          ? historyEntryBadge(entry.state, t)
                          : null;
                      const cleanedTitle = cleanAiDisplayText(
                        cleanHistoryTitle(entry.title),
                        language,
                      );
                      const historyTitle =
                        language === 'en'
                          ? formatCardTitle(cleanedTitle, true, language, t)
                          : cleanedTitle;
                      const cleanedLines = isPlainDiscussionHistory
                        ? filterPlainDiscussionLines(entry.lines)
                        : filterHistoryLines(entry.lines);
                      const isSettledHistory =
                        !isPlainDiscussionHistory &&
                        entry.operation &&
                        (entry.state === 'saved' ||
                          entry.state === 'cancelled' ||
                          entry.state === 'pending');
                      const historySteps = entry.steps?.length ? (
                        <ol
                          aria-label={t('ai.assistant.multiPlan')}
                          className="min-w-0 divide-y divide-border/50"
                        >
                          {entry.steps.map((step, index) => {
                            const state =
                              step.status === 'running'
                                ? 'unknown'
                                : step.status === 'waiting'
                                  ? 'not_run'
                                  : step.status;
                            const label =
                              state === 'completed'
                                ? t('ai.assistant.state.saved')
                                : state === 'failed'
                                  ? t('ai.assistant.state.failed')
                                  : state === 'unknown'
                                    ? t('ai.assistant.state.unconfirmed')
                                    : state === 'unsaved'
                                      ? t('ai.assistant.appliedUnsaved')
                                      : state
                                        ? t('ai.assistant.state.notRun')
                                        : '';
                            return (
                              <li
                                key={index}
                                data-step-state={state}
                                className="py-2.5"
                              >
                                <AiCompactStepRow
                                  index={index}
                                  step={step}
                                  badges={
                                    label && (
                                      <StatusBadge
                                        label={label}
                                        tone={stepTone(state ?? '')}
                                      />
                                    )
                                  }
                                />
                              </li>
                            );
                          })}
                        </ol>
                      ) : null;
                      const historyDetails = (
                        <>
                          {cleanedTitle && cleanedTitle !== '管理讨论' && (
                            <h3 className="type-label text-foreground">
                              {historyTitle}
                            </h3>
                          )}
                          {historySteps}
                          <AiMessageLines
                            lines={cleanedLines}
                            fields={entry.operation}
                          />
                          {entry.error && (
                            <p className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 type-body text-destructive">
                              <AlertCircle
                                aria-hidden="true"
                                className="mt-1 size-4 shrink-0"
                              />
                              <span>
                                {cleanAiDisplayText(
                                  historyExecutionMessage(
                                    entry.error,
                                    language,
                                  ),
                                  language,
                                )}
                              </span>
                            </p>
                          )}
                          {!isSettledHistory && entry.note && (
                            <p className="type-meta text-muted-foreground">
                              {cleanAiDisplayText(
                                historyExecutionMessage(entry.note, language),
                                language,
                              )}
                            </p>
                          )}
                          {entry.executionAt && (
                            <time className="block type-meta text-muted-foreground">
                              {t('ai.assistant.actionTime')}
                              {new Date(entry.executionAt).toLocaleString()}
                            </time>
                          )}
                        </>
                      );
                      return (
                        <section
                          key={entry.id}
                          aria-label={t('ai.assistant.historyMessages')}
                          className="space-y-3 [overflow-wrap:anywhere]"
                        >
                          <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted/65 px-4 py-2.5 type-reading dark:bg-muted/45">
                            {entry.hasImage && (
                              <span className="mb-1 flex items-center gap-1.5 type-meta text-muted-foreground">
                                <ImagePlus
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                {t('ai.image.attached')}
                              </span>
                            )}
                            {entry.text}
                          </div>
                          {entry.reasoning && (
                            <AiReasoning
                              text={entry.reasoning}
                              onExplore={exploreDetails}
                            />
                          )}
                          {!!entry.explorations?.length && (
                            <AiExplorations
                              items={entry.explorations}
                              onExplore={exploreDetails}
                            />
                          )}
                          {entry.message && (
                            <AiMessageContent message={entry.message} />
                          )}
                          {entry.overview && (
                            <AiOverviewCard overview={entry.overview} />
                          )}
                          <div
                            className={
                              !isPlainDiscussionHistory && entry.operation
                                ? isSettledHistory
                                  ? 'settings-group px-4 py-3 opacity-90'
                                  : 'settings-group opacity-90'
                                : 'space-y-2.5'
                            }
                          >
                            {isSettledHistory ? (
                              <AiSettledDisclosure
                                onExplore={exploreDetails}
                                summary={
                                  entry.state === 'saved' ? (
                                    <div className="flex items-center gap-2 type-body text-foreground">
                                      <CheckCircle2
                                        aria-hidden="true"
                                        className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                      />
                                      <span>
                                        {cleanAiDisplayText(
                                          summarizeHistoryEntry(
                                            entry,
                                            language,
                                          ),
                                          language,
                                        )}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="type-body text-muted-foreground">
                                      {t('ai.assistant.cancelledNoChange')}
                                    </div>
                                  )
                                }
                              >
                                {historyDetails}
                              </AiSettledDisclosure>
                            ) : !isPlainDiscussionHistory && entry.operation ? (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
                                  <div className="min-w-0 space-y-0.5">
                                    {cleanedTitle &&
                                      cleanedTitle !== '管理讨论' && (
                                        <h3 className="type-label text-foreground">
                                          {historyTitle}
                                        </h3>
                                      )}
                                    <p className="type-meta text-muted-foreground">
                                      {['running', 'loading'].includes(
                                        entry.state,
                                      )
                                        ? t('ai.assistant.resultUnconfirmed')
                                        : entry.state === 'unsaved'
                                          ? t('ai.assistant.appliedUnsaved')
                                          : entryBadge?.label}
                                    </p>
                                  </div>
                                  {entryBadge && (
                                    <StatusBadge
                                      label={entryBadge.label}
                                      tone={entryBadge.tone}
                                    />
                                  )}
                                </div>
                                <div className="space-y-2.5 px-4 py-3">
                                  {historyDetails}
                                </div>
                              </>
                            ) : (
                              <>
                                {cleanedTitle &&
                                  cleanedTitle !== '管理讨论' &&
                                  cleanedTitle !== '操作草案 · 只读' &&
                                  cleanedTitle !== '需要补充信息' &&
                                  !Object.values(draftLabels).includes(
                                    cleanedTitle,
                                  ) && (
                                    <h3 className="type-label">
                                      {historyTitle}
                                    </h3>
                                  )}
                                {['running', 'loading'].includes(
                                  entry.state,
                                ) && (
                                  <p className="text-muted-foreground">
                                    {t('ai.assistant.requestInterrupted')}
                                  </p>
                                )}
                                {historySteps}
                                <AiMessageLines lines={cleanedLines} />
                                {entry.error && (
                                  <p className="text-destructive">
                                    {historyExecutionMessage(
                                      entry.error,
                                      language,
                                    )}
                                  </p>
                                )}
                                {entry.note && (
                                  <p className="text-muted-foreground">
                                    {cleanAiDisplayText(
                                      historyExecutionMessage(
                                        entry.note,
                                        language,
                                      ),
                                      language,
                                    )}
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                          {entry === historyQuickReply &&
                            !!entry.options?.length && (
                              <AiOptionCards
                                options={entry.options}
                                disabled={!active || busy}
                                onSend={(prompt) => void ask(prompt)}
                              />
                            )}
                          {entry === historyQuickReply &&
                            !entry.options?.length &&
                            entry.suggestions && (
                              <AiSuggestionChips
                                suggestions={entry.suggestions}
                                disabled={!active || busy}
                                onSend={(prompt) => void ask(prompt)}
                              />
                            )}
                          <time className="block type-meta text-muted-foreground">
                            {new Date(entry.at).toLocaleString()}
                          </time>
                          {entry.metrics && (
                            <AiReplyUsage metrics={entry.metrics} />
                          )}
                        </section>
                      );
                    })}
                    {turns.length > 0 && (
                      <p className="pb-4 text-center type-meta text-muted-foreground">
                        {t('ai.assistant.historyFooter')}
                      </p>
                    )}
                  </div>
                )}
                {restriction && (
                  <div className="mb-4 flex items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 type-meta text-muted-foreground">
                    <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                    <span>{t('ai.assistant.planOnly')}</span>
                  </div>
                )}
                <ol
                  ref={content}
                  className="space-y-8"
                  aria-label={t('ai.assistant.currentSession')}
                >
                  {turns.map((item) => {
                    const hasSubstantiveAction = Boolean(
                      (item.draft?.steps.length ?? 0) > 0 ||
                      Boolean(item.multiCandidateSteps?.length) ||
                      Boolean(item.draft?.settings) ||
                      Boolean(item.result?.plan) ||
                      Boolean(item.result?.settingsPlan) ||
                      item.result?.kind === 'multi',
                    );
                    const isZeroOpDraft = Boolean(
                      item.draftVersion && !hasSubstantiveAction,
                    );
                    const isPlanCard = Boolean(
                      hasSubstantiveAction &&
                      (item.draftVersion ||
                        item.result?.kind === 'multi' ||
                        item.result?.plan ||
                        item.result?.settingsPlan),
                    );
                    const isDraftCurrent =
                      Boolean(item.draftVersion) &&
                      item.draftVersion === planning.current.version &&
                      planning.current.draft === item.draft;
                    const isStaleMulti =
                      item.result?.kind === 'multi' &&
                      item.state === 'pending' &&
                      (staleMultiBookmarks.has(item.id) ||
                        (Boolean(item.draftVersion) &&
                          navigation &&
                          (item.multiPlan?.baseline ??
                            item.multiBaseNavigation) !==
                            multiNavigationVersion(navigation)) ||
                        (Boolean(item.result.settingsPlan) &&
                          staleSettings(item.result.settingsPlan!)));
                    const isStaleSingle =
                      item.result?.kind === 'plan' &&
                      Boolean(item.result.plan || item.result.settingsPlan) &&
                      item.state === 'pending' &&
                      ((Boolean(item.result.plan) &&
                        stale(item.result.plan!)) ||
                        (Boolean(item.result.settingsPlan) &&
                          staleSettings(item.result.settingsPlan!)));
                    const isStale = isStaleMulti || isStaleSingle;
                    const canConfirmMulti =
                      item.result?.kind === 'multi' &&
                      item.state === 'pending' &&
                      (!item.draftVersion || currentDraft(item));
                    const canConfirmSingle =
                      item.result?.kind === 'plan' &&
                      Boolean(item.result.plan || item.result.settingsPlan) &&
                      item.state === 'pending' &&
                      (!item.draftVersion || currentDraft(item));
                    const canConfirmEmptyMulti = Boolean(
                      item.state === 'pending' &&
                      item.multiCandidateSteps?.length &&
                      !(item.multiSelectedKeys?.length ?? 0) &&
                      !item.result?.settingsPlan &&
                      (!item.draftVersion || currentDraft(item)),
                    );
                    const activePlans = item.multiPlan
                      ? item.multiPlan.steps
                      : item.result?.plan
                        ? [item.result.plan]
                        : [];
                    const deleteSitesCount = activePlans.filter(
                      (p) => p.intent.action === 'delete_site',
                    ).length;
                    const deleteCategoriesCount = activePlans.filter(
                      (p) => p.intent.action === 'delete_category',
                    ).length;
                    const deleteBookmarksCount = activePlans.filter(
                      (p) => p.intent.action === 'delete_bookmark',
                    ).length;
                    const deleteBookmarkFoldersCount = activePlans.filter(
                      (p) => p.intent.action === 'delete_bookmark_folder',
                    ).length;
                    const hasBookmarkDelete =
                      deleteBookmarksCount > 0 ||
                      deleteBookmarkFoldersCount > 0;
                    const hasDestructiveDelete =
                      deleteSitesCount > 0 ||
                      deleteCategoriesCount > 0 ||
                      hasBookmarkDelete;
                    const deleteSummaryParts = [
                      deleteSitesCount > 0
                        ? t('ai.preview.deleteSites', {
                            count: deleteSitesCount,
                          })
                        : '',
                      deleteCategoriesCount > 0
                        ? t('ai.preview.deleteCategories', {
                            count: deleteCategoriesCount,
                          })
                        : '',
                      deleteBookmarksCount > 0
                        ? t('ai.preview.deleteBookmarks', {
                            count: deleteBookmarksCount,
                          })
                        : '',
                      deleteBookmarkFoldersCount > 0
                        ? t('ai.preview.deleteBookmarkFolders', {
                            count: deleteBookmarkFoldersCount,
                          })
                        : '',
                    ].filter(Boolean);
                    const deleteWarningText = hasDestructiveDelete
                      ? t('ai.preview.deleteWarning', {
                          summary: deleteSummaryParts.join(
                            language === 'en' ? ', ' : '、',
                          ),
                        })
                      : '';
                    const cardBadge: { label: string; tone: BadgeTone } | null =
                      isPlanCard
                        ? item.state === 'pending'
                          ? isStale
                            ? {
                                label: t('ai.assistant.expired'),
                                tone: 'failed',
                              }
                            : {
                                label: t('ai.assistant.pending'),
                                tone: 'pending',
                              }
                          : item.state === 'running'
                            ? {
                                label: t('ai.assistant.runningStatus'),
                                tone: 'running',
                              }
                            : item.state === 'saved'
                              ? {
                                  label: t('ai.assistant.savedStatus'),
                                  tone: 'saved',
                                }
                              : item.state === 'unsaved'
                                ? {
                                    label: t('ai.assistant.unsavedStatus'),
                                    tone: 'failed',
                                  }
                                : item.state === 'failed'
                                  ? {
                                      label: t('ai.assistant.state.failed'),
                                      tone: 'failed',
                                    }
                                  : item.state === 'cancelled'
                                    ? {
                                        label: t(
                                          'ai.assistant.state.cancelled',
                                        ),
                                        tone: 'muted',
                                      }
                                    : item.draftVersion && !isDraftCurrent
                                      ? {
                                          label: t(
                                            'ai.assistant.invalidStatus',
                                          ),
                                          tone: 'muted',
                                        }
                                      : {
                                          label: t('ai.assistant.draftStatus'),
                                          tone: 'muted',
                                        }
                        : null;
                    const cardBorderTone = isPlanCard
                      ? item.state === 'pending' && !isStale
                        ? 'border-foreground/20 dark:border-foreground/25'
                        : item.state === 'failed' ||
                            item.state === 'unsaved' ||
                            isStale
                          ? 'border-destructive/35'
                          : item.state === 'cancelled' ||
                              (item.draftVersion && !isDraftCurrent)
                            ? 'opacity-85'
                            : undefined
                      : undefined;
                    const isSupersededDraft = Boolean(
                      !isZeroOpDraft &&
                      item.draftVersion &&
                      planning.current.draft !== item.draft &&
                      item.state === 'ready',
                    );
                    const isSettledCompact = Boolean(
                      isPlanCard &&
                      (item.state === 'saved' || item.state === 'cancelled'),
                    );
                    const reasoningText =
                      item.state === 'loading' && progress?.id === item.id
                        ? progress.reasoning
                        : item.reasoning;
                    const replyLines =
                      item.result?.lines.filter(
                        (line) => line !== item.message,
                      ) ?? [];
                    const bodyNodes = (
                      <>
                        {item.result &&
                          item.result.title !== '管理讨论' &&
                          !isZeroOpDraft &&
                          !isSettledCompact && (
                            <div
                              className={cn(
                                'flex flex-wrap items-center justify-between gap-2',
                                isPlanCard &&
                                  'border-b border-border/50 pb-2.5',
                              )}
                              {...(item.draftVersion
                                ? { 'data-draft-version': item.draftVersion }
                                : {})}
                            >
                              <h2 className="type-label text-foreground">
                                {formatCardTitle(
                                  item.result.title,
                                  [
                                    'saved',
                                    'unsaved',
                                    'failed',
                                    'cancelled',
                                  ].includes(item.state),
                                  language,
                                  t,
                                )}
                              </h2>
                              {cardBadge && (
                                <StatusBadge
                                  label={cardBadge.label}
                                  tone={cardBadge.tone}
                                />
                              )}
                            </div>
                          )}
                        {(hasSubstantiveAction ||
                          !['ready'].includes(item.state)) &&
                          !isSettledCompact &&
                          (!(item.state === 'pending' && !isStale) ||
                            Boolean(item.result?.plan?.bookmark)) && (
                            <p
                              className={cn(
                                'type-body',
                                item.state === 'loading'
                                  ? 'flex items-center gap-2 text-muted-foreground'
                                  : isStale
                                    ? 'text-destructive'
                                    : 'text-muted-foreground',
                              )}
                            >
                              {item.state === 'loading' && (
                                <Loader2
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                                />
                              )}
                              <span>{status(item)}</span>
                            </p>
                          )}
                        {item.draftVersion &&
                          restriction &&
                          planning.current.draft === item.draft &&
                          item.state === 'ready' && (
                            <div>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || Boolean(h.error)}
                                onClick={() => {
                                  if (
                                    job.current ||
                                    planning.current.draft !== item.draft ||
                                    !item.draft
                                  )
                                    return;
                                  planning.current.allowConfirmation();
                                  setRestriction(false);
                                  const prepared = prepareDraft(
                                    item.draft,
                                    item.draftVersion!,
                                    item.result!,
                                  );
                                  if ('note' in prepared && prepared.note)
                                    planning.current.settle(
                                      item.draftVersion!,
                                      prepared.note,
                                    );
                                  updateTurns((items) =>
                                    items.map((t) =>
                                      t.id === item.id
                                        ? { ...t, ...prepared }
                                        : t,
                                    ),
                                  );
                                }}
                              >
                                {t('ai.assistant.removePlanOnly')}
                              </Button>
                            </div>
                          )}
                        {(canConfirmMulti || canConfirmSingle) &&
                          deleteWarningText && (
                            <div
                              role="alert"
                              data-testid="ai-delete-warning"
                              className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 type-body text-destructive"
                            >
                              <AlertCircle
                                aria-hidden="true"
                                className="mt-1 size-4 shrink-0"
                              />
                              <div className="space-y-1">
                                <p>{deleteWarningText}</p>
                                {hasBookmarkDelete && (
                                  <p className="type-meta text-destructive/90">
                                    {t('ai.assistant.bookmarksSyncNote')}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        {(item.result?.kind === 'multi' ||
                          (item.state === 'pending' &&
                            Boolean(item.multiCandidateSteps?.length))) &&
                          item.result?.settingsPlan && (
                            <AiSettingsPreviewCard
                              settingsPlan={item.result.settingsPlan}
                              allItems={item.settingsCandidates}
                              editable={
                                (canConfirmMulti || canConfirmSingle) &&
                                !isStale
                              }
                              hasNavOperations={Boolean(
                                item.multiSelectedKeys?.length ??
                                item.result.steps?.length,
                              )}
                              onToggleKey={(key, checked) =>
                                toggleSettingItem(item.id, key, checked)
                              }
                            />
                          )}
                        {item.result &&
                        (item.result.kind === 'multi' ||
                          (item.state === 'pending' &&
                            Boolean(item.multiCandidateSteps?.length)) ||
                          (item.draftVersion &&
                            Boolean(item.result.steps?.length)))
                          ? (() => {
                              const displayedSteps =
                                item.state === 'pending' &&
                                item.multiCandidateSteps?.length
                                  ? item.multiCandidateSteps
                                  : (item.result.steps ?? []);
                              const stepNumbers = new Map(
                                displayedSteps.map(({ key }, index) => [
                                  key,
                                  index + 1,
                                ]),
                              );
                              const showStepCheckboxes = Boolean(
                                item.state === 'pending' &&
                                item.multiCandidateSteps?.length &&
                                item.multiBaseSteps?.length &&
                                (!item.draftVersion || currentDraft(item)) &&
                                !isStale &&
                                !busy,
                              );
                              const selectedStepSet = new Set(
                                item.multiSelectedKeys ??
                                  item.multiBaseSteps?.map((s) => s.key) ??
                                  [],
                              );
                              const stepList = (
                                <ol
                                  aria-label={t('ai.assistant.multiPlan')}
                                  className={cn(
                                    'min-w-0 divide-y divide-border/50',
                                    displayedSteps.length <= 5 && '-mx-4',
                                    !isSettledCompact &&
                                      'border-t border-border/50',
                                  )}
                                >
                                  {displayedSteps.map((step, index) => {
                                    const state =
                                      item.multiOutcomes?.[index]?.state ??
                                      (item.state === 'pending'
                                        ? 'waiting'
                                        : 'not_run');
                                    const outcomeMessage =
                                      item.multiOutcomes?.[index]?.message;
                                    const outcomeAt =
                                      item.multiOutcomes?.[index]?.at;
                                    const stepChecked = showStepCheckboxes
                                      ? selectedStepSet.has(step.key)
                                      : true;
                                    const unmetDeps = showStepCheckboxes
                                      ? step.dependsOn.filter(
                                          (dep) => !selectedStepSet.has(dep),
                                        )
                                      : [];
                                    const depDisabled = unmetDeps.length > 0;
                                    const checkboxNode = showStepCheckboxes ? (
                                      <input
                                        type="checkbox"
                                        aria-label={t('ai.preview.enableStep', {
                                          step: index + 1,
                                          label: aiActionLabel(
                                            step.action,
                                            t,
                                            cleanAiDisplayText(
                                              step.title,
                                              language,
                                            ),
                                          ),
                                        })}
                                        checked={stepChecked}
                                        disabled={depDisabled}
                                        onChange={(event) =>
                                          toggleMultiStepItem(
                                            item.id,
                                            step.key,
                                            event.target.checked,
                                          )
                                        }
                                        className="size-4 shrink-0 rounded border-border accent-foreground disabled:opacity-45"
                                      />
                                    ) : null;
                                    const depBadge =
                                      step.dependsOn.length > 0 ? (
                                        <span className="rounded-md border border-border/80 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
                                          {t('ai.assistant.dependency')}
                                          {step.dependsOn
                                            .map((key) =>
                                              t('ai.preview.stepNumber', {
                                                step:
                                                  stepNumbers.get(key) ??
                                                  key.slice(1),
                                              }),
                                            )
                                            .join('、')}
                                        </span>
                                      ) : null;
                                    const stepBadge =
                                      item.result?.kind === 'multi' &&
                                      item.state !== 'pending' ? (
                                        <StatusBadge
                                          label={
                                            state === 'completed' &&
                                            item.state === 'saved'
                                              ? t('ai.assistant.savedStatus')
                                              : multiStepLabel(state, language)
                                          }
                                          tone={stepTone(state)}
                                        />
                                      ) : null;
                                    const stepBadges =
                                      depBadge || stepBadge ? (
                                        <>
                                          {depBadge}
                                          {stepBadge}
                                        </>
                                      ) : null;
                                    const categoryLine = step.lines.find(
                                      (line) =>
                                        /^(?:所属分类|目标分类)：/u.test(line),
                                    );
                                    const categoryName = categoryLine
                                      ? categoryLine.replace(
                                          /^(?:所属分类|目标分类)：/u,
                                          '',
                                        )
                                      : undefined;
                                    return (
                                      <li
                                        key={step.key}
                                        data-step-state={state}
                                        className="space-y-1 px-4 py-2.5"
                                      >
                                        {step.sitePreview ? (
                                          <AiCompactSiteRow
                                            sitePreview={step.sitePreview}
                                            categoryName={
                                              categoryName &&
                                              cleanAiDisplayText(
                                                categoryName,
                                                language,
                                              )
                                            }
                                            actionLabel={aiActionLabel(
                                              step.action,
                                              t,
                                              cleanAiDisplayText(
                                                step.title,
                                                language,
                                              ),
                                            )}
                                            hideSuggestedBadge={
                                              item.state === 'saved'
                                            }
                                            badges={stepBadges}
                                            leading={checkboxNode}
                                            dimmed={
                                              showStepCheckboxes && !stepChecked
                                            }
                                          />
                                        ) : (
                                          <AiCompactStepRow
                                            index={index}
                                            {...describeAiStep(step, language)}
                                            order={step.orderPreview}
                                            badges={stepBadges}
                                            leading={checkboxNode}
                                            dimmed={
                                              showStepCheckboxes && !stepChecked
                                            }
                                          />
                                        )}
                                        {depDisabled && (
                                          <p className="pl-6 type-meta text-muted-foreground">
                                            {t('ai.preview.depCancelled', {
                                              deps: unmetDeps
                                                .map((key) =>
                                                  t('ai.preview.stepNumber', {
                                                    step:
                                                      stepNumbers.get(key) ??
                                                      key.slice(1),
                                                  }),
                                                )
                                                .join('、'),
                                            })}
                                          </p>
                                        )}
                                        {outcomeMessage &&
                                          state !== 'completed' && (
                                            <p className="type-meta text-muted-foreground">
                                              {outcomeMessage}
                                            </p>
                                          )}
                                        {outcomeAt && state !== 'completed' && (
                                          <time className="block type-meta text-muted-foreground">
                                            {new Date(
                                              outcomeAt,
                                            ).toLocaleString()}
                                          </time>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ol>
                              );
                              return (
                                <div className="space-y-3">
                                  {item.result.kind !== 'multi' &&
                                    !(
                                      item.state === 'pending' &&
                                      item.multiCandidateSteps?.length
                                    ) && (
                                      <AiMessageLines
                                        lines={filterHistoryLines(
                                          replyLines,
                                        ).filter(
                                          (line) =>
                                            !item.result?.steps?.some(
                                              (step, index) =>
                                                line ===
                                                [
                                                  `步骤 ${index + 1}：${step.title}`,
                                                  ...step.lines,
                                                ].join('\n'),
                                            ) &&
                                            !Object.values(draftLabels).some(
                                              (label) => label === line,
                                            ),
                                        )}
                                      />
                                    )}
                                  {displayedSteps.length > 5 ? (
                                    <ScrollArea
                                      className="-mx-4 max-h-72"
                                      viewportProps={{
                                        className:
                                          'max-h-72 w-full pr-2 [&>div]:!block [&>div]:w-full [&>div]:min-w-0',
                                      }}
                                    >
                                      {stepList}
                                    </ScrollArea>
                                  ) : (
                                    stepList
                                  )}
                                  {canConfirmEmptyMulti && (
                                    <p className="type-meta text-muted-foreground">
                                      {t('ai.preview.pickOneStep')}
                                    </p>
                                  )}
                                </div>
                              );
                            })()
                          : item.result &&
                            (item.result.settingsPlan ||
                            item.result.orderPreview ||
                            item.result.iconMatchPreview ||
                            (item.result.sitePreview &&
                              item.result.plan?.intent.action ===
                                'create_site') ? (
                              <div className="space-y-2.5">
                                {item.result.settingsPlan && (
                                  <AiSettingsPreviewCard
                                    settingsPlan={item.result.settingsPlan}
                                    allItems={item.settingsCandidates}
                                    editable={canConfirmSingle && !isStale}
                                    hasNavOperations={Boolean(item.result.plan)}
                                    onToggleKey={(key, checked) =>
                                      toggleSettingItem(item.id, key, checked)
                                    }
                                  />
                                )}
                                {item.result.orderPreview && (
                                  <AiOrderList
                                    order={item.result.orderPreview}
                                    showContainer
                                  />
                                )}
                                {item.result.iconMatchPreview && (
                                  <AiIconMatchPreviewCard
                                    matchPlan={item.result.iconMatchPreview}
                                    selectedIds={
                                      new Set(
                                        item.result.plan?.iconMatches?.map(
                                          (m) => m.siteId,
                                        ) ??
                                          item.result.iconMatchPreview.matches.map(
                                            (m) => m.siteId,
                                          ),
                                      )
                                    }
                                    editable={canConfirmSingle && !isStale}
                                    onToggle={(siteId, checked) =>
                                      toggleIconMatchItem(
                                        item.id,
                                        siteId,
                                        checked,
                                      )
                                    }
                                  />
                                )}
                                {item.result.sitePreview &&
                                item.result.plan?.intent.action ===
                                  'create_site' ? (
                                  <AiSitePreviewCard
                                    sitePreview={item.result.sitePreview}
                                    categoryName={
                                      item.result.plan.intent.category ||
                                      siteCategories?.find(
                                        (c) =>
                                          c.id ===
                                          item.result?.plan?.categoryId,
                                      )?.name ||
                                      ''
                                    }
                                    categories={siteCategories ?? []}
                                    canEditCategory={
                                      canConfirmSingle && !isStale
                                    }
                                    canEditIcon={canConfirmSingle && !isStale}
                                    hideSuggestedBadge={item.state === 'saved'}
                                    onChangeCategory={(categoryName) =>
                                      changeSiteCategory(item.id, categoryName)
                                    }
                                    onChangeIcon={(logo) =>
                                      changeSiteIcon(item.id, logo)
                                    }
                                  />
                                ) : item.result.plan &&
                                  !item.result.iconMatchPreview &&
                                  !item.result.orderPreview ? (
                                  <AiMessageLines
                                    lines={replyLines}
                                    fields
                                    sitePreview={item.result.sitePreview}
                                    hideSuggestedBadge={item.state === 'saved'}
                                  />
                                ) : null}
                              </div>
                            ) : (
                              <AiMessageLines
                                lines={
                                  item.draftVersion && item.state === 'ready'
                                    ? filterPlainDiscussionLines(replyLines)
                                    : replyLines
                                }
                                fields={Boolean(item.result.plan)}
                                sitePreview={item.result.sitePreview}
                                hideSuggestedBadge={item.state === 'saved'}
                              />
                            ))}
                        {item.note &&
                          item.state !== 'saved' &&
                          item.result?.kind !== 'multi' && (
                            <p className="type-meta text-muted-foreground">
                              {item.note}
                            </p>
                          )}
                        {item.error && (
                          <p
                            role="alert"
                            className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 type-body text-destructive"
                          >
                            <AlertCircle
                              aria-hidden="true"
                              className="mt-1 size-4 shrink-0"
                            />
                            <span>{item.error}</span>
                          </p>
                        )}
                        {(canConfirmMulti ||
                          canConfirmSingle ||
                          canConfirmEmptyMulti) && (
                          <div
                            className={cn(
                              'flex flex-wrap items-center gap-3 border-t border-border/50 pt-3',
                              isStale ? 'justify-between' : 'justify-end',
                            )}
                          >
                            {isStale && (
                              <p className="type-meta text-destructive">
                                {t('ai.assistant.dataChanged')}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                  cancelPlan(item.id);
                                  composer.current?.focus({
                                    preventScroll: true,
                                  });
                                }}
                              >
                                {t('common.cancel')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  hasDestructiveDelete
                                    ? 'destructive'
                                    : 'default'
                                }
                                disabled={
                                  busy ||
                                  !configured ||
                                  Boolean(h.error) ||
                                  isStale ||
                                  canConfirmEmptyMulti ||
                                  (item.result?.plan?.intent.action ===
                                    'match_site_icons' &&
                                    !item.result.plan.iconMatches?.length)
                                }
                                onClick={(event) => {
                                  const origin = event.currentTarget;
                                  composer.current?.focus({
                                    preventScroll: true,
                                  });
                                  if (canConfirmMulti)
                                    void confirmMulti(item.id, origin);
                                  else void confirmPlan(item.id, origin);
                                }}
                              >
                                {item.draftVersion
                                  ? t('ai.assistant.confirmExecute')
                                  : t('ai.assistant.execute')}
                              </Button>
                            </div>
                          </div>
                        )}
                        {item.result?.kind === 'multi' &&
                          item.state === 'failed' &&
                          saveStatus.state !== 'saved' && (
                            <div className="space-y-2 border-t border-border/75 pt-3">
                              <p className="type-body text-muted-foreground">
                                {t('ai.assistant.retryNote')}
                              </p>
                              <PreferenceSaveNotice />
                            </div>
                          )}
                        {item.suggestCatalogShare && !aiShareCatalog && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/35 px-3 py-2 type-meta text-muted-foreground">
                            <span>{t('ai.assistant.noCatalog')}</span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={onRequestSettings}
                            >
                              {t('ai.assistant.goSettings')}
                            </Button>
                          </div>
                        )}
                        {item.suggestBookmarksShare && !aiShareBookmarks && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/75 bg-muted/35 px-3 py-2 type-meta text-muted-foreground">
                            <span>{t('ai.assistant.noBookmarksShare')}</span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={onRequestSettings}
                            >
                              {t('ai.assistant.goSettings')}
                            </Button>
                          </div>
                        )}
                        {item.state === 'unsaved' && <PreferenceSaveNotice />}
                        {item.result && item.result.total > 100 && (
                          <p className="type-meta text-muted-foreground">
                            {t('ai.assistant.truncated', {
                              count: item.result.total,
                            })}
                          </p>
                        )}
                      </>
                    );
                    return (
                      <li
                        key={item.id}
                        data-ai-turn={item.id}
                        className={cn(
                          'min-w-0 space-y-3 [overflow-wrap:anywhere]',
                          turns.length === 1 &&
                            !pastEntries.length &&
                            'ai-first-message-enter',
                        )}
                      >
                        <div
                          aria-label={t('ai.assistant.userMessage')}
                          className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted/65 px-4 py-2.5 type-reading dark:bg-muted/45"
                        >
                          <span className="sr-only">
                            {t('ai.assistant.you')}
                          </span>
                          {item.image && (
                            <img
                              src={item.image.dataUrl}
                              width={item.image.width}
                              height={item.image.height}
                              alt={t('ai.image.attached')}
                              className="mb-2 block h-auto max-h-24 w-auto max-w-full rounded-lg object-contain"
                            />
                          )}
                          {item.text}
                        </div>
                        <section
                          aria-label={t('ai.assistant.result')}
                          data-ai-state={item.state}
                          className="space-y-2.5"
                        >
                          <span className="sr-only">Pel：</span>
                          {reasoningText && (
                            <AiReasoning
                              streaming={item.state === 'loading'}
                              text={reasoningText}
                              onExplore={exploreDetails}
                            />
                          )}
                          {!!item.explorations?.length && (
                            <AiExplorations
                              items={item.explorations}
                              onExplore={exploreDetails}
                            />
                          )}
                          {item.message && (
                            <AiMessageContent message={item.message} />
                          )}
                          {item.overview && (
                            <AiOverviewCard overview={item.overview} />
                          )}
                          {!!item.options?.length && (
                            <AiOptionCards
                              options={item.options}
                              disabled={
                                !active || busy || item.id !== turns.at(-1)?.id
                              }
                              onSend={(prompt) => void ask(prompt)}
                            />
                          )}
                          <div
                            className={
                              isPlanCard
                                ? cn(
                                    'settings-group',
                                    isSettledCompact ? 'px-4 py-3' : 'p-4',
                                    cardBorderTone,
                                  )
                                : 'space-y-2.5'
                            }
                          >
                            {isSettledCompact ? (
                              <AiSettledDisclosure
                                onExplore={exploreDetails}
                                summary={
                                  item.state === 'saved' ? (
                                    <div
                                      className="flex items-center gap-2 type-body text-foreground"
                                      {...(item.draftVersion
                                        ? {
                                            'data-draft-version':
                                              item.draftVersion,
                                          }
                                        : {})}
                                    >
                                      <CheckCircle2
                                        aria-hidden="true"
                                        className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                      />
                                      <span className="sr-only">
                                        {t('ai.assistant.savedSuccess')}
                                      </span>
                                      <span>
                                        {summarizeSavedTurn(item, language)}
                                      </span>
                                    </div>
                                  ) : (
                                    <div
                                      className="type-body text-muted-foreground"
                                      {...(item.draftVersion
                                        ? {
                                            'data-draft-version':
                                              item.draftVersion,
                                          }
                                        : {})}
                                    >
                                      {t('ai.assistant.cancelledNoChange')}
                                    </div>
                                  )
                                }
                              >
                                {bodyNodes}
                              </AiSettledDisclosure>
                            ) : (
                              <AiPlanDisclosure
                                onExplore={exploreDetails}
                                collapsed={isSupersededDraft}
                                summary={
                                  isSupersededDraft ? (
                                    <span
                                      className="flex w-full items-center justify-between gap-2 type-meta text-muted-foreground"
                                      data-draft-version={item.draftVersion}
                                    >
                                      <span>
                                        {t('ai.assistant.historyPlanUpdated')}
                                      </span>
                                      {cardBadge && (
                                        <StatusBadge
                                          label={cardBadge.label}
                                          tone={cardBadge.tone}
                                        />
                                      )}
                                    </span>
                                  ) : null
                                }
                              >
                                {bodyNodes}
                              </AiPlanDisclosure>
                            )}
                          </div>
                          {!item.options?.length &&
                            item.suggestions &&
                            item.id === turns.at(-1)?.id && (
                              <AiSuggestionChips
                                suggestions={item.suggestions}
                                disabled={!active || busy}
                                onSend={(prompt) => void ask(prompt)}
                              />
                            )}
                          {item.learnedHabit && (
                            <div className="flex flex-wrap items-baseline gap-x-2 type-meta text-muted-foreground">
                              <span>
                                {t('ai.habits.learned', {
                                  habit: item.learnedHabit,
                                })}
                              </span>
                              <Button
                                type="button"
                                variant="link"
                                size="sm"
                                className="h-auto p-0 type-meta text-muted-foreground underline"
                                onClick={onRequestHabits}
                              >
                                {t('ai.habits.manage')}
                              </Button>
                            </div>
                          )}
                          {item.metrics && (
                            <AiReplyUsage metrics={item.metrics} />
                          )}
                        </section>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </ScrollArea>
            {hasMessages && away && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    className="ai-latest absolute bottom-3 left-1/2 size-8 -translate-x-1/2 rounded-full shadow-sm"
                    aria-label={t('ai.assistant.viewLatest')}
                    onClick={showLatest}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('ai.assistant.viewLatest')}</TooltipContent>
              </Tooltip>
            )}
          </div>
          <form
            ref={composerBoxRef}
            className={cn(
              insetConversationColumn,
              'ai-composer shrink-0 space-y-2 pt-2',
              hasMessages ? 'pb-3.5' : service ? 'mb-auto pb-6' : 'pb-1.5',
            )}
            onSubmit={(event) => {
              event.preventDefault();
              if (!composing.current) void ask();
            }}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files'))
                event.preventDefault();
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file && configured && !job.current) void attachImage(file);
            }}
          >
            <Label htmlFor="ai-request" className="sr-only">
              {t('ai.assistant.manageRequest')}
            </Label>
            <input
              ref={imagePicker}
              type="file"
              hidden
              accept={AI_IMAGE_TYPES.join(',')}
              aria-label={t('ai.image.select')}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file && configured && !job.current) void attachImage(file);
              }}
            />
            {image && (
              <div
                data-ai-image-preview=""
                className="flex w-fit max-w-full items-center gap-2 rounded-lg bg-muted/65 p-1.5"
              >
                <img
                  src={image.dataUrl}
                  width={image.width}
                  height={image.height}
                  alt={t('ai.image.attached')}
                  className="size-11 shrink-0 rounded-md object-contain"
                />
                <span className="min-w-0 truncate type-meta">
                  {image.name || t('ai.image.attached')}
                </span>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('ai.image.remove')}
                  onClick={() => {
                    clearImage();
                    composer.current?.focus({ preventScroll: true });
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
            {imagePreparing && (
              <p role="status" className="px-1 type-meta text-muted-foreground">
                {t('ai.image.preparing')}
              </p>
            )}
            {imageError && (
              <p role="alert" className="px-1 type-meta text-destructive">
                {imageError}
              </p>
            )}
            <div ref={composerSurfaceRef} className="relative">
              {slashOpen && (
                <AiSlashCommands
                  anchorRef={composerSurfaceRef}
                  boundsRef={chatContentRef}
                  commands={slashCommands}
                  activeIndex={safeSlashIndex}
                  revealRevision={slashRevealRevision}
                  onActiveIndexChange={setSlashIndex}
                  onSelect={selectSlashCommand}
                  label={t('ai.slash.aria')}
                />
              )}
              <InputGroup className="ai-composer-surface overflow-hidden rounded-2xl has-[[data-slot=input-group-control]:focus-visible]:ring-0">
                <div className="flex w-full items-start gap-2 px-4 pt-2.5 pb-1">
                  {slashCommand && (
                    <span
                      data-testid="ai-slash-chip"
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 type-meta font-medium text-primary"
                    >
                      <span>{slashCommand.command}</span>
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={t('ai.assistant.removeSlash', {
                          command: slashCommand.command,
                        })}
                        className="inline-flex size-4 items-center justify-center rounded-sm text-primary/75 outline-none hover:bg-primary/15 hover:text-primary"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setSlashCommand(null);
                          composer.current?.focus({ preventScroll: true });
                        }}
                      >
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    </span>
                  )}
                  <InputGroupTextarea
                    ref={composer}
                    id="ai-request"
                    value={text}
                    maxLength={AI_PROMPT_MAX_LENGTH}
                    disabled={!service}
                    aria-expanded={slashOpen || undefined}
                    aria-activedescendant={
                      slashOpen
                        ? `ai-slash-option-${safeSlashIndex}`
                        : undefined
                    }
                    aria-describedby={`${hintId}${showInputLimit ? ` ${limitId}` : ''}`}
                    rows={1}
                    className="block min-w-0 flex-1 overflow-y-auto min-h-[min(2.5rem,16dvh)] max-h-[min(6.5rem,20dvh)] p-0 [field-sizing:fixed]"
                    placeholder={
                      slashCommand
                        ? slashCommand.requiresInput === false
                          ? t('ai.assistant.continueDetails')
                          : t('ai.assistant.continueParams')
                        : turns.some(
                              (turn) =>
                                Boolean(turn.draft) &&
                                (turn.state === 'pending' ||
                                  turn.state === 'ready'),
                            )
                          ? t('ai.assistant.continueDetails')
                          : t('ai.assistant.inputRequest')
                    }
                    onPaste={(event) => {
                      const file = Array.from(event.clipboardData.files).find(
                        (item) => item.type.startsWith('image/'),
                      );
                      if (file && configured && !job.current) {
                        event.preventDefault();
                        void attachImage(file);
                        return;
                      }
                      const field = event.currentTarget;
                      const remaining =
                        AI_PROMPT_MAX_LENGTH -
                        (text.length -
                          (field.selectionEnd - field.selectionStart));
                      if (
                        event.clipboardData.getData('text/plain').length >
                        remaining
                      ) {
                        event.preventDefault();
                        setInputNotice(
                          t('ai.assistant.pasteTooLong', {
                            max: AI_PROMPT_MAX_LENGTH,
                          }),
                        );
                      }
                    }}
                    onChange={(event) => {
                      setText(event.target.value);
                      setSlashDismissed(false);
                      setSlashIndex(0);
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.nativeEvent.isComposing ||
                        composing.current ||
                        event.nativeEvent.keyCode === 229
                      )
                        return;
                      if (
                        event.key === 'Backspace' &&
                        slashCommand &&
                        text === ''
                      ) {
                        event.preventDefault();
                        setSlashCommand(null);
                        return;
                      }
                      if (slashOpen) {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          setSlashIndex(
                            (currentIndex) =>
                              (currentIndex + 1) % slashCommands.length,
                          );
                          setSlashRevealRevision((current) => current + 1);
                          return;
                        }
                        if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          setSlashIndex(
                            (currentIndex) =>
                              (currentIndex - 1 + slashCommands.length) %
                              slashCommands.length,
                          );
                          setSlashRevealRevision((current) => current + 1);
                          return;
                        }
                        if (
                          (event.key === 'Enter' || event.key === 'Tab') &&
                          !event.shiftKey &&
                          !event.ctrlKey &&
                          !event.metaKey &&
                          !event.altKey
                        ) {
                          event.preventDefault();
                          const selectedCommand = slashCommands[safeSlashIndex];
                          if (selectedCommand)
                            selectSlashCommand(selectedCommand);
                          return;
                        }
                        if (
                          event.key === 'Escape' &&
                          !event.shiftKey &&
                          !event.ctrlKey &&
                          !event.metaKey &&
                          !event.altKey
                        ) {
                          event.preventDefault();
                          setSlashDismissed(true);
                          return;
                        }
                      }
                      if (
                        event.key !== 'Enter' ||
                        event.shiftKey ||
                        event.ctrlKey ||
                        event.metaKey ||
                        event.altKey ||
                        event.defaultPrevented
                      )
                        return;
                      event.preventDefault();
                      if (!event.repeat) void ask();
                    }}
                  />
                </div>
                <InputGroupAddon
                  align="block-end"
                  className="justify-between gap-2 px-3 pt-1 pb-2"
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('button')) return;
                    composer.current?.focus({ preventScroll: true });
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {configured && (
                      <InputGroupButton
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t('ai.assistant.quickCommands')}
                        title={t('ai.assistant.quickCommands')}
                        disabled={!service || busy}
                        className="h-6 min-w-6 rounded-md border border-border/70 bg-muted/45 px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={() => {
                          setSlashCommand(null);
                          setText('/');
                          setSlashDismissed(false);
                          setSlashIndex(0);
                          requestAnimationFrame(() => {
                            const field = composer.current;
                            if (!field) return;
                            field.focus({ preventScroll: true });
                            field.setSelectionRange(1, 1);
                          });
                        }}
                      >
                        /
                      </InputGroupButton>
                    )}
                    {restriction && (
                      <span className="rounded-full bg-muted/70 px-2 py-0.5 type-meta text-muted-foreground">
                        {t('ai.assistant.planOnlyToggle')}
                      </span>
                    )}
                    {configured && (
                      <InputGroupButton
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t('ai.image.upload')}
                        title={t('ai.image.upload')}
                        disabled={busy}
                        onClick={() => imagePicker.current?.click()}
                      >
                        <ImagePlus aria-hidden="true" className="size-4" />
                      </InputGroupButton>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="sr-only">
                      {executionProtected
                        ? executionStatus
                        : task?.action === 'execute'
                          ? t('ai.assistant.running')
                          : busy
                            ? t('ai.assistant.processing')
                            : t('ai.assistant.shiftEnter')}
                    </span>
                    {busy ? (
                      <InputGroupButton
                        key="stop"
                        type="button"
                        size="sm"
                        className="h-8 rounded-full px-3 type-meta font-medium"
                        variant={executionProtected ? 'secondary' : 'default'}
                        title={
                          executionProtected
                            ? executionStatus
                            : task?.action === 'execute'
                              ? t('ai.assistant.cancelExecution')
                              : t('ai.assistant.stopReply')
                        }
                        disabled={executionProtected}
                        onClick={(event) => {
                          event.preventDefault();
                          cancel();
                        }}
                        aria-label={
                          executionProtected
                            ? executionStatus
                            : task?.action === 'execute'
                              ? t('ai.assistant.cancelExecution')
                              : t('ai.assistant.cancelRequest')
                        }
                      >
                        {executionProtected ? (
                          <Loader2
                            aria-hidden="true"
                            className="size-3.5 animate-spin motion-reduce:animate-none"
                          />
                        ) : (
                          <Square
                            aria-hidden="true"
                            className="size-3 fill-current"
                          />
                        )}
                        <span>
                          {executionProtected
                            ? t('ai.assistant.checking')
                            : t('ai.assistant.stop')}
                        </span>
                      </InputGroupButton>
                    ) : (
                      (() => {
                        const canSend = Boolean(
                          configured &&
                          !h.error &&
                          !imagePreparing &&
                          (image ||
                            text.trim() ||
                            (slashCommand &&
                              slashCommand.requiresInput === false)),
                        );
                        return (
                          <InputGroupButton
                            key="send"
                            type="submit"
                            size="icon-sm"
                            className={cn(
                              'size-8 rounded-full',
                              !canSend && 'text-muted-foreground',
                            )}
                            aria-label={t('ai.assistant.send')}
                            title={t('ai.assistant.sendTitle')}
                            variant={canSend ? 'default' : 'ghost'}
                            disabled={!canSend}
                          >
                            <ArrowUp className="size-4" />
                            <span className="sr-only">
                              {t('ai.assistant.send')}
                            </span>
                          </InputGroupButton>
                        );
                      })()
                    )}
                  </div>
                </InputGroupAddon>
              </InputGroup>
            </div>
            {(settingsHint || showInputLimit) && (
              <div
                id={hintId}
                className={cn(
                  'ai-composer-hints flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 type-meta text-muted-foreground',
                  showInputLimit
                    ? 'justify-between'
                    : 'justify-center text-center',
                )}
              >
                {settingsHint && (
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                    <p role="status">{settingsHint}</p>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto min-h-5 p-0 type-meta"
                      disabled={executionProtected}
                      onClick={onRequestSettings}
                    >
                      {t('ai.assistant.goSettings')}
                    </Button>
                  </div>
                )}
                {showInputLimit && (
                  <div
                    id={limitId}
                    className="flex items-center gap-2 type-meta tabular-nums text-muted-foreground"
                  >
                    <span>
                      {text.length}/{AI_PROMPT_MAX_LENGTH}
                      {text.length === AI_PROMPT_MAX_LENGTH
                        ? t('ai.assistant.limit')
                        : ''}
                    </span>
                    {inputNotice && <p role="status">{inputNotice}</p>}
                  </div>
                )}
              </div>
            )}
          </form>
          {!hasMessages && !service && (
            <p
              role="status"
              className="mx-auto mb-auto mt-2 w-fit rounded-lg bg-muted/35 px-3.5 py-2 text-center type-meta text-muted-foreground"
            >
              {t('ai.assistant.webPreview')}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export const AiAssistant = memo(AiAssistantView);
