import { AiMessageLines, AiPlanDisclosure } from './ai-message-content';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from './dropdown-menu';
import { compileDraft } from '@fff/core/ai-plan';
import {
  PlanningConversation,
  inspectDraft,
  mayShareQuery,
  draftLabels,
  type Draft,
} from '@fff/core/ai-discussion';
import type { AiHistoryService, HistoryEntry } from '@fff/core/ai-history';
import { useAiHistory } from '../lib/use-ai-history';
import { AiConversation, type AiContextData } from '@fff/core/ai-context';
import {
  previewAiMulti,
  getAiMultiPlan,
  multiStepLabel,
  multiNavigationVersion,
  type AiMultiExecutionPlan,
  type MultiStepOutcome,
} from '@fff/core/ai-multi';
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
  ArrowLeft,
  ArrowUp,
  Settings2,
  MoreHorizontal,
  Square,
  PanelLeft,
  Trash2,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { SidebarTrigger, useSidebar } from './sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';
import {
  aiNavigationVersion,
  isMultiStepRequest,
  type AiPreview,
  type AiPlan,
  type AiService,
} from '@fff/core/ai';
import { useBookmarks } from '../lib/bookmark-context';
import { bookmarkPlanVersion } from '@fff/core/bookmarks';
import { PreferenceSaveNotice } from './preference-save-notice';
import {
  executeAiPlan,
  executeAiMulti,
  usePreferencePersistence,
  usePreferences,
} from '../lib/use-preferences';
import { Button } from './button';
import { Input } from './input';
import { Label } from './label';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from './input-group';
import { ScrollArea } from './scroll-area';

export type AiConfigurationStatus =
  'loading' | 'configured' | 'unconfigured' | 'error' | 'unavailable';

export interface AiAssistantHandle {
  openConfig(): boolean;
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
  action: 'ask' | 'execute' | 'multi' | 'save' | 'delete' | 'test';
  turnId: number | null;
  native: boolean;
}
const ownKeyMutation = (task: Job | null) =>
  task?.action === 'save' || task?.action === 'delete';
const noHistory: HistoryEntry[] = [];

export function AiAssistant({
  service,
  history,
  active,
  onRequestClose,
  onConfigurationStatusChange,
  ref,
}: {
  service?: AiService | undefined;
  history?: AiHistoryService | undefined;
  active: boolean;
  onRequestClose: () => void;
  onConfigurationStatusChange?: (status: AiConfigurationStatus) => void;
  ref?: Ref<AiAssistantHandle>;
}) {
  const conversation = useRef(new AiConversation());
  const planning = useRef(new PlanningConversation());
  const [planMode, setPlanMode] = useState(Boolean(service?.discuss));
  const [restriction, setRestriction] = useState(false);
  const h = useAiHistory(history);
  const historyRef = useRef(h);
  useLayoutEffect(() => {
    historyRef.current = h;
  });
  const [sessionFocus, setSessionFocus] = useState(0);
  const [historyView, setHistoryView] = useState(
    () => window.innerWidth >= 1100,
  );
  const [confirmation, setConfirmation] = useState<{
    action: 'new' | 'select' | 'delete' | 'clear';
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
  const [configured, setConfigured] = useState(false);
  const [view, setView] = useState<'chat' | 'config'>('chat');
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const [configMessage, setConfigMessage] = useState('');
  const [configError, setConfigError] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const pastEntries = h.readonly
    ? (h.selected?.entries ?? noHistory)
    : h.restored;
  const hasMessages = Boolean(turns.length || pastEntries.length);
  const turnsRef = useRef<Turn[]>([]);
  const nextId = useRef(0);
  const session = useRef(0);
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
      if (
        !running ||
        running.native ||
        running.action === 'multi' ||
        ownKeyMutation(running)
      )
        return;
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
  useEffect(() => {
    if (!service) {
      onConfigurationStatusChange?.('unavailable');
      return;
    }
    let mounted = true;
    let version = 0;
    let initial = true;
    const refresh = () => {
      const token = ++version;
      onConfigurationStatusChange?.('loading');
      conversation.current.clear();
      planning.current.clear();
      setRestriction(planning.current.restricted);
      const first = initial;
      initial = false;
      // Native writes must finish verification even if a Key changes elsewhere.
      if (!job.current?.native && job.current?.action !== 'multi') {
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
      }
      void service
        .configured()
        .then((value) => {
          if (!mounted || token !== version) return;
          setConfigured(value);
          onConfigurationStatusChange?.(value ? 'configured' : 'unconfigured');
          if (first && !value) setView('config');
        })
        .catch(() => {
          if (mounted && token === version) {
            setConfigured(false);
            onConfigurationStatusChange?.('error');
            setConfigError('无法读取本地 API Key，请重试。');
            setView('config');
          }
        });
    };
    refresh();
    const stop = service.subscribe(refresh);
    return () => {
      mounted = false;
      stop();
      job.current?.controller.abort();
    };
  }, [service, cancel, updateTurns, onConfigurationStatusChange]);

  async function configure(
    action: 'save' | 'delete' | 'test',
    trigger: HTMLButtonElement,
  ) {
    if (!service || job.current || !active || view !== 'config') return;
    const running: Job = {
      controller: new AbortController(),
      action,
      turnId: null,
      native: false,
    };
    configFocus.current = trigger;
    const generation = session.current;
    changeJob(running);
    setConfigError('');
    setConfigMessage('');
    try {
      if (action === 'test') {
        await service.test(running.controller.signal);
        if (job.current === running && generation === session.current)
          setConfigMessage('连接成功，结构化响应可用。');
      } else {
        if (action === 'save') await service.saveKey(key);
        else await service.deleteKey();
        const value = await service.configured();
        if (job.current === running) {
          setConfigured(value);
          onConfigurationStatusChange?.(value ? 'configured' : 'unconfigured');
        }
        if (job.current === running && generation === session.current) {
          setKey('');
          setConfigMessage(
            action === 'save'
              ? 'API Key 已保存在本地扩展中。'
              : 'API Key 已删除。',
          );
          if (action === 'save') setView('chat');
        }
      }
    } catch (cause) {
      if (job.current === running && generation === session.current)
        setConfigError(
          cause instanceof Error ? cause.message : '操作失败，请重试。',
        );
    } finally {
      if (job.current === running) changeJob(null);
    }
  }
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
      view !== 'chat' ||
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
    } catch (cause) {
      if (job.current === running) {
        const error =
          cause instanceof Error ? cause.message : '操作失败，请重试。';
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
      view !== 'chat' ||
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
    changeJob(running);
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
      if (job.current === running) changeJob(null);
    }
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
      view !== 'chat' ||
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
    changeJob(running);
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
    update(plan.steps.map(() => ({ state: 'waiting', at: null, message: '' })));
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
      // A history error must not overwrite the verified business outcome.
      // The history hook keeps dirty data and exposes its separate retry.
      await historyRef.current.flush().catch(() => {});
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
      if (isJob(running)) changeJob(null);
    }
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
  const configViewport = useRef<HTMLDivElement>(null);
  const configFocus = useRef<HTMLButtonElement | null>(null);
  const content = useRef<HTMLOListElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const configFeedback = useRef<HTMLDivElement>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  const reviewed = useRef(new Set<number>());
  const { toggleSidebar } = useSidebar();
  const [inputNotice, setInputNotice] = useState('');
  const limitId = useId();
  useEffect(() => setInputNotice(''), [text, active, view]);
  useEffect(() => {
    if (sessionFocus) composer.current?.focus({ preventScroll: true });
  }, [sessionFocus]);
  const following = useRef(true);
  const scrollPosition = useRef(0);
  const [away, setAway] = useState(false);
  const titleId = useId();
  const hintId = useId();
  const composing = useRef(false);
  const menuViewChange = useRef(false);
  const menuLatest = useRef(false);
  const pending = turns.some((item) => item.state === 'pending');
  const busy = Boolean(task);
  const nativeWriting = Boolean(task?.native || task?.action === 'multi');
  const focusInitial = useCallback(() => {
    const field = root.current?.querySelector<HTMLElement>(
      !service ? 'h1' : view === 'config' ? '#deepseek-key' : '#ai-request',
    );
    if (field && !field.matches(':disabled'))
      field.focus({ preventScroll: true });
    else
      root.current
        ?.querySelector<HTMLElement>('h1')
        ?.focus({ preventScroll: true });
  }, [service, view]);
  useImperativeHandle(ref, () => ({
    prepareLeave() {
      if (job.current?.native || job.current?.action === 'multi') return false;
      cancel();
      conversation.current.clear();
      planning.current.clear(true);
      setRestriction(planning.current.restricted);
      setPlanMode(Boolean(service?.discuss));
      session.current++;
      setKey('');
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
      setConfigError('');
      setConfigMessage('');
      setView(service && !configured ? 'config' : 'chat');
      following.current = true;
      reviewed.current.clear();
      scrollPosition.current = 0;
      setAway(false);
      return true;
    },
    focusInitial,
    openConfig,
  }));
  useLayoutEffect(() => {
    if (active && view === 'config' && configViewport.current)
      configViewport.current.scrollTop = 0;
  }, [active, view]);
  useEffect(() => {
    if (!active || view !== 'config') {
      configFocus.current = null;
      return;
    }
    if (busy) return;
    const target = configFocus.current;
    configFocus.current = null;
    // Restore only focus lost by disabling/removing the triggering control.
    // A user who moved to another field keeps that focus.
    if (
      target &&
      (document.activeElement === document.body ||
        document.activeElement === target)
    ) {
      if (!target.disabled) target.focus({ preventScroll: true });
      else {
        if (configViewport.current) configViewport.current.scrollTop = 0;
        focusInitial();
      }
    }
  }, [active, view, busy, focusInitial]);
  useEffect(() => {
    if (active) focusInitial();
  }, [active, focusInitial]);
  useLayoutEffect(() => {
    if (!active || view !== 'chat' || !viewport.current) return;
    const node = viewport.current;
    // A new long confirmation card starts at its overview, not its last button.
    // Never pull a reader away from an older message.
    const latest = turns.at(-1);
    if (latest?.state === 'pending' && !reviewed.current.has(latest.id)) {
      reviewed.current.add(latest.id);
      const card = content.current?.querySelector<HTMLElement>(
        `[data-ai-turn="${latest.id}"] [aria-label="AI 结果"]`,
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
  }, [active, view, turns, pastEntries]);
  useEffect(() => {
    if (!active || view !== 'chat') return;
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
  }, [active, view, pastEntries.length]);
  useLayoutEffect(() => {
    if (!active || view !== 'chat' || !composer.current) return;
    composer.current.style.height = 'auto';
    composer.current.style.height = `${composer.current.scrollHeight}px`;
    if (
      following.current &&
      viewport.current &&
      (turnsRef.current.length || pastEntries.length)
    )
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [text, active, view, pastEntries.length]);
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
        setHistoryView(false);
        root.current
          .querySelector<HTMLElement>('button[aria-label="历史会话"]')
          ?.focus({ preventScroll: true });
        return;
      }
      onRequestClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, onRequestClose, historyView]);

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
  const configStatus = !busy
    ? configMessage
    : task?.action === 'test'
      ? '正在测试连接…'
      : task?.action === 'save'
        ? '正在保存 Key…'
        : '正在删除 Key…';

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
    action: 'new' | 'select' | 'delete' | 'clear',
    id?: string,
    confirmed = false,
  ) {
    if (job.current) return;
    if (action === 'select' && id === h.selected?.id && !h.readonly) {
      setView('chat');
      return;
    }
    if (!confirmed && (action === 'delete' || action === 'clear' || pending)) {
      confirmationTrigger.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (root.current && root.current.clientWidth < 800) {
        setHistoryView(false);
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
    if (action === 'delete' || action === 'clear') {
      void h.remove(action === 'clear' ? null : id!).then((removed) => {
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
            turnsRef.current = [];
            setTurns([]);
            setText('');
            setView('chat');
            if (root.current && root.current.clientWidth < 800)
              setHistoryView(false);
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
          setHistoryView(false);
        setSessionFocus((n) => n + 1);
        following.current = true;
        setView('chat');
        setVisibleCount(20);
      }
    }
  }
  function openConfig() {
    if (job.current) return false;
    if (root.current && root.current.clientWidth < 800) setHistoryView(false);
    if (view === 'chat')
      scrollPosition.current = viewport.current?.scrollTop ?? 0;
    setKey('');
    setView('config');
    return true;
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

  useLayoutEffect(() => {
    if (!active || view !== 'config' || !configFocus.current) return;
    const focused = document.activeElement;
    if (focused !== document.body && focused !== configFocus.current) return;
    const area = configViewport.current;
    const feedback = configFeedback.current;
    if (!area || !feedback) return;
    const bounds = feedback.getBoundingClientRect();
    const visible = area.getBoundingClientRect();
    if (bounds.bottom > visible.bottom)
      area.scrollTop += bounds.bottom - visible.bottom + 8;
    else if (bounds.top < visible.top)
      area.scrollTop += bounds.top - visible.top - 8;
  }, [active, view, configStatus, configError]);
  return (
    <section
      ref={root}
      role="region"
      aria-labelledby={titleId}
      data-ai-assistant=""
      data-configured={configured}
      data-history-readonly={h.readonly}
      data-sidebar-open={historyView}
      className="ai-assistant relative flex h-full min-h-0 min-w-0 overflow-hidden"
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      {h.enabled && (
        <aside
          className="ai-session-sidebar flex min-h-0 w-56 shrink-0 flex-col border-r bg-muted/30"
          aria-label="会话列表"
        >
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-3">
            <Button
              variant="ghost"
              aria-label="新建会话"
              className="min-w-0 flex-1 justify-start"
              disabled={busy || Boolean(h.error) || h.saving || !h.data}
              onClick={() => historyAction('new')}
            >
              <Plus />
              新建对话
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="收起会话列表"
              onClick={() => {
                setHistoryView(false);
                root.current
                  ?.querySelector<HTMLElement>('[aria-label="历史会话"]')
                  ?.focus({ preventScroll: true });
              }}
            >
              <PanelLeft />
            </Button>
          </div>
          <ScrollArea
            className="min-h-0 flex-1"
            viewportProps={{
              className: 'px-2 pb-3 [&>div]:w-full [&>div]:table-fixed',
            }}
          >
            <p className="px-3 py-2 text-xs text-muted-foreground">历史对话</p>
            {!h.data ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                {h.error ? '历史暂不可用' : '正在读取…'}
              </p>
            ) : !h.data.sessions.length ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                暂无聊天记录
              </p>
            ) : null}
            <nav aria-label="历史会话" className="space-y-1">
              {(h.data?.sessions ?? []).map((item) => (
                <div
                  key={item.id}
                  className="group flex min-w-0 items-center rounded-lg hover:bg-accent"
                  data-current={h.selected?.id === item.id || undefined}
                >
                  <Button
                    variant="ghost"
                    disabled={busy || h.saving}
                    aria-current={
                      h.selected?.id === item.id ? 'page' : undefined
                    }
                    className="h-auto min-w-0 flex-1 justify-start gap-2 px-3 py-3 text-left aria-[current=page]:bg-accent"
                    title={item.title}
                    onClick={() => historyAction('select', item.id)}
                  >
                    <MessageSquare className="shrink-0" />
                    <span className="min-w-0 truncate">{item.title}</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`会话选项：${item.title}`}
                        disabled={busy || h.saving}
                        className="mr-1 shrink-0"
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <p className="px-2 py-1 text-xs text-muted-foreground">
                        {new Date(item.updatedAt).toLocaleString()}
                      </p>
                      <DropdownMenuItem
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
          <div className="shrink-0 space-y-1 border-t p-2">
            <Button
              variant="ghost"
              className="w-full justify-start"
              disabled={busy}
              onClick={openConfig}
            >
              <Settings2 />
              API 配置
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start text-muted-foreground"
              disabled={busy || h.saving || !h.data?.sessions.length}
              onClick={() => historyAction('clear')}
            >
              <Trash2 />
              清空历史
            </Button>
          </div>
        </aside>
      )}
      <div className="ai-chat-pane flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="ai-header flex shrink-0 items-center gap-1 border-b px-4 py-3 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="返回搜索"
            disabled={nativeWriting}
            title={
              nativeWriting ? '正在执行并核验操作，完成后可返回' : '返回搜索'
            }
            onClick={onRequestClose}
          >
            <ArrowLeft />
          </Button>
          <SidebarTrigger
            aria-label="打开资源导航"
            className="ai-resource-trigger md:hidden"
          />
          <h1
            id={titleId}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate whitespace-nowrap text-base font-semibold outline-none"
          >
            AI 管理
          </h1>
          {h.enabled && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="历史会话"
              className="ai-session-action"
              aria-expanded={historyView}
              title="展开或收起会话列表"
              disabled={busy}
              onClick={() => setHistoryView((v) => !v)}
            >
              <PanelLeft />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="更多 AI 选项"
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
                } else if (menuViewChange.current) {
                  event.preventDefault();
                  menuViewChange.current = false;
                  queueMicrotask(focusInitial);
                }
              }}
            >
              {h.enabled && (
                <>
                  <DropdownMenuItem
                    disabled={busy}
                    onSelect={() => {
                      setView('chat');
                      setKey('');
                      setHistoryView((v) => !v);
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
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem className="md:hidden" onSelect={toggleSidebar}>
                打开资源导航
              </DropdownMenuItem>
              {away && view === 'chat' && !historyContent && (
                <DropdownMenuItem
                  onSelect={() => {
                    menuLatest.current = true;
                  }}
                >
                  查看最新
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={busy || view === 'config'}
                onSelect={() => {
                  menuViewChange.current = true;
                  openConfig();
                }}
              >
                <Settings2 />
                API 配置
              </DropdownMenuItem>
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
          {view === 'config'
            ? configStatus
            : busy
              ? task?.action === 'execute'
                ? '正在执行…'
                : '正在处理…'
              : turns.length
                ? status(turns[turns.length - 1]!)
                : configMessage}
        </p>
        {h.enabled && h.error && (
          <div
            role="alert"
            className="shrink-0 space-y-2 px-4 py-2 text-sm [overflow-wrap:anywhere]"
          >
            <p>历史未保存：{h.error} 实际业务结果以卡片为准。</p>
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
              onClick={() => {
                setHistoryView(true);
                setView('chat');
              }}
            >
              清理历史
            </Button>
          </div>
        )}
        {confirmation && view === 'chat' && (
          <section
            aria-label="确认历史操作"
            className="m-4 space-y-3 rounded-xl border p-4 text-sm"
          >
            <p>
              {confirmation.action === 'clear'
                ? '清空全部聊天历史？不会修改网站、书签或 Key。'
                : confirmation.action === 'delete'
                  ? '删除此会话？不会取消其他标签中可能正在执行的业务操作。'
                  : '放弃待确认计划并切换会话？旧计划将不可执行。'}
            </p>
            <div className="flex gap-2">
              <Button
                onClick={() =>
                  historyAction(confirmation.action, confirmation.id, true)
                }
              >
                确认
              </Button>
              <Button variant="outline" onClick={returnFromConfirmation}>
                返回
              </Button>
            </div>
          </section>
        )}
        <div
          className={
            view === 'config' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'
          }
          inert={view !== 'config'}
        >
          <ScrollArea
            className="min-h-0 flex-1"
            viewportProps={{
              role: 'region',
              'aria-label': 'API 配置',
              ref: configViewport,
              className: 'p-6 [&>div]:w-full [&>div]:table-fixed',
            }}
          >
            <div className="space-y-5 text-sm [overflow-wrap:anywhere]">
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2"
                aria-label="返回对话"
                onClick={() => {
                  setKey('');
                  setView('chat');
                }}
              >
                <ArrowLeft />
                返回对话
              </Button>
              <div>
                <h2 className="font-semibold">DeepSeek API 配置</h2>
                <p className="mt-2 text-muted-foreground">
                  {configured
                    ? '已保存 Key，输入新 Key 可替换。'
                    : '使用你自己的 API Key 开启 AI 管理。'}
                </p>
              </div>
              {!service && (
                <p>
                  Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用助手。
                </p>
              )}
              <div className="space-y-3">
                <Label htmlFor="deepseek-key">DeepSeek API Key</Label>
                <Input
                  id="deepseek-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={key}
                  maxLength={256}
                  disabled={!service || busy}
                  placeholder={
                    configured ? '输入新 Key 以替换' : '输入你的 API Key'
                  }
                  onChange={(event) => setKey(event.target.value)}
                />
                {pending && (
                  <p className="text-muted-foreground">
                    保存或删除 Key 将取消待确认计划；测试连接不影响计划。
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={!service || busy || !key.trim()}
                    onClick={(event) =>
                      void configure('save', event.currentTarget)
                    }
                  >
                    保存 Key
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!configured || busy}
                    onClick={(event) =>
                      void configure('test', event.currentTarget)
                    }
                  >
                    测试连接
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!configured || busy}
                    onClick={(event) =>
                      void configure('delete', event.currentTarget)
                    }
                  >
                    删除 Key
                  </Button>
                  {task?.action === 'test' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setConfigMessage('连接测试已取消。');
                        cancel();
                      }}
                    >
                      取消请求
                    </Button>
                  )}
                </div>
              </div>
              <div ref={configFeedback} className="space-y-2">
                {configStatus && <p>{configStatus}</p>}
                {configError && (
                  <p role="alert" className="text-destructive">
                    {configError}
                  </p>
                )}
              </div>
              <p className="text-muted-foreground">
                Key 仅保存在本机，不回显；AI 请求会发送至 DeepSeek，修改需确认。
              </p>
              <Collapsible className="space-y-3">
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm">
                    数据与隐私详情
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="text-muted-foreground">
                  Key 不进入备份。连接测试会向 DeepSeek
                  发起一次少量用量的请求。指代或补充时仅发送最多 4KiB
                  的必要类型／待补充指令摘要；Plan 对话使用最多 8KiB
                  的当前草案与最近两轮摘要及明确查询的必要结果（至多10行），不发送完整历史或数据树。
                </CollapsibleContent>
              </Collapsible>
            </div>
          </ScrollArea>
        </div>
        <div
          className={
            view === 'chat' && !historyContent
              ? 'flex min-h-0 flex-1 flex-col'
              : 'hidden'
          }
          inert={view !== 'chat' || historyContent}
        >
          <div className="ai-messages relative flex min-h-0 flex-1 flex-col">
            <ScrollArea
              className="min-h-0 flex-1"
              viewportProps={{
                ref: viewport,
                role: 'region',
                'aria-label': 'AI 对话',
                style: { overflowAnchor: 'none' },
                className:
                  (hasMessages
                    ? 'px-4 pt-5 pb-12 sm:px-6 '
                    : 'px-4 py-3 sm:px-6 ') +
                  '[&>div]:w-full [&>div]:table-fixed',
                onScroll: (event) => {
                  const node = event.currentTarget;
                  if (!active || view !== 'chat' || !node.clientHeight) return;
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
                  {pastEntries.slice(-visibleCount).map((entry) => (
                    <section
                      key={entry.id}
                      aria-label="历史消息"
                      className="space-y-4 text-sm [overflow-wrap:anywhere]"
                    >
                      <div className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-muted/60 px-4 py-3">
                        {entry.text}
                      </div>
                      <div
                        className={
                          entry.operation
                            ? 'space-y-3 rounded-xl border p-4'
                            : 'space-y-3 leading-7'
                        }
                      >
                        {entry.title && entry.title !== '管理讨论' && (
                          <h3 className="font-semibold">{entry.title}</h3>
                        )}
                        {entry.operation && (
                          <p className="text-xs text-muted-foreground">
                            历史操作 · 只读 ·{' '}
                            {entry.state === 'saved'
                              ? '执行成功（已核验）'
                              : ['running', 'loading'].includes(entry.state)
                                ? '结果未确认，请核查；不会自动执行。'
                                : entry.state === 'unsaved'
                                  ? '当时已应用但未保存，请核查。'
                                  : entry.state === 'failed'
                                    ? '执行失败'
                                    : entry.state === 'cancelled'
                                      ? '已取消／未执行'
                                      : '尚未执行，继续讨论后需生成新计划。'}
                          </p>
                        )}
                        {!entry.operation &&
                          ['running', 'loading'].includes(entry.state) && (
                            <p className="text-muted-foreground">
                              请求中断，结果未确认。
                            </p>
                          )}
                        <AiMessageLines
                          lines={entry.lines}
                          fields={entry.operation}
                        />
                        {entry.error && (
                          <p className="text-destructive">{entry.error}</p>
                        )}
                        {entry.note && <p>{entry.note}</p>}
                        {entry.executionAt && (
                          <time className="text-xs text-muted-foreground">
                            操作时间：
                            {new Date(entry.executionAt).toLocaleString()}
                          </time>
                        )}
                      </div>
                      <time className="text-xs text-muted-foreground">
                        {new Date(entry.at).toLocaleString()}
                      </time>
                    </section>
                  ))}
                  <p className="text-center text-xs text-muted-foreground">
                    以上为历史记录 · 可以继续聊天，旧操作不可重放
                  </p>
                </div>
              )}
              {restriction && (
                <p className="mb-4 text-xs text-muted-foreground">
                  当前只规划，不会执行修改。
                </p>
              )}
              {!hasMessages && (
                <div className="ai-empty mx-auto flex min-h-[min(22rem,40dvh)] max-w-xl flex-col items-center justify-center gap-6 py-8 text-center">
                  <div className="space-y-2">
                    <h2 className="text-2xl font-semibold">
                      想怎么整理你的网站？
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      可以先聊想法，再一起完善计划。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      '我有哪些开发工具网站？',
                      '帮我规划一个 AI 工具分类。',
                    ].map((example) => (
                      <Button
                        key={example}
                        size="sm"
                        variant="outline"
                        disabled={!configured || !service}
                        className="h-auto whitespace-normal py-2 text-left"
                        onClick={() => {
                          setText(example);
                          composer.current?.focus({ preventScroll: true });
                        }}
                      >
                        {example}
                      </Button>
                    ))}
                  </div>
                  {!service && (
                    <p role="status" className="text-sm text-muted-foreground">
                      Web 仅作开发预览。请在浏览器扩展中配置 API Key
                      并使用助手。
                    </p>
                  )}
                </div>
              )}
              <ol ref={content} className="space-y-8" aria-label="本次会话">
                {turns.map((item) => (
                  <li
                    key={item.id}
                    data-ai-turn={item.id}
                    className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]"
                  >
                    <div
                      aria-label="用户消息"
                      className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-muted/60 px-4 py-3"
                    >
                      <span className="sr-only">你：</span>
                      {item.text}
                    </div>
                    <section
                      aria-label="AI 结果"
                      data-ai-state={item.state}
                      className={
                        item.draftVersion ||
                        item.result?.kind === 'multi' ||
                        item.result?.plan
                          ? 'space-y-3 rounded-xl border p-4'
                          : 'space-y-3'
                      }
                    >
                      <span className="sr-only">助手：</span>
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
                              className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground"
                              data-draft-version={item.draftVersion}
                            >
                              <span>
                                草案 v{item.draftVersion} ·{' '}
                                {item.draftVersion ===
                                  planning.current.version &&
                                planning.current.draft === item.draft
                                  ? '当前有效版本'
                                  : ['saved', 'unsaved', 'failed'].includes(
                                        item.state,
                                      )
                                    ? '已处理版本，不可重复执行'
                                    : item.state === 'cancelled'
                                      ? '已取消，版本已失效'
                                      : '历史版本，已失效'}
                              </span>
                              <span>操作数量：{item.draft?.steps.length}</span>
                            </span>
                          ) : null
                        }
                      >
                        {item.draftVersion &&
                          item.result?.kind === 'multi' &&
                          ['pending', 'running'].includes(item.state) && (
                            <p className="text-xs text-muted-foreground">
                              按顺序执行；中途失败会停止，已保存的修改保留。
                            </p>
                          )}
                        {item.draftVersion &&
                          restriction &&
                          planning.current.draft === item.draft &&
                          item.state === 'ready' && (
                            <Button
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
                          )}
                        {item.result && item.result.title !== '管理讨论' && (
                          <h2 className="font-semibold">
                            {item.draftVersion
                              ? item.result.title.replace(
                                  /^最终计划 v\d+ · /u,
                                  '最终计划 · ',
                                )
                              : item.result.title}
                          </h2>
                        )}
                        {(item.draftVersion ||
                          item.result?.plan ||
                          item.result?.kind === 'multi' ||
                          !['ready'].includes(item.state)) && (
                          <p className="text-sm text-muted-foreground">
                            {status(item)}
                          </p>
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
                            <ol aria-label="多步骤计划" className="space-y-4">
                              {item.result.steps?.map((step, index) => (
                                <li
                                  key={step.key}
                                  data-step-state={
                                    item.multiOutcomes?.[index]?.state ??
                                    (item.state === 'pending'
                                      ? 'waiting'
                                      : 'not_run')
                                  }
                                  className="space-y-2 border-t pt-3"
                                >
                                  <h3 className="font-semibold">
                                    步骤 {index + 1}：{step.title}
                                  </h3>
                                  {item.result?.kind === 'multi' && (
                                    <p>
                                      {multiStepLabel(
                                        item.multiOutcomes?.[index]?.state ??
                                          (item.state === 'pending'
                                            ? 'waiting'
                                            : 'not_run'),
                                      )}
                                    </p>
                                  )}
                                  {item.multiOutcomes?.[index]?.at && (
                                    <time className="text-xs text-muted-foreground">
                                      {new Date(
                                        item.multiOutcomes[index]!.at!,
                                      ).toLocaleString()}
                                    </time>
                                  )}
                                  {item.multiOutcomes?.[index]?.message && (
                                    <p className="text-muted-foreground">
                                      {item.multiOutcomes[index]!.message}
                                    </p>
                                  )}
                                  <p className="text-xs text-muted-foreground">
                                    依赖：
                                    {step.dependsOn.length
                                      ? step.dependsOn
                                          .map((key) => `步骤 ${key.slice(1)}`)
                                          .join('、')
                                      : '无'}
                                  </p>
                                  <AiMessageLines lines={step.lines} fields />
                                </li>
                              ))}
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
                            <p className="text-muted-foreground">{item.note}</p>
                          )}
                        {item.error && (
                          <p role="alert" className="text-destructive">
                            {item.error}
                          </p>
                        )}
                        {item.result?.kind === 'multi' &&
                          item.state === 'pending' &&
                          (!item.draftVersion || currentDraft(item)) && (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                disabled={
                                  busy ||
                                  !configured ||
                                  Boolean(h.error) ||
                                  (Boolean(item.draftVersion) &&
                                    item.multiPlan?.baseline !==
                                      multiNavigationVersion(
                                        preferences.navigation,
                                      ))
                                }
                                onClick={() => {
                                  composer.current?.focus({
                                    preventScroll: true,
                                  });
                                  void confirmMulti(item.id);
                                }}
                              >
                                {item.draftVersion ? '确认并执行' : '确认执行'}
                              </Button>
                              <Button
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
                            </div>
                          )}
                        {item.result?.kind === 'multi' &&
                          item.state === 'failed' &&
                          saveStatus.state !== 'saved' && (
                            <div className="space-y-2">
                              <p>
                                本页可能保留失败步骤的未保存修改。下方重试只保存本页数据，不会继续此任务；记录保留当时的核验结果。
                              </p>
                              <PreferenceSaveNotice />
                            </div>
                          )}
                        {item.result?.kind === 'plan' &&
                          item.result.plan &&
                          item.state === 'pending' &&
                          (!item.draftVersion || currentDraft(item)) && (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                disabled={
                                  busy ||
                                  stale(item.result.plan) ||
                                  !configured ||
                                  Boolean(h.error)
                                }
                                onClick={() => {
                                  composer.current?.focus({
                                    preventScroll: true,
                                  });
                                  void confirmPlan(item.id);
                                }}
                              >
                                {item.draftVersion ? '确认并执行' : '确认执行'}
                              </Button>
                              <Button
                                type="button"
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
                            </div>
                          )}
                        {item.result?.title === '需要补充信息' &&
                          item.id === turns.at(-1)?.id &&
                          conversation.current.awaitingClarification &&
                          item.state === 'ready' && (
                            <Button
                              type="button"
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
                          )}
                        {item.state === 'unsaved' && <PreferenceSaveNotice />}
                        {item.result && item.result.total > 100 && (
                          <p>
                            仅展示前 100 项，共 {item.result.total}{' '}
                            项。请缩小查询范围。
                          </p>
                        )}
                      </AiPlanDisclosure>
                    </section>
                  </li>
                ))}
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
            className="ai-composer shrink-0 space-y-2 px-4 pt-3 pb-4 sm:px-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!composing.current) void ask();
            }}
          >
            <Label htmlFor="ai-request" className="sr-only">
              管理请求
            </Label>
            <InputGroup className="rounded-2xl bg-muted/20">
              <InputGroupTextarea
                ref={composer}
                id="ai-request"
                value={text}
                maxLength={1000}
                disabled={!service}
                aria-describedby={`${hintId}${text.length >= 900 || inputNotice ? ` ${limitId}` : ''}`}
                rows={2}
                className="min-h-[min(4rem,20dvh)] max-h-[min(8rem,25dvh)] pr-14 [field-sizing:fixed]"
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
                align="inline-end"
                className="absolute right-2 bottom-2 p-0"
                onClick={() => composer.current?.focus({ preventScroll: true })}
              >
                <span className="sr-only">
                  {nativeWriting
                    ? task?.action === 'multi'
                      ? '正在逐项执行与核验'
                      : '正在核对书签结果'
                    : task?.action === 'execute'
                      ? '正在执行…'
                      : busy
                        ? '正在处理…'
                        : 'Shift+Enter 换行'}
                </span>
                {busy ? (
                  <InputGroupButton
                    type="button"
                    size="icon-sm"
                    className="rounded-full"
                    variant="outline"
                    title={
                      nativeWriting
                        ? '正在核验修改结果'
                        : task?.action === 'execute'
                          ? '取消执行'
                          : '停止回复'
                    }
                    disabled={ownKeyMutation(task) || nativeWriting}
                    onClick={(event) => {
                      event.preventDefault();
                      cancel();
                    }}
                    aria-label={
                      nativeWriting
                        ? task?.action === 'multi'
                          ? '正在逐项执行与核验'
                          : '正在核对书签结果'
                        : task?.action === 'execute'
                          ? '取消执行'
                          : '取消请求'
                    }
                  >
                    <Square />
                    <span className="sr-only">
                      {nativeWriting
                        ? '核对中'
                        : task?.action === 'execute'
                          ? '取消执行'
                          : '取消请求'}
                    </span>
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    type="submit"
                    size="icon-sm"
                    className="rounded-full"
                    aria-label={
                      pending && !planMode ? '取消待确认并发送' : '发送请求'
                    }
                    title="发送（Enter）；Shift+Enter 换行"
                    variant="default"
                    disabled={!configured || !text.trim() || Boolean(h.error)}
                  >
                    <ArrowUp />
                    <span className="sr-only">
                      {pending && !planMode ? '取消待确认并发送' : '发送请求'}
                    </span>
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
            <div className="flex items-start gap-3 text-xs text-muted-foreground">
              <p id={hintId} className="min-w-0 flex-1">
                <span className="ai-hint-full">
                  {nativeWriting
                    ? '正在执行并核验结果，请稍候。'
                    : busy
                      ? '正在处理，请稍候。'
                      : pending && !planMode
                        ? '发送新请求将取消待确认计划。'
                        : !configured && service
                          ? '请先配置 API Key。'
                          : '消息发送至 DeepSeek，修改需确认。'}
                </span>
                <span className="ai-hint-compact">
                  {busy ? '处理中…' : '修改需确认'}
                </span>
              </p>
              <Button
                type="button"
                variant="link"
                className="min-h-6 h-auto shrink-0 p-0 text-muted-foreground"
                disabled={busy}
                onClick={openConfig}
              >
                隐私说明
              </Button>
            </div>
            {(text.length >= 900 || inputNotice) && (
              <div id={limitId} className="text-xs text-muted-foreground">
                <span>
                  {text.length}/1000{text.length === 1000 ? ' · 已达上限' : ''}
                </span>
                {inputNotice && <p role="status">{inputNotice}</p>}
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
