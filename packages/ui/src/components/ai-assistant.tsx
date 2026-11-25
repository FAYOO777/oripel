import { AiMessageLines, AiPlanDisclosure } from './ai-message-content';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from './dropdown-menu';
import { compileDraft } from '@oripel/core/ai-plan';
import {
  PlanningConversation,
  inspectDraft,
  mayShareQuery,
  draftLabels,
  type Draft,
} from '@oripel/core/ai-discussion';
import type { HistoryEntry } from '@oripel/core/ai-history';
import {
  AI_HISTORY_EXECUTION_LOCK,
  type useAiHistory,
} from '../lib/use-ai-history';
import { AiConversation, type AiContextData } from '@oripel/core/ai-context';
import {
  previewAiMulti,
  getAiMultiPlan,
  multiStepLabel,
  multiNavigationVersion,
  type AiMultiExecutionPlan,
  type MultiStepOutcome,
} from '@oripel/core/ai-multi';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useImperativeHandle,
  useId,
  type Ref,
} from 'react';
import {
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  MoreHorizontal,
  Square,
  PanelLeft,
  Trash2,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { cn } from 'cn';
import { SidebarTrigger, useSidebar } from './sidebar';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import {
  AiAuthenticationError,
  aiNavigationVersion,
  isMultiStepRequest,
  type AiPreview,
  type AiPlan,
  type AiService,
} from '@oripel/core/ai';
import { useBookmarks } from '../lib/bookmark-context';
import { bookmarkPlanVersion } from '@oripel/core/bookmarks';
import { PreferenceSaveNotice } from './preference-save-notice';
import {
  executeAiPlan,
  executeAiMulti,
  usePreferencePersistence,
  usePreferences,
} from '../lib/use-preferences';
import { Button } from './button';
import { Label } from './label';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from './input-group';
import { ScrollArea } from './scroll-area';

import type { AiConfiguration } from '../lib/use-ai-configuration';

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
  result: AiPreview | null;
  state: TurnState;
  error: string;
  note: string;
  draftVersion?: number | undefined;
  draft?: Draft | null;
  draftBlocked?: string;
  confirmedAt?: number;
  verifiedAt?: number;
  multiPlan?: AiMultiExecutionPlan | undefined;
  multiOutcomes?: MultiStepOutcome[] | undefined;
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
  if (state === 'saved') return 'saved';
  if (state === 'failed') return 'failed';
  if (state === 'running') return 'running';
  if (state === 'waiting') return 'pending';
  return 'muted';
}

function historyEntryBadge(state: HistoryEntry['state']): {
  label: string;
  tone: BadgeTone;
} {
  if (state === 'saved') return { label: '已核验保存', tone: 'saved' };
  if (state === 'failed') return { label: '执行失败', tone: 'failed' };
  if (state === 'unsaved') return { label: '待核查', tone: 'failed' };
  if (state === 'cancelled') return { label: '已取消', tone: 'muted' };
  if (state === 'running' || state === 'loading')
    return { label: '未确认', tone: 'muted' };
  return { label: '未执行', tone: 'muted' };
}

export function AiAssistant({
  service,
  history: h,
  active,
  onRequestClose,
  configuration,
  onRequestSettings,
  ref,
}: {
  service?: AiService | undefined;
  history: ReturnType<typeof useAiHistory>;
  active: boolean;
  onRequestClose: () => void;
  configuration: AiConfiguration;
  onRequestSettings: () => void;
  ref?: Ref<AiAssistantHandle>;
}) {
  const conversation = useRef(new AiConversation());
  const planning = useRef(new PlanningConversation());
  const [planMode, setPlanMode] = useState(Boolean(service?.discuss));
  const [restriction, setRestriction] = useState(false);
  const firstEntry = useRef(true);
  const historyRef = useRef(h);
  useLayoutEffect(() => {
    historyRef.current = h;
  });
  const [sessionFocus, setSessionFocus] = useState(0);
  const [historyView, setHistoryView] = useState(false);
  const [sidebarAnimated, setSidebarAnimated] = useState(false);
  const sidebarTouched = useRef(false);
  const setSidebarOpen = useCallback(
    (next: boolean | ((open: boolean) => boolean)) => {
      sidebarTouched.current = true;
      setSidebarAnimated(true);
      setHistoryView(next);
    },
    [],
  );
  const hasSavedSessions = Boolean(h.enabled && h.data?.sessions.length);
  useLayoutEffect(() => {
    if (!hasSavedSessions || sidebarTouched.current) return;
    if (window.innerWidth >= 1100) {
      sidebarTouched.current = true;
      setHistoryView(true);
    }
  }, [hasSavedSessions]);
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
  const configured = configuration.status === 'configured';
  const [authenticationError, setAuthenticationError] = useState('');
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const pastEntries = h.readonly
    ? (h.selected?.entries ?? noHistory)
    : h.restored;
  const hasMessages = Boolean(turns.length || pastEntries.length);
  const turnsRef = useRef<Turn[]>([]);
  const nextId = useRef(0);
  const job = useRef<Job | null>(null);
  const [task, setTask] = useState<Job | null>(null);
  const handledPlans = useRef(new WeakSet<AiPlan>());
  const [preferences] = usePreferences();
  const [saveStatus] = usePreferencePersistence();
  const bookmarks = useBookmarks();
  const current = useRef({ preferences, bookmarks });
  useLayoutEffect(() => {
    current.current = { preferences, bookmarks };
  }, [preferences, bookmarks]);
  // Keep event guards synchronous: two events can precede React's next render.
  const updateTurns = useCallback((update: (value: Turn[]) => Turn[]) => {
    turnsRef.current = update(turnsRef.current);
    setTurns(turnsRef.current);
    historyRef.current.stage(turnsRef.current);
  }, []);
  const changeJob = useCallback((value: Job | null) => {
    job.current = value;
    setTask(value);
  }, []);
  const cancel = useCallback(
    (note = '') => {
      const running = job.current;
      if (!running || hasProtectedExecution(running, turnsRef.current)) return;
      conversation.current.clear();
      planning.current.clear();
      setRestriction(planning.current.restricted);
      running.controller.abort();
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
    const latest = current.current;
    return {
      navigation: latest.preferences.navigation,
      bookmarks: latest.bookmarks.nodes,
      ready: latest.bookmarks.status === 'ready',
    };
  }
  function currentDraft(item: Turn) {
    return (
      planMode &&
      item.draftVersion === planning.current.version &&
      item.draft === planning.current.draft &&
      !planning.current.restricted
    );
  }
  function prepareDraft(draft: Draft, version: number, fallback: AiPreview) {
    try {
      if (planning.current.restricted)
        throw Error('你已要求只规划。解除限制后仍需另行点击确认并执行。');
      const result = compileDraft(draft, contextData(), planning.current.urls);
      if (result.plan?.bookmark && !current.current.bookmarks.canWrite)
        throw Error('请先在书签页面授权原生书签，再继续生成最终计划。');
      result.title = `最终计划 v${version} · ${result.title}`;
      return {
        result,
        multiPlan: getAiMultiPlan(result),
        state: 'pending' as const,
        draftBlocked: '',
      };
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : '请继续补充草案。';
      return {
        result: fallback,
        state: 'ready' as const,
        draftBlocked: /结构|Schema/u.test(message)
          ? '步骤中的参数尚不明确，请继续补充。'
          : message,
      };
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
        ? '全部修改已核验保存。'
        : '未全部核验成功，不得当作全部完成。',
      final.note,
      final.error,
      ...(final.multiOutcomes?.map(
        (o, i) => `步骤${i + 1}：${multiStepLabel(o.state)} ${o.message}`,
      ) ?? []),
      ...(final.result?.steps?.map((s) => `${s.title} ${s.lines.join('；')}`) ??
        final.result?.lines ??
        []),
    ].join('\n');
    planning.current.settle(item.draftVersion, summary);
  }
  async function ask() {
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
    const instruction = text.trim();
    if (!instruction || instruction.length > 1000) return;
    planning.current.restrict(instruction);
    let discussion = planMode || planning.current.restricted;
    setRestriction(planning.current.restricted);
    if (discussion) setPlanMode(true);
    if (historyRef.current.enabled) service.prepareRequest?.();
    const id = ++nextId.current;
    const running: Job = {
      controller: new AbortController(),
      action: 'ask',
      turnId: id,
      native: false,
    };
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
    discussion ||= planning.current.restricted;
    if (discussion) setPlanMode(true);
    updateTurns((items) => [
      ...items.map((item) =>
        item.state === 'pending'
          ? discussion && item.draftVersion
            ? planning.current.restricted
              ? {
                  ...item,
                  state: 'ready' as const,
                  draftBlocked: '你已要求只规划，当前计划不会执行。',
                }
              : item
            : {
                ...item,
                state: 'cancelled' as const,
                note: '已取消，已发送新请求。',
              }
          : item,
      ),
      {
        id,
        text: instruction,
        result: null,
        state: 'loading',
        error: '',
        note: '',
      },
    ]);
    setText('');
    try {
      await historyRef.current.flush();
      if (!isJob(running)) return;
      if (discussion) {
        if (!service.discuss)
          throw new Error('当前服务不支持只读 Plan 对话，未生成执行计划。');
        const response = await service.discuss(
          instruction,
          running.controller.signal,
          planning.current.context(),
        );
        if (!isJob(running)) return;
        setAuthenticationError('');
        const checked = inspectDraft(
          response,
          contextData(),
          planning.current.urls,
        );
        const compiled = response.draft
          ? prepareDraft(
              response.draft,
              planning.current.version + 1,
              checked.preview,
            )
          : { result: checked.preview, state: 'ready' as const };
        planning.current.accept(
          instruction,
          response,
          mayShareQuery(instruction, response.query)
            ? checked.local
            : undefined,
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
        if (response.draft)
          checked.preview.lines.unshift(
            `草案 v${planning.current.version} · 只读记录；静态校验仅反映生成时数据，不保证语义覆盖。`,
          );
        updateTurns((items) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  ...compiled,
                  draftVersion: response.draft
                    ? planning.current.version
                    : undefined,
                  draft: response.draft,
                }
              : response.draft && item.draftVersion && item.state === 'pending'
                ? {
                    ...item,
                    state: 'cancelled',
                    note: '已被新版草案替代，未执行。',
                  }
                : item,
          ),
        );
        return;
      }
      const multi = isMultiStepRequest(instruction);
      const localContext = multi
        ? conversation.current.forPreview()
        : conversation.current;
      const context = localContext.prepare(instruction, contextData());
      let result: AiPreview;
      if (multi) {
        if (!service.previewSteps)
          throw new Error('当前环境未提供多步骤计划，请使用扩展最新版本。');
        const parsed = await service.previewSteps(
          instruction,
          running.controller.signal,
          context,
        );
        if (!isJob(running)) return;
        result = previewAiMulti(
          parsed,
          instruction,
          contextData(),
          localContext,
        );
      } else {
        const intent = await service.interpret(
          instruction,
          running.controller.signal,
          context,
        );
        if (!isJob(running)) return;
        const latest = current.current;
        if (intent.action.endsWith('bookmark') && !latest.bookmarks.canWrite)
          throw new Error(
            '原生书签写入仅在已授权的浏览器扩展中可用，请先在书签页面授权。',
          );
        result = conversation.current.resolve(
          intent,
          instruction,
          contextData(),
        );
      }
      updateTurns((items) =>
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                result,
                multiPlan: getAiMultiPlan(result),
                state:
                  (result.kind === 'plan' && result.plan) ||
                  getAiMultiPlan(result)
                    ? 'pending'
                    : 'ready',
              }
            : item,
        ),
      );
      if (isJob(running)) setAuthenticationError('');
    } catch (cause) {
      if (job.current === running) {
        const error =
          cause instanceof Error ? cause.message : '操作失败，请重试。';
        if (cause instanceof AiAuthenticationError)
          setAuthenticationError(error);
        updateTurns((items) =>
          items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  // The service detects saved secrets without exposing them to UI.
                  text:
                    error === '请勿在管理请求中包含 API Key。'
                      ? '敏感请求已隐藏'
                      : item.text,
                  state: 'failed',
                  error,
                }
              : item,
          ),
        );
      }
    } finally {
      if (job.current === running) changeJob(null);
    }
  }
  function stale(plan: AiPlan, latest = { preferences, bookmarks }) {
    if (!plan.bookmark)
      return (
        plan.baseNavigation !==
        aiNavigationVersion(latest.preferences.navigation)
      );
    if (latest.bookmarks.status !== 'ready' || !latest.bookmarks.canWrite)
      return true;
    try {
      return (
        plan.bookmark.baseline !==
        bookmarkPlanVersion(latest.bookmarks.nodes, plan.bookmark.command)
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
        if (!navigator.locks) throw new Error('当前环境不支持安全执行锁。');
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
                  error: cause instanceof Error ? cause.message : '操作失败。',
                }
              : entry,
          ),
        );
    } finally {
      if (isJob(running)) changeJob(null);
    }
  }

  async function confirmPlan(id: number) {
    const item = turnsRef.current.find((entry) => entry.id === id);
    const plan = item?.result?.plan;
    if (
      !plan ||
      item?.result?.kind !== 'plan' ||
      item.state !== 'pending' ||
      (Boolean(item.draftVersion) && !currentDraft(item)) ||
      job.current ||
      handledPlans.current.has(plan) ||
      !configured ||
      !active ||
      stale(plan, current.current) ||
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
      native: Boolean(plan.bookmark),
    };
    await runConfirmation(running, async () => {
      updateTurns((items) =>
        items.map((entry) =>
          entry.id === id
            ? { ...entry, state: 'running', error: '', confirmedAt: Date.now() }
            : entry,
        ),
      );
      try {
        await historyRef.current.flush();
        if (!isJob(running)) return;
        handledPlans.current.add(plan);
        const saved = plan.bookmark
          ? await bookmarks
              .executePlan(plan.bookmark, running.controller.signal)
              .then(() => true)
          : await executeAiPlan(plan, running.controller.signal);
        if (job.current === running) {
          if (saved) {
            try {
              conversation.current.committed(plan, contextData());
            } catch {
              conversation.current.clear();
              if (!item.draftVersion) planning.current.clear();
              setRestriction(planning.current.restricted);
            }
          } else conversation.current.clear();
          updateTurns((items) =>
            items.map((entry) =>
              entry.id === id
                ? {
                    ...entry,
                    state: saved ? 'saved' : 'unsaved',
                    verifiedAt: Date.now(),
                  }
                : entry,
            ),
          );
        }
      } catch (cause) {
        conversation.current.clear();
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
                      cause instanceof Error
                        ? cause.message
                        : '操作失败，请重新生成计划。',
                  }
                : entry,
            ),
          );
      } finally {
        finishDraft(item);
      }
    });
  }
  async function confirmMulti(id: number) {
    const item = turnsRef.current.find((entry) => entry.id === id);
    const plan = item?.multiPlan;
    if (
      !plan ||
      item.result?.kind !== 'multi' ||
      item.state !== 'pending' ||
      (Boolean(item.draftVersion) && !currentDraft(item)) ||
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
    const running: Job = {
      controller: new AbortController(),
      action: 'multi',
      turnId: id,
      native: false,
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
        const result = await executeAiMulti(
          plan,
          running.controller.signal,
          async (outcomes) => {
            update(outcomes);
            await historyRef.current.flush();
          },
        );
        update(
          result.outcomes,
          result.complete ? 'saved' : 'failed',
          result.message,
        );
      } catch (cause) {
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  state: 'failed',
                  error:
                    cause instanceof Error
                      ? cause.message
                      : '结果未确认，请核查实际数据。',
                  multiOutcomes: entry.multiOutcomes?.map((step) =>
                    step.state === 'waiting'
                      ? { ...step, state: 'not_run' }
                      : step.state === 'running'
                        ? {
                            ...step,
                            state: 'unknown',
                            message: '执行被中断，实际结果未确认，请核查。',
                          }
                        : step,
                  ),
                }
              : entry,
          ),
        );
      } finally {
        // Virtual projections must never become live conversational references.
        conversation.current.clear();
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
    conversation.current.clear();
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
  const executionProtected = hasProtectedExecution(task, turns);
  const executionStatus =
    task?.action === 'multi'
      ? '正在逐项执行与核验'
      : task?.native
        ? '正在核对书签结果'
        : '正在保存核验记录';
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
    setSidebarOpen(false);
    const trigger = root.current?.querySelector<HTMLButtonElement>(
      'button[aria-label="历史会话"]',
    );
    if (trigger && !trigger.disabled && trigger.getClientRects().length)
      trigger.focus({ preventScroll: true });
    else focusInitial();
  }, [focusInitial, setSidebarOpen]);
  const historyEpoch = useRef(h.data?.epoch);
  const observedEpoch = h.data?.epoch;
  useLayoutEffect(() => {
    const previous = historyEpoch.current;
    historyEpoch.current = observedEpoch;
    if (!previous || previous === observedEpoch) return;
    cancel();
    conversation.current.clear();
    planning.current.clear(true);
    setRestriction(false);
    setConfirmation(null);
    updateTurns(() => []);
  }, [observedEpoch, cancel, updateTurns]);
  useImperativeHandle(ref, () => ({
    prepareEnter() {
      if (!firstEntry.current) return;
      firstEntry.current = false;
      if (!historyRef.current.selected)
        setPlanMode(
          Boolean(
            service?.discuss &&
            current.current.preferences.aiDefaultMode !== 'single',
          ),
        );
    },
    prepareLeave() {
      if (hasProtectedExecution(job.current, turnsRef.current)) return false;
      cancel();
      conversation.current.clear();
      planning.current.clear(true);
      setRestriction(planning.current.restricted);

      // Keep the unsent draft across island modes; pending plans still expire below.
      if (historyRef.current.enabled && !historyRef.current.readonly) {
        updateTurns((items) =>
          items.map((item) =>
            item.state === 'pending'
              ? { ...item, state: 'cancelled', note: '已归档，未执行。' }
              : item,
          ),
        );
        historyRef.current.archive(turnsRef.current);
        turnsRef.current = [];
        setTurns([]);
      } else if (!historyRef.current.enabled) updateTurns(() => []);
      following.current = true;
      reviewed.current.clear();
      scrollPosition.current = 0;
      setAway(false);
      return true;
    },
    focusInitial,
    invalidateConfiguration() {
      setAuthenticationError('');
      conversation.current.clear();
      planning.current.clear();
      setRestriction(planning.current.restricted);
      // A Key change must not interrupt verification or its final checkpoint.
      if (hasProtectedExecution(job.current, turnsRef.current)) return;
      cancel('API Key 已变化，请重新发送请求。');
      updateTurns((items) =>
        items.map((item) =>
          item.state === 'pending'
            ? {
                ...item,
                state: 'cancelled',
                note: 'API Key 已变化，请重新生成计划。',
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
        `[data-ai-turn="${latest.id}"] [aria-label="Pel 结果"]`,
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
  }, [active, turns, pastEntries]);
  useEffect(() => {
    if (!active) return;
    const resize = new ResizeObserver(() => {
      if (viewport.current && (turnsRef.current.length || pastEntries.length)) {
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
    if (content.current) resize.observe(content.current);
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
      if (historyView && root.current && root.current.clientWidth < 800) {
        closeSidebar();
        return;
      }
      onRequestClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, closeSidebar, onRequestClose, historyView]);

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
              note: '修改已通过重试保存；此计划已处理，请勿重复执行。',
            }
          : item,
      ),
    );
  }, [saveStatus.state, turns, updateTurns]);
  function status(item: Turn) {
    if (
      item.draftVersion &&
      item.state === 'pending' &&
      ((item.multiPlan &&
        item.multiPlan.baseline !==
          multiNavigationVersion(preferences.navigation)) ||
        (item.result?.plan && stale(item.result.plan)))
    )
      return '数据已变化，当前计划已过期；请继续对话生成更新后的最终计划。';
    if (item.draftVersion && item.draftBlocked && item.state === 'ready')
      return `只读预览：${item.draftBlocked}`;
    if (item.draftVersion && item.state === 'ready')
      return '讨论草案，尚不具备执行条件。';
    if (item.result?.title === '管理讨论') return '讨论回复，不涉及业务修改。';
    if (item.result?.kind === 'multi') {
      if (item.state === 'pending')
        return '计划预览 · 尚未执行。请核对全部步骤，确认后按序执行。';
      if (item.state === 'running')
        return '正在逐项执行与核验，请勿关闭或刷新页面。';
      if (item.state === 'cancelled')
        return item.note || '已取消，全部步骤未执行。';
      return item.note || '执行已停止，请核查各步骤的实际结果。';
    }
    if (item.state === 'loading') return '正在处理请求…';
    if (item.state === 'saved') return item.note || '执行成功，修改已保存。';
    if (item.state === 'unsaved')
      return saveStatus.state === 'saved'
        ? '修改已通过重试保存；此计划已处理，请勿重复执行。'
        : '保存失败：修改已应用到本页但尚未保存，请处理未保存提示，勿重复执行。';
    if (item.state === 'failed')
      return item.result?.plan
        ? '执行失败，请检查当前数据后重新生成计划。'
        : '请求失败。';
    if (item.state === 'cancelled')
      return item.result?.plan ? '已取消，未修改数据。' : '请求已取消。';
    if (item.state === 'running') return '正在执行，请勿重复提交。';
    if (item.state === 'pending' && item.result?.plan)
      return stale(item.result.plan)
        ? '数据已变化，计划已过期，请重新生成。'
        : '执行状态：尚未执行 · 待确认。请核对目标和修改内容。';
    if (item.result?.title === '需要补充信息')
      return item.id === turns.at(-1)?.id &&
        conversation.current.awaitingClarification
        ? '等待补充信息，或取消本次补充。'
        : '本条未执行修改。';
    return '查询完成。';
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
    if (!confirmed && (action === 'delete' || pending)) {
      confirmationTrigger.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (root.current && root.current.clientWidth < 800) {
        setSidebarOpen(false);
        confirmationTrigger.current = root.current.querySelector<HTMLElement>(
          'button[aria-label="历史会话"]',
        );
      }
      setConfirmation(id ? { action, id } : { action });
      return;
    }
    setConfirmation(null);
    if (action === 'delete' && id !== h.selected?.id) {
      void h.remove(id!);
      return;
    }
    conversation.current.clear();
    planning.current.clear(true);
    setRestriction(planning.current.restricted);
    if (action === 'delete') {
      void h.remove(id!).then((removed) => {
        if (removed) {
          turnsRef.current = [];
          setTurns([]);
          setText('');
        }
      });
      return;
    }
    if (h.enabled && !h.readonly) {
      updateTurns((items) =>
        items.map((item) =>
          item.state === 'pending'
            ? { ...item, state: 'cancelled', note: '已归档，未执行。' }
            : item,
        ),
      );
      h.archive(turnsRef.current);
    }
    if (action === 'new') {
      void h
        .flush()
        .then(() => {
          if (h.start()) {
            setPlanMode(
              Boolean(
                service?.discuss &&
                current.current.preferences.aiDefaultMode !== 'single',
              ),
            );
            turnsRef.current = [];
            setTurns([]);
            setText('');
            if (root.current && root.current.clientWidth < 800)
              setSidebarOpen(false);
            setVisibleCount(20);
            setSessionFocus((n) => n + 1);
            following.current = true;
          }
        })
        .catch(() => {});
    } else {
      const target = h.data?.sessions.find((item) => item.id === id);
      if (target) {
        turnsRef.current = [];
        setTurns([]);
        setText('');
        h.select(target);
        if (root.current && root.current.clientWidth < 800)
          setSidebarOpen(false);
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
  function showLatest() {
    following.current = true;
    setAway(false);
    if (viewport.current) {
      viewport.current.scrollTop = viewport.current.scrollHeight;
      viewport.current.focus({ preventScroll: true });
    }
  }
  function switchMode() {
    if (job.current || planning.current.restricted) return;
    conversation.current.clear();
    planning.current.clear();
    updateTurns((items) =>
      items.map((item) =>
        item.state === 'pending'
          ? { ...item, state: 'cancelled', note: '已切换模式，原计划失效。' }
          : item,
      ),
    );
    setPlanMode(!planMode);
  }
  const historyContent = Boolean(confirmation);
  useEffect(() => {
    if (confirmation)
      root.current
        ?.querySelector<HTMLElement>('[aria-label="确认历史操作"] button')
        ?.focus({ preventScroll: true });
  }, [confirmation]);

  const settingsHint =
    authenticationError ||
    (configuration.status === 'unconfigured'
      ? '请先配置 API Key。'
      : configuration.status === 'error'
        ? '无法读取本地 API Key，请重试。'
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
              aria-label="会话列表"
            >
              <div className="flex h-12 shrink-0 items-center justify-between gap-1.5 px-2.5">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="新建会话"
                  className="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 type-label text-sidebar-foreground"
                  disabled={busy || Boolean(h.error) || h.saving || !h.data}
                  onClick={() => historyAction('new')}
                >
                  <Plus className="size-4 text-muted-foreground" />
                  新建会话
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="收起会话列表"
                  title="收起会话列表"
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
                  历史会话
                </p>
                {!h.data ? (
                  <p className="px-2 py-2 type-meta text-muted-foreground">
                    {h.error ? '历史暂不可用' : '正在读取…'}
                  </p>
                ) : !h.data.sessions.length ? (
                  <p className="px-2 py-2 type-meta text-muted-foreground">
                    暂无历史会话
                  </p>
                ) : null}
                <nav aria-label="历史会话" className="space-y-0.5">
                  {(h.data?.sessions ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="group flex min-w-0 items-center rounded-md transition-colors hover:bg-sidebar-accent/70 data-[current=true]:bg-sidebar-accent"
                      data-current={h.selected?.id === item.id || undefined}
                    >
                      <Button
                        variant="ghost"
                        disabled={busy || h.saving}
                        aria-current={
                          h.selected?.id === item.id ? 'page' : undefined
                        }
                        className="h-8 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 type-label text-left text-sidebar-foreground hover:bg-transparent aria-[current=page]:bg-transparent dark:hover:bg-transparent"
                        title={item.title}
                        onClick={() => historyAction('select', item.id)}
                      >
                        <MessageSquare className="size-3.5 shrink-0 text-muted-foreground group-data-[current=true]:text-foreground" />
                        <span className="min-w-0 truncate">{item.title}</span>
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={`会话选项：${item.title}`}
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
                            删除会话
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
        <header className="ai-header flex h-12 shrink-0 items-center gap-2 px-4 sm:px-5">
          <SidebarTrigger
            aria-label="打开资源导航"
            className="ai-resource-trigger md:hidden"
          />
          {h.enabled && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="历史会话"
              className={cn('ai-session-action', historyView && 'sr-only')}
              aria-expanded={historyView}
              title="展开会话列表"
              disabled={busy}
              onClick={() => setSidebarOpen((v) => !v)}
            >
              <PanelLeft className="hidden md:block" />
              <MessageSquare className="md:hidden" />
            </Button>
          )}
          <h1
            id={titleId}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate whitespace-nowrap type-label text-muted-foreground outline-none"
          >
            Pel
          </h1>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="更多 Pel 选项"
                title="更多"
                disabled={busy}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(event) => {
                if (menuLatest.current) {
                  event.preventDefault();
                  menuLatest.current = false;
                  queueMicrotask(showLatest);
                }
              }}
            >
              {h.enabled && (
                <>
                  <DropdownMenuItem
                    disabled={busy}
                    onSelect={() => {
                      setSidebarOpen((v) => !v);
                      setConfirmation(null);
                    }}
                  >
                    历史会话
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={busy || Boolean(h.error) || h.saving || !h.data}
                    onSelect={() => historyAction('new')}
                  >
                    新建会话
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem className="md:hidden" onSelect={toggleSidebar}>
                打开资源导航
              </DropdownMenuItem>
              <DropdownMenuItem
                className="md:hidden"
                disabled={executionProtected}
                onSelect={onRequestClose}
              >
                返回搜索
              </DropdownMenuItem>
              {away && !historyContent && (
                <DropdownMenuItem
                  onSelect={() => {
                    menuLatest.current = true;
                  }}
                >
                  查看最新
                </DropdownMenuItem>
              )}
              {service?.discuss && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    aria-label={
                      planMode ? '切换到单次操作' : '切换到 Plan 对话'
                    }
                    disabled={busy || restriction}
                    onSelect={switchMode}
                  >
                    {planMode ? '切换到单次操作' : '切换到 Plan 对话'}
                  </DropdownMenuItem>
                </>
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
                ? '正在执行…'
                : '正在处理…'
              : turns.length
                ? status(turns[turns.length - 1]!)
                : ''}
        </p>
        {h.enabled && h.error && (
          <div
            role="alert"
            className="mx-4 mt-3 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 type-body text-destructive sm:mx-6 [overflow-wrap:anywhere]"
          >
            <p className="flex min-w-0 items-start gap-2">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>历史未保存：{h.error} 实际业务结果以卡片为准。</span>
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void h.retry().catch(() => {})}
              >
                重试保存历史
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={onRequestSettings}
              >
                清理历史
              </Button>
            </div>
          </div>
        )}
        {confirmation && (
          <section
            aria-label="确认历史操作"
            className="settings-group m-4 space-y-3 p-4 type-body"
          >
            <p>
              {confirmation.action === 'delete'
                ? '删除此会话？不会取消其他标签中可能正在执行的业务操作。'
                : '放弃待确认计划并切换会话？旧计划将不可执行。'}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() =>
                  historyAction(confirmation.action, confirmation.id, true)
                }
              >
                确认
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={returnFromConfirmation}
              >
                返回
              </Button>
            </div>
          </section>
        )}
        <div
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
                'aria-label': 'Pel 对话',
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
              {pastEntries.length > 0 && (
                <div
                  role="region"
                  aria-label="聊天历史"
                  className="mb-8 space-y-8"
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
                      加载更早记录
                    </Button>
                  )}
                  {pastEntries.slice(-visibleCount).map((entry) => {
                    const entryBadge = entry.operation
                      ? historyEntryBadge(entry.state)
                      : null;
                    return (
                      <section
                        key={entry.id}
                        aria-label="历史消息"
                        className="space-y-3 [overflow-wrap:anywhere]"
                      >
                        <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted/65 px-4 py-2.5 type-reading dark:bg-muted/45">
                          {entry.text}
                        </div>
                        <div
                          className={
                            entry.operation
                              ? 'settings-group opacity-90'
                              : 'space-y-2.5'
                          }
                        >
                          {entry.operation ? (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
                                <div className="min-w-0 space-y-0.5">
                                  {entry.title &&
                                    entry.title !== '管理讨论' && (
                                      <h3 className="type-label text-foreground">
                                        {entry.title}
                                      </h3>
                                    )}
                                  <p className="type-meta text-muted-foreground">
                                    历史操作 · 只读 ·{' '}
                                    {entry.state === 'saved'
                                      ? '执行成功（已核验）'
                                      : ['running', 'loading'].includes(
                                            entry.state,
                                          )
                                        ? '结果未确认，请核查；不会自动执行。'
                                        : entry.state === 'unsaved'
                                          ? '当时已应用但未保存，请核查。'
                                          : entry.state === 'failed'
                                            ? '执行失败'
                                            : entry.state === 'cancelled'
                                              ? '已取消／未执行'
                                              : '尚未执行，继续讨论后需生成新计划。'}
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
                                <AiMessageLines
                                  lines={entry.lines}
                                  fields={entry.operation}
                                />
                                {entry.error && (
                                  <p className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 type-body text-destructive">
                                    <AlertCircle
                                      aria-hidden="true"
                                      className="mt-1 size-4 shrink-0"
                                    />
                                    <span>{entry.error}</span>
                                  </p>
                                )}
                                {entry.note && (
                                  <p className="type-meta text-muted-foreground">
                                    {entry.note}
                                  </p>
                                )}
                                {entry.executionAt && (
                                  <time className="block type-meta text-muted-foreground">
                                    操作时间：
                                    {new Date(
                                      entry.executionAt,
                                    ).toLocaleString()}
                                  </time>
                                )}
                              </div>
                            </>
                          ) : (
                            <>
                              {entry.title && entry.title !== '管理讨论' && (
                                <h3 className="type-label">{entry.title}</h3>
                              )}
                              {['running', 'loading'].includes(entry.state) && (
                                <p className="text-muted-foreground">
                                  请求中断，结果未确认。
                                </p>
                              )}
                              <AiMessageLines lines={entry.lines} />
                              {entry.error && (
                                <p className="text-destructive">
                                  {entry.error}
                                </p>
                              )}
                              {entry.note && (
                                <p className="text-muted-foreground">
                                  {entry.note}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                        <time className="block type-meta text-muted-foreground">
                          {new Date(entry.at).toLocaleString()}
                        </time>
                      </section>
                    );
                  })}
                  <div className="flex items-center gap-3 type-meta text-muted-foreground">
                    <span className="h-px flex-1 bg-border" />
                    <span>以上为历史记录 · 可以继续聊天，旧操作不可重放</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                </div>
              )}
              {restriction && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 type-meta text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                  <span>当前只规划，不会执行修改。</span>
                </div>
              )}
              {!hasMessages && (
                <div className="ai-empty mx-auto flex max-w-xl flex-col items-center gap-1.5 pt-2 pb-4 text-center">
                  <h2 className="type-display">想整理什么？</h2>
                  <p className="type-body text-muted-foreground">
                    可以先聊想法，再一起完善计划。
                  </p>
                </div>
              )}
              <ol ref={content} className="space-y-8" aria-label="本次会话">
                {turns.map((item) => {
                  const isPlanCard = Boolean(
                    item.draftVersion ||
                    item.result?.kind === 'multi' ||
                    item.result?.plan,
                  );
                  const isDraftCurrent =
                    Boolean(item.draftVersion) &&
                    item.draftVersion === planning.current.version &&
                    planning.current.draft === item.draft;
                  const isStaleMulti =
                    item.result?.kind === 'multi' &&
                    item.state === 'pending' &&
                    Boolean(item.draftVersion) &&
                    item.multiPlan?.baseline !==
                      multiNavigationVersion(preferences.navigation);
                  const isStaleSingle =
                    item.result?.kind === 'plan' &&
                    Boolean(item.result.plan) &&
                    item.state === 'pending' &&
                    stale(item.result.plan!);
                  const isStale = isStaleMulti || isStaleSingle;
                  const canConfirmMulti =
                    item.result?.kind === 'multi' &&
                    item.state === 'pending' &&
                    (!item.draftVersion || currentDraft(item));
                  const canConfirmSingle =
                    item.result?.kind === 'plan' &&
                    Boolean(item.result.plan) &&
                    item.state === 'pending' &&
                    (!item.draftVersion || currentDraft(item));
                  const cardBadge: { label: string; tone: BadgeTone } | null =
                    isPlanCard
                      ? item.state === 'pending'
                        ? isStale
                          ? { label: '已过期', tone: 'failed' }
                          : { label: '待确认', tone: 'pending' }
                        : item.state === 'running'
                          ? { label: '执行中', tone: 'running' }
                          : item.state === 'saved'
                            ? { label: '已核验保存', tone: 'saved' }
                            : item.state === 'unsaved'
                              ? { label: '待保存', tone: 'failed' }
                              : item.state === 'failed'
                                ? { label: '执行失败', tone: 'failed' }
                                : item.state === 'cancelled'
                                  ? { label: '已取消', tone: 'muted' }
                                  : item.draftVersion && !isDraftCurrent
                                    ? { label: '已失效', tone: 'muted' }
                                    : { label: '草案预览', tone: 'muted' }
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
                  return (
                    <li
                      key={item.id}
                      data-ai-turn={item.id}
                      className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
                    >
                      <div
                        aria-label="用户消息"
                        className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted/65 px-4 py-2.5 type-reading dark:bg-muted/45"
                      >
                        <span className="sr-only">你：</span>
                        {item.text}
                      </div>
                      <section
                        aria-label="Pel 结果"
                        data-ai-state={item.state}
                        className={
                          isPlanCard
                            ? cn('settings-group p-4', cardBorderTone)
                            : 'space-y-2.5'
                        }
                      >
                        <span className="sr-only">Pel：</span>
                        <AiPlanDisclosure
                          onExplore={() => {
                            following.current = false;
                            scrollPosition.current =
                              viewport.current?.scrollTop ?? 0;
                            setAway(true);
                          }}
                          collapsed={Boolean(
                            item.draftVersion &&
                            planning.current.draft !== item.draft &&
                            ['ready', 'cancelled'].includes(item.state),
                          )}
                          summary={
                            item.draftVersion ? (
                              <span
                                className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 type-meta text-muted-foreground"
                                data-draft-version={item.draftVersion}
                              >
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded border border-border/80 bg-background/60 px-1.5 font-mono type-meta text-foreground">
                                    v{item.draftVersion}
                                  </span>
                                  <span>
                                    草案 v{item.draftVersion} ·{' '}
                                    {isDraftCurrent
                                      ? '当前有效版本'
                                      : ['saved', 'unsaved', 'failed'].includes(
                                            item.state,
                                          )
                                        ? '已处理版本，不可重复执行'
                                        : item.state === 'cancelled'
                                          ? '已取消，版本已失效'
                                          : '历史版本，已失效'}
                                  </span>
                                </span>
                                <span className="flex items-center gap-2">
                                  <span>
                                    操作数量：{item.draft?.steps.length}
                                  </span>
                                  {cardBadge && (
                                    <StatusBadge
                                      label={cardBadge.label}
                                      tone={cardBadge.tone}
                                    />
                                  )}
                                </span>
                              </span>
                            ) : null
                          }
                        >
                          {item.result && item.result.title !== '管理讨论' && (
                            <div
                              className={cn(
                                'flex flex-wrap items-center justify-between gap-2',
                                isPlanCard &&
                                  !item.draftVersion &&
                                  'border-b border-border/70 pb-2.5',
                              )}
                            >
                              <h2 className="type-label text-foreground">
                                {item.draftVersion
                                  ? item.result.title.replace(
                                      /^最终计划 v\d+ · /u,
                                      '最终计划 · ',
                                    )
                                  : item.result.title}
                              </h2>
                              {!item.draftVersion && cardBadge && (
                                <StatusBadge
                                  label={cardBadge.label}
                                  tone={cardBadge.tone}
                                />
                              )}
                            </div>
                          )}
                          {(item.draftVersion ||
                            item.result?.plan ||
                            item.result?.kind === 'multi' ||
                            !['ready'].includes(item.state)) && (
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
                                    updateTurns((items) =>
                                      items.map((t) =>
                                        t.id === item.id
                                          ? { ...t, ...prepared }
                                          : t,
                                      ),
                                    );
                                  }}
                                >
                                  解除只规划限制（不执行）
                                </Button>
                              </div>
                            )}
                          {item.result?.kind === 'multi' ||
                          (item.draftVersion && item.result?.steps) ? (
                            <div className="space-y-3">
                              {item.result.kind !== 'multi' && (
                                <AiMessageLines
                                  lines={item.result.lines.filter(
                                    (line) =>
                                      !item.result?.steps?.some(
                                        (step, index) =>
                                          line ===
                                          [
                                            `步骤 ${index + 1}：${step.title}`,
                                            ...step.lines,
                                          ].join('\n'),
                                      ) &&
                                      !line.startsWith(
                                        `草案 v${item.draftVersion} · 只读记录；`,
                                      ) &&
                                      line !==
                                        `草案操作数量：${item.draft?.steps.length}` &&
                                      line !==
                                        '草案预览 · 尚未执行；执行条件与界面确认另行检查' &&
                                      !Object.values(draftLabels).some(
                                        (label) => label === line,
                                      ),
                                  )}
                                />
                              )}
                              <ol
                                aria-label="多步骤计划"
                                className="-mx-4 divide-y divide-border/70 border-t border-border/70"
                              >
                                {item.result.steps?.map((step, index) => {
                                  const state =
                                    item.multiOutcomes?.[index]?.state ??
                                    (item.state === 'pending'
                                      ? 'waiting'
                                      : 'not_run');
                                  return (
                                    <li
                                      key={step.key}
                                      data-step-state={state}
                                      className="space-y-2 px-4 py-3"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h3 className="type-label text-foreground">
                                          步骤 {index + 1}：{step.title}
                                        </h3>
                                        <div className="flex flex-wrap items-center gap-2">
                                          {step.dependsOn.length > 0 ? (
                                            <span className="rounded-md border border-border/80 bg-muted/40 px-1.5 py-0.5 type-meta text-muted-foreground">
                                              依赖：
                                              {step.dependsOn
                                                .map(
                                                  (key) =>
                                                    `步骤 ${key.slice(1)}`,
                                                )
                                                .join('、')}
                                            </span>
                                          ) : (
                                            <span className="type-meta text-muted-foreground/70">
                                              依赖：无
                                            </span>
                                          )}
                                          {item.result?.kind === 'multi' && (
                                            <StatusBadge
                                              label={multiStepLabel(state)}
                                              tone={stepTone(state)}
                                            />
                                          )}
                                        </div>
                                      </div>
                                      {item.multiOutcomes?.[index]?.message && (
                                        <p className="type-meta text-muted-foreground">
                                          {item.multiOutcomes[index]!.message}
                                        </p>
                                      )}
                                      <AiMessageLines
                                        lines={step.lines}
                                        fields
                                      />
                                      {item.multiOutcomes?.[index]?.at && (
                                        <time className="block type-meta text-muted-foreground">
                                          {new Date(
                                            item.multiOutcomes[index]!.at!,
                                          ).toLocaleString()}
                                        </time>
                                      )}
                                    </li>
                                  );
                                })}
                              </ol>
                            </div>
                          ) : (
                            item.result && (
                              <AiMessageLines
                                lines={item.result.lines}
                                fields={Boolean(item.result.plan)}
                              />
                            )
                          )}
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
                          {(canConfirmMulti || canConfirmSingle) && (
                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/75 pt-3">
                              <p className="type-meta text-muted-foreground">
                                {isStale
                                  ? '数据已变化，请重新生成计划。'
                                  : item.result?.kind === 'multi'
                                    ? '按顺序执行；中途失败会停止，已保存的修改保留。'
                                    : '确认后才会写入本地数据。'}
                              </p>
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
                                  取消
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    busy ||
                                    !configured ||
                                    Boolean(h.error) ||
                                    isStale
                                  }
                                  onClick={() => {
                                    composer.current?.focus({
                                      preventScroll: true,
                                    });
                                    if (canConfirmMulti)
                                      void confirmMulti(item.id);
                                    else void confirmPlan(item.id);
                                  }}
                                >
                                  {item.draftVersion
                                    ? '确认并执行'
                                    : '确认执行'}
                                </Button>
                              </div>
                            </div>
                          )}
                          {item.result?.kind === 'multi' &&
                            item.state === 'failed' &&
                            saveStatus.state !== 'saved' && (
                              <div className="space-y-2 border-t border-border/75 pt-3">
                                <p className="type-body text-muted-foreground">
                                  本页可能保留失败步骤的未保存修改。下方重试只保存本页数据，不会继续此任务；记录保留当时的核验结果。
                                </p>
                                <PreferenceSaveNotice />
                              </div>
                            )}
                          {item.result?.title === '需要补充信息' &&
                            item.id === turns.at(-1)?.id &&
                            conversation.current.awaitingClarification &&
                            item.state === 'ready' && (
                              <div className="border-t border-border/75 pt-3">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => {
                                    conversation.current.clear();
                                    planning.current.clear();
                                    setRestriction(planning.current.restricted);
                                    updateTurns((items) =>
                                      items.map((entry) =>
                                        entry.id === item.id
                                          ? {
                                              ...entry,
                                              state: 'cancelled',
                                              note: '已取消补充信息，请重新描述需求。',
                                            }
                                          : entry,
                                      ),
                                    );
                                    composer.current?.focus({
                                      preventScroll: true,
                                    });
                                  }}
                                >
                                  取消补充
                                </Button>
                              </div>
                            )}
                          {item.state === 'unsaved' && <PreferenceSaveNotice />}
                          {item.result && item.result.total > 100 && (
                            <p className="type-meta text-muted-foreground">
                              仅展示前 100 项，共 {item.result.total}{' '}
                              项。请缩小查询范围。
                            </p>
                          )}
                        </AiPlanDisclosure>
                      </section>
                    </li>
                  );
                })}
              </ol>
            </ScrollArea>
            {away && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ai-latest absolute right-6 bottom-3"
                onClick={showLatest}
              >
                查看最新
              </Button>
            )}
          </div>
          <form
            className={cn(
              'ai-composer shrink-0 space-y-2 px-4 pt-2 sm:px-6',
              hasMessages ? 'pb-3.5' : 'pb-1.5',
            )}
            onSubmit={(event) => {
              event.preventDefault();
              if (!composing.current) void ask();
            }}
          >
            <Label htmlFor="ai-request" className="sr-only">
              管理请求
            </Label>
            <InputGroup className="ai-composer-surface overflow-hidden rounded-2xl has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              <InputGroupTextarea
                ref={composer}
                id="ai-request"
                value={text}
                maxLength={1000}
                disabled={!service}
                aria-describedby={`${hintId}${text.length >= 900 || inputNotice ? ` ${limitId}` : ''}`}
                rows={1}
                className="block flex-none overflow-y-auto min-h-[min(2.5rem,16dvh)] max-h-[min(6.5rem,20dvh)] px-4 pt-2.5 pb-1 [field-sizing:fixed]"
                placeholder={
                  planMode
                    ? '讨论你的想法，或继续修改草案…'
                    : '提出一项管理需求…'
                }
                onPaste={(event) => {
                  const field = event.currentTarget;
                  const remaining =
                    1000 -
                    (text.length - (field.selectionEnd - field.selectionStart));
                  if (
                    event.clipboardData.getData('text/plain').length > remaining
                  ) {
                    event.preventDefault();
                    setInputNotice(
                      '最多 1000 个字符，本次粘贴未加入；请缩短内容。',
                    );
                  }
                }}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key !== 'Enter' ||
                    event.shiftKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey ||
                    event.defaultPrevented ||
                    event.nativeEvent.isComposing ||
                    composing.current ||
                    event.nativeEvent.keyCode === 229
                  )
                    return;
                  event.preventDefault();
                  if (!event.repeat) void ask();
                }}
              />
              <InputGroupAddon
                align="block-end"
                className="justify-between gap-2 px-3 pt-1 pb-2"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('button')) return;
                  composer.current?.focus({ preventScroll: true });
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {service?.discuss && (
                    <ToggleGroup
                      type="single"
                      spacing={1}
                      aria-label="对话模式"
                      value={planMode ? 'plan' : 'single'}
                      disabled={busy || restriction}
                      onValueChange={(next) => {
                        if (!next || busy || restriction) return;
                        if ((next === 'plan') !== planMode) switchMode();
                      }}
                      className="ai-mode-switch ai-mode-segments"
                    >
                      <ToggleGroupItem
                        value="plan"
                        className="type-meta font-medium whitespace-nowrap"
                        title={
                          restriction
                            ? '当前仅规划模式，解除限制后可切换'
                            : '多轮讨论并完善草案，确认后执行'
                        }
                      >
                        Plan
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="single"
                        className="type-meta font-medium whitespace-nowrap"
                        title={
                          restriction
                            ? '当前仅规划模式，解除限制后可切换'
                            : '直接生成单次操作计划，确认后执行'
                        }
                      >
                        单次操作
                      </ToggleGroupItem>
                    </ToggleGroup>
                  )}
                  {restriction && (
                    <span className="rounded-full bg-muted/70 px-2 py-0.5 type-meta text-muted-foreground">
                      只规划
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="sr-only">
                    {executionProtected
                      ? executionStatus
                      : task?.action === 'execute'
                        ? '正在执行…'
                        : busy
                          ? '正在处理…'
                          : 'Shift+Enter 换行'}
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
                            ? '取消执行'
                            : '停止回复'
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
                            ? '取消执行'
                            : '取消请求'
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
                      <span>{executionProtected ? '核验中' : '停止'}</span>
                    </InputGroupButton>
                  ) : (
                    (() => {
                      const canSend = Boolean(
                        configured && text.trim() && !h.error,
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
                          aria-label={
                            pending && !planMode
                              ? '取消待确认并发送'
                              : '发送请求'
                          }
                          title="发送（Enter）；Shift+Enter 换行"
                          variant={canSend ? 'default' : 'ghost'}
                          disabled={!canSend}
                        >
                          <ArrowUp className="size-4" />
                          <span className="sr-only">
                            {pending && !planMode
                              ? '取消待确认并发送'
                              : '发送请求'}
                          </span>
                        </InputGroupButton>
                      );
                    })()
                  )}
                </div>
              </InputGroupAddon>
            </InputGroup>
            <div
              id={hintId}
              className={cn(
                'ai-composer-hints flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 type-meta text-muted-foreground',
                text.length >= 900 || inputNotice
                  ? 'justify-between'
                  : 'justify-center text-center',
              )}
            >
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
                {settingsHint ? (
                  <>
                    <p role="status">{settingsHint}</p>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto min-h-5 p-0 type-meta"
                      disabled={executionProtected}
                      aria-describedby={pending ? `${hintId}-leave` : undefined}
                      onClick={onRequestSettings}
                    >
                      前往 Pel 设置
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="ai-hint-full">
                      {executionProtected
                        ? `${executionStatus}，请稍候。`
                        : busy
                          ? '正在处理，请稍候。'
                          : pending && !planMode
                            ? '发送新请求将取消待确认计划。'
                            : '消息发送至 DeepSeek，修改需确认。'}
                    </p>
                    <p className="ai-hint-compact">
                      {busy ? '处理中…' : '发送至 DeepSeek，修改需确认。'}
                    </p>
                  </>
                )}
                {pending && (
                  <p id={`${hintId}-leave`}>离开 Pel 会取消待确认计划。</p>
                )}
              </div>
              {(text.length >= 900 || inputNotice) && (
                <div
                  id={limitId}
                  className="flex items-center gap-2 type-meta tabular-nums text-muted-foreground"
                >
                  <span>
                    {text.length}/1000
                    {text.length === 1000 ? ' · 已达上限' : ''}
                  </span>
                  {inputNotice && <p role="status">{inputNotice}</p>}
                </div>
              )}
            </div>
          </form>
          {!hasMessages && (
            <div className="ai-empty-suggestions mb-auto w-full space-y-3 px-4 pt-2 pb-6 sm:px-6">
              <div className="flex flex-wrap justify-center gap-2">
                {['我有哪些开发工具网站？', '帮我规划一个 AI 工具分类'].map(
                  (example) => (
                    <Button
                      key={example}
                      size="sm"
                      variant="ghost"
                      disabled={!configured || !service}
                      className="h-auto gap-1.5 rounded-full bg-muted/45 px-3.5 py-1.5 type-body whitespace-normal text-left text-muted-foreground hover:bg-muted/80 hover:text-foreground dark:bg-muted/35 dark:hover:bg-muted/65"
                      onClick={() => {
                        setText(example);
                        composer.current?.focus({ preventScroll: true });
                      }}
                    >
                      <span>{example}</span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 opacity-70"
                      />
                    </Button>
                  ),
                )}
              </div>
              {!service && (
                <p
                  role="status"
                  className="mx-auto w-fit rounded-lg bg-muted/35 px-3.5 py-2 text-center type-meta text-muted-foreground"
                >
                  Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用 Pel。
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
