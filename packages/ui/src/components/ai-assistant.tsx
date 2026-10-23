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
import { ArrowLeft, ArrowUp, Settings2, Square } from 'lucide-react';
import { SidebarTrigger } from './sidebar';
import {
  aiNavigationVersion,
  previewAiIntent,
  type AiPreview,
  type AiPlan,
  type AiService,
} from '@fff/core/ai';
import { useBookmarks } from '../lib/bookmark-context';
import { bookmarkPlanVersion } from '@fff/core/bookmarks';
import { PreferenceSaveNotice } from './preference-save-notice';
import {
  executeAiPlan,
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

export interface AiAssistantHandle {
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
}
interface Job {
  controller: AbortController;
  action: 'ask' | 'execute' | 'save' | 'delete' | 'test';
  turnId: number | null;
  native: boolean;
}
const ownKeyMutation = (task: Job | null) =>
  task?.action === 'save' || task?.action === 'delete';

export function AiAssistant({
  service,
  active,
  onRequestClose,
  ref,
}: {
  service?: AiService | undefined;
  active: boolean;
  onRequestClose: () => void;
  ref?: Ref<AiAssistantHandle>;
}) {
  const [configured, setConfigured] = useState(false);
  const [view, setView] = useState<'chat' | 'config'>('chat');
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const [configMessage, setConfigMessage] = useState('');
  const [configError, setConfigError] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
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
  }, []);
  const changeJob = useCallback((value: Job | null) => {
    job.current = value;
    setTask(value);
  }, []);
  const cancel = useCallback(
    (note = '') => {
      const running = job.current;
      if (!running || running.native || ownKeyMutation(running)) return;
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
    if (!service) return;
    let mounted = true;
    let version = 0;
    let initial = true;
    const refresh = () => {
      const token = ++version;
      const first = initial;
      initial = false;
      // Native writes must finish verification even if a Key changes elsewhere.
      if (!job.current?.native) {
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
          if (first && !value) setView('config');
        })
        .catch(() => {
          if (mounted && token === version) {
            setConfigured(false);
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
  }, [service, cancel, updateTurns]);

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
        if (job.current === running) setConfigured(value);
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
  async function ask() {
    if (!service || !configured || job.current || !active || view !== 'chat')
      return;
    const instruction = text.trim();
    if (!instruction || instruction.length > 1000) return;
    const id = ++nextId.current;
    const running: Job = {
      controller: new AbortController(),
      action: 'ask',
      turnId: id,
      native: false,
    };
    changeJob(running);
    updateTurns((items) => [
      ...items.map((item) =>
        item.state === 'pending'
          ? {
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
      const intent = await service.interpret(
        instruction,
        running.controller.signal,
      );
      if (job.current !== running) return;
      const latest = current.current;
      if (intent.action.endsWith('bookmark') && !latest.bookmarks.canWrite)
        throw new Error(
          '原生书签写入仅在已授权的浏览器扩展中可用，请先在书签页面授权。',
        );
      const result = previewAiIntent(
        intent,
        latest.preferences.navigation,
        latest.bookmarks.nodes,
        latest.bookmarks.status === 'ready',
      );
      updateTurns((items) =>
        items.map((item) =>
          item.id === id
            ? { ...item, result, state: result.plan ? 'pending' : 'ready' }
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
      item.state !== 'pending' ||
      job.current ||
      handledPlans.current.has(plan) ||
      !configured ||
      !active ||
      view !== 'chat' ||
      stale(plan, current.current)
    )
      return;
    handledPlans.current.add(plan);
    const running: Job = {
      controller: new AbortController(),
      action: 'execute',
      turnId: id,
      native: Boolean(plan.bookmark),
    };
    changeJob(running);
    updateTurns((items) =>
      items.map((entry) =>
        entry.id === id ? { ...entry, state: 'running', error: '' } : entry,
      ),
    );
    try {
      const saved = plan.bookmark
        ? await bookmarks
            .executePlan(plan.bookmark, running.controller.signal)
            .then(() => true)
        : await executeAiPlan(plan, running.controller.signal);
      if (job.current === running)
        updateTurns((items) =>
          items.map((entry) =>
            entry.id === id
              ? { ...entry, state: saved ? 'saved' : 'unsaved' }
              : entry,
          ),
        );
    } catch (cause) {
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
      if (job.current === running) changeJob(null);
    }
  }
  function cancelPlan(id: number) {
    if (job.current) return;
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
  const following = useRef(true);
  const scrollPosition = useRef(0);
  const [away, setAway] = useState(false);
  const titleId = useId();
  const hintId = useId();
  const composing = useRef(false);
  const pending = turns.some((item) => item.state === 'pending');
  const busy = Boolean(task);
  const nativeWriting = Boolean(task?.native);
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
      if (job.current?.native) return false;
      cancel();
      session.current++;
      setKey('');
      setText('');
      updateTurns(() => []);
      setConfigError('');
      setConfigMessage('');
      setView(service && !configured ? 'config' : 'chat');
      following.current = true;
      scrollPosition.current = 0;
      setAway(false);
      return true;
    },
    focusInitial,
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
    node.scrollTop = following.current
      ? node.scrollHeight
      : scrollPosition.current;
  }, [active, view, turns]);
  useEffect(() => {
    if (!active || view !== 'chat') return;
    const resize = new ResizeObserver(() => {
      if (following.current && viewport.current)
        viewport.current.scrollTop = viewport.current.scrollHeight;
      const field = composer.current;
      if (field) {
        field.style.height = 'auto';
        field.style.height = `${field.scrollHeight}px`;
      }
    });
    if (content.current) resize.observe(content.current);
    if (root.current) resize.observe(root.current);
    return () => resize.disconnect();
  }, [active, view]);
  useLayoutEffect(() => {
    if (!active || view !== 'chat' || !composer.current) return;
    composer.current.style.height = 'auto';
    composer.current.style.height = `${composer.current.scrollHeight}px`;
    if (following.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [text, active, view]);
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
      onRequestClose();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, onRequestClose]);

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
    return '查询完成。';
  }
  return (
    <section
      ref={root}
      role="region"
      aria-labelledby={titleId}
      data-ai-assistant=""
      data-configured={configured}
      className="ai-assistant flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="返回搜索"
          disabled={nativeWriting}
          title={
            nativeWriting ? '正在执行原生书签操作，完成后可返回' : '返回搜索'
          }
          onClick={onRequestClose}
        >
          <ArrowLeft />
        </Button>
        <SidebarTrigger aria-label="打开资源导航" className="md:hidden" />
        <h1
          id={titleId}
          tabIndex={-1}
          className="min-w-0 flex-1 text-base font-semibold outline-none"
        >
          AI 管理
        </h1>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={view === 'config' ? '返回对话' : 'API 配置'}
          onClick={() => {
            if (job.current) return;
            if (view === 'chat')
              scrollPosition.current = viewport.current?.scrollTop ?? 0;
            else setKey('');
            setView(view === 'chat' ? 'config' : 'chat');
          }}
        >
          {view === 'config' ? (
            '返回对话'
          ) : (
            <>
              <Settings2 />
              API 配置
            </>
          )}
        </Button>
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
            <div>
              <h2 className="font-semibold">DeepSeek API 配置</h2>
              <p className="mt-2 text-muted-foreground">
                {configured
                  ? '已保存 Key，输入新 Key 可替换。'
                  : '使用你自己的 API Key 开启 AI 管理。'}
              </p>
            </div>
            {!service && (
              <p>Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用助手。</p>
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
              <p className="text-muted-foreground">
                仅保存在当前扩展的本地存储中，不进入备份。保存后不回显密钥。连接测试会向
                DeepSeek 发起一次少量用量的请求。
              </p>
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
            {configStatus && <p>{configStatus}</p>}
            {configError && (
              <p role="alert" className="text-destructive">
                {configError}
              </p>
            )}
          </div>
        </ScrollArea>
      </div>
      <div
        className={view === 'chat' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
        inert={view !== 'chat'}
      >
        <div className="relative flex min-h-0 flex-1 flex-col">
          <ScrollArea
            className="min-h-0 flex-1"
            viewportProps={{
              ref: viewport,
              role: 'region',
              'aria-label': 'AI 对话',
              style: { overflowAnchor: 'none' },
              className:
                'px-4 pt-6 pb-16 sm:px-6 [&>div]:w-full [&>div]:table-fixed',
              onScroll: (event) => {
                const node = event.currentTarget;
                if (!active || view !== 'chat' || !node.clientHeight) return;
                scrollPosition.current = node.scrollTop;
                following.current =
                  node.scrollHeight - node.clientHeight - node.scrollTop <= 48;
                setAway(!following.current);
              },
            }}
          >
            {!turns.length && (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>查询网站、分类和书签，或提出一项管理需求。</p>
                <p>每次修改都会先展示计划，由你确认后执行。</p>
                {!service && (
                  <p role="status">
                    Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用助手。
                  </p>
                )}
              </div>
            )}
            <ol ref={content} className="space-y-7" aria-label="本次会话">
              {turns.map((item) => (
                <li
                  key={item.id}
                  data-ai-turn={item.id}
                  className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]"
                >
                  <div
                    aria-label="用户消息"
                    className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-xl bg-muted/50 px-3 py-2"
                  >
                    <span className="sr-only">你：</span>
                    {item.text}
                  </div>
                  <section
                    aria-label="AI 结果"
                    data-ai-state={item.state}
                    className={
                      item.result?.plan
                        ? 'space-y-3 rounded-xl border p-4'
                        : 'space-y-3'
                    }
                  >
                    <span className="sr-only">助手：</span>
                    {item.result && (
                      <h2 className="font-medium">{item.result.title}</h2>
                    )}
                    <p className="text-muted-foreground">{status(item)}</p>
                    {item.result && (
                      <ul className="space-y-2">
                        {item.result.lines.map((line, index) => (
                          <li key={index}>{line}</li>
                        ))}
                      </ul>
                    )}
                    {item.note && item.state !== 'saved' && (
                      <p className="text-muted-foreground">{item.note}</p>
                    )}
                    {item.error && (
                      <p role="alert" className="text-destructive">
                        {item.error}
                      </p>
                    )}
                    {item.result?.plan && item.state === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          disabled={
                            busy || stale(item.result.plan) || !configured
                          }
                          onClick={() => {
                            composer.current?.focus({ preventScroll: true });
                            void confirmPlan(item.id);
                          }}
                        >
                          确认执行
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            cancelPlan(item.id);
                            composer.current?.focus({ preventScroll: true });
                          }}
                        >
                          取消
                        </Button>
                      </div>
                    )}
                    {item.state === 'unsaved' && <PreferenceSaveNotice />}
                    {item.result && item.result.total > 100 && (
                      <p>
                        仅展示前 100 项，共 {item.result.total}{' '}
                        项。请缩小查询范围。
                      </p>
                    )}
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
              className="absolute right-6 bottom-3"
              onClick={() => {
                following.current = true;
                setAway(false);
                if (viewport.current)
                  viewport.current.scrollTop = viewport.current.scrollHeight;
              }}
            >
              查看最新
            </Button>
          )}
        </div>
        <form
          className="shrink-0 space-y-2 border-t px-4 py-3 sm:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!composing.current) void ask();
          }}
        >
          <Label htmlFor="ai-request" className="sr-only">
            管理请求
          </Label>
          <InputGroup className="rounded-xl">
            <InputGroupTextarea
              ref={composer}
              id="ai-request"
              value={text}
              maxLength={1000}
              disabled={!service}
              aria-describedby={hintId}
              className="min-h-16 max-h-[min(8rem,25dvh)] [field-sizing:fixed]"
              placeholder="提出一项管理需求…"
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
              className="justify-between gap-2"
              onClick={() => composer.current?.focus({ preventScroll: true })}
            >
              <span className="min-w-0 text-xs font-normal [overflow-wrap:anywhere]">
                {nativeWriting
                  ? '正在核对书签结果'
                  : task?.action === 'execute'
                    ? '正在执行…'
                    : busy
                      ? '正在处理…'
                      : 'Shift+Enter 换行'}
              </span>
              {busy ? (
                <InputGroupButton
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={ownKeyMutation(task) || nativeWriting}
                  onClick={(event) => {
                    event.preventDefault();
                    cancel();
                  }}
                  aria-label={
                    nativeWriting
                      ? '正在核对书签结果'
                      : task?.action === 'execute'
                        ? '取消执行'
                        : '取消请求'
                  }
                >
                  <Square />
                  {nativeWriting
                    ? '核对中'
                    : task?.action === 'execute'
                      ? '取消执行'
                      : '取消请求'}
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  size="sm"
                  variant="default"
                  disabled={!configured || !text.trim()}
                >
                  <ArrowUp />
                  {pending ? '取消待确认并发送' : '发送请求'}
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
          <p
            id={hintId}
            className="text-xs font-normal leading-5 text-muted-foreground"
          >
            {pending
              ? '发送新请求将取消上一项待确认计划。'
              : !configured && service
                ? '请通过顶部 API 配置保存 Key。'
                : '仅当前指令发送至 DeepSeek，数据在本地匹配。记录仅留在本次会话。'}
          </p>
        </form>
      </div>
    </section>
  );
}
