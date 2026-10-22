import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useImperativeHandle,
  useId,
  type Ref,
} from 'react';
import { ArrowLeft } from 'lucide-react';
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
import { Textarea } from './textarea';
import { ScrollArea } from './scroll-area';
export interface AiAssistantHandle {
  prepareLeave(): boolean;
  focusInitial(): void;
}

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
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [execution, setExecution] = useState<
    'pending' | 'running' | 'saved' | 'unsaved' | 'failed' | 'cancelled'
  >('pending');
  const handledPlan = useRef<AiPlan | null>(null);
  const [result, setResult] = useState<AiPreview | null>(null);
  const [preferences] = usePreferences();
  const [saveStatus] = usePreferencePersistence();
  const bookmarks = useBookmarks();
  const current = useRef({ preferences, bookmarks });
  useLayoutEffect(() => {
    current.current = { preferences, bookmarks };
  }, [preferences, bookmarks]);
  const job = useRef<AbortController | null>(null);
  const keyMutation = useRef(false);
  const nativeJob = useRef(false);
  const nativeWriting =
    execution === 'running' && Boolean(result?.plan?.bookmark);
  function cancel() {
    if (keyMutation.current) return;
    job.current?.abort();
    job.current = null;
    setBusy(false);
    if (execution === 'running') setExecution('cancelled');
  }
  useEffect(() => {
    if (!service) return;
    let mounted = true;
    let version = 0;
    const refresh = () => {
      const token = ++version;
      // An issued native API write cannot be cancelled by deleting a Key in
      // another tab. Keep its result visible until actual verification finishes.
      if (nativeJob.current) {
        void service
          .configured()
          .then((value) => {
            if (mounted && token === version) setConfigured(value);
          })
          .catch(() => {
            if (mounted) setConfigured(false);
          });
        return;
      }
      if (!keyMutation.current) {
        job.current?.abort();
        job.current = null;
        setBusy(false);
      }
      setResult(null);
      setMessage('');
      void service
        .configured()
        .then((value) => {
          if (mounted && token === version) setConfigured(value);
        })
        .catch(() => {
          if (mounted && token === version) {
            setConfigured(false);
            setError('无法读取本地 API Key，请重试。');
          }
        });
    };
    refresh();
    const stop = service.subscribe(refresh);
    return () => {
      mounted = false;
      stop();
      job.current?.abort();
    };
  }, [service]);

  async function run(action: 'save' | 'delete' | 'test' | 'ask') {
    if (!service || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setError('');
    setMessage('');
    if (action === 'ask') {
      setResult(null);
      setExecution('pending');
    }
    try {
      if (action === 'save' || action === 'delete') {
        keyMutation.current = true;
        setKeyBusy(true);
        // Storage notifications invalidate pending inference in every open tab.
        if (action === 'save') await service.saveKey(key);
        else await service.deleteKey();
        setKey('');
        setConfigured(await service.configured());
        setResult(null);
        setMessage(
          action === 'save'
            ? 'API Key 已保存在本地扩展中。'
            : 'API Key 已删除。',
        );
      } else if (action === 'test') {
        await service.test(controller.signal);
        if (!controller.signal.aborted)
          setMessage('连接成功，结构化响应可用。');
      } else {
        const intent = await service.interpret(text, controller.signal);
        if (!controller.signal.aborted) {
          const latest = current.current;
          if (intent.action.endsWith('bookmark') && !latest.bookmarks.canWrite)
            throw new Error(
              '原生书签写入仅在已授权的浏览器扩展中可用，请先在书签页面授权。',
            );
          setResult(
            previewAiIntent(
              intent,
              latest.preferences.navigation,
              latest.bookmarks.nodes,
              latest.bookmarks.status === 'ready',
            ),
          );
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : '操作失败，请重试。');
    } finally {
      keyMutation.current = false;
      setKeyBusy(false);
      if (job.current === controller) {
        job.current = null;
        setBusy(false);
      }
    }
  }
  const stale = (() => {
    if (!result?.plan) return false;
    const native = result.plan.bookmark;
    if (!native)
      return (
        result.plan.baseNavigation !==
        aiNavigationVersion(preferences.navigation)
      );
    if (bookmarks.status !== 'ready' || !bookmarks.canWrite) return true;
    try {
      return (
        native.baseline !== bookmarkPlanVersion(bookmarks.nodes, native.command)
      );
    } catch {
      return true;
    }
  })();
  async function confirmPlan() {
    const plan = result?.plan;
    if (
      !plan ||
      job.current ||
      handledPlan.current === plan ||
      execution !== 'pending'
    )
      return;
    handledPlan.current = plan;
    nativeJob.current = Boolean(plan.bookmark);
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setExecution('running');
    setError('');
    setMessage('');
    try {
      const saved = plan.bookmark
        ? await bookmarks
            .executePlan(plan.bookmark, controller.signal)
            .then(() => true)
        : await executeAiPlan(plan, controller.signal);
      if (job.current === controller) setExecution(saved ? 'saved' : 'unsaved');
    } catch (cause) {
      if (job.current === controller) {
        setExecution(controller.signal.aborted ? 'cancelled' : 'failed');
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : '操作失败，请重新生成计划。',
          );
      }
    } finally {
      nativeJob.current = false;
      if (job.current === controller) {
        job.current = null;
        setBusy(false);
      }
    }
  }
  function cancelPlan() {
    if (!result?.plan || job.current) return;
    handledPlan.current = result.plan;
    setExecution('cancelled');
  }
  const root = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const composing = useRef(false);
  useImperativeHandle(ref, () => ({
    prepareLeave() {
      // The ref closes the gap before React publishes the running state.
      if (nativeJob.current) return false;
      cancel();
      setKey('');
      setText('');
      setResult(null);
      setError('');
      setMessage('');
      return true;
    },
    focusInitial() {
      const field = root.current?.querySelector<
        HTMLInputElement | HTMLTextAreaElement
      >(!service ? 'h1' : configured ? '#ai-request' : '#deepseek-key');
      if (field && !field.disabled) field.focus({ preventScroll: true });
      else
        root.current
          ?.querySelector<HTMLElement>('h1')
          ?.focus({ preventScroll: true });
    },
  }));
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
  return (
    <section
      ref={root}
      role="region"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      data-ai-assistant=""
      className="ai-assistant flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      onCompositionStartCapture={() => {
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        composing.current = false;
      }}
    >
      <header className="relative shrink-0 border-b p-6 pr-12">
        <div className="flex items-center gap-3">
          <SidebarTrigger aria-label="打开资源导航" className="md:hidden" />
          <h1
            id={titleId}
            tabIndex={-1}
            className="text-lg font-semibold outline-none"
          >
            DeepSeek AI 助手
          </h1>
        </div>
        <p
          id={descriptionId}
          className="mt-2 text-sm font-normal text-muted-foreground"
        >
          查询导航数据，预览并确认网站、分类和单条原生书签操作。每次修改都需你确认。
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-4 right-3"
          aria-label="返回搜索"
          title={
            nativeWriting ? '正在执行原生书签操作，完成后可返回' : '返回搜索'
          }
          disabled={nativeWriting}
          onClick={onRequestClose}
        >
          <ArrowLeft />
        </Button>
      </header>
      <ScrollArea
        className="min-h-0 flex-1"
        viewportProps={{
          className: 'p-6 [&>div]:w-full [&>div]:table-fixed',
          role: 'region',
          'aria-label': 'AI 助手内容',
        }}
      >
        <div className="space-y-6">
          <p className="text-sm leading-6 text-muted-foreground">
            发送后，当前指令会发送至
            DeepSeek。网站、分类和书签内容在本地匹配，不上传数据集合或对话历史。
          </p>
          {!service && (
            <p role="status" className="text-sm text-muted-foreground">
              Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用助手。
            </p>
          )}
          <details className="space-y-4" open={!configured}>
            <summary className="cursor-pointer text-sm font-medium">
              API 配置 · {configured ? '已保存 Key' : '未配置'}
            </summary>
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
                onChange={(e) => setKey(e.target.value)}
              />
              <p className="text-sm text-muted-foreground">
                仅保存在当前扩展的本地存储中，不进入备份。保存后不回显密钥。连接测试会向
                DeepSeek 发起一次少量用量的请求。
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={!service || busy || !key.trim()}
                  onClick={() => void run('save')}
                >
                  保存 Key
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!configured || busy}
                  onClick={() => void run('test')}
                >
                  测试连接
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!configured || busy}
                  onClick={() => void run('delete')}
                >
                  删除 Key
                </Button>
              </div>
            </div>
          </details>
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {result && (
            <section
              aria-label="AI 结果"
              className="space-y-3 rounded-xl border p-4 text-sm"
            >
              <h2 className="font-medium">{result.title}</h2>
              {result.kind === 'plan' && (
                <p className="text-muted-foreground">
                  {execution === 'saved'
                    ? '执行成功，修改已保存。'
                    : execution === 'unsaved'
                      ? saveStatus.state === 'saved'
                        ? '修改已通过重试保存；此计划已处理，请勿重复执行。'
                        : '保存失败：修改已应用到本页但尚未保存，请处理未保存提示，勿重复执行。'
                      : execution === 'failed'
                        ? '执行失败，请检查当前数据后重新生成计划。'
                        : execution === 'cancelled'
                          ? '已取消，未修改数据。'
                          : execution === 'running'
                            ? '正在执行，请勿重复提交。'
                            : stale
                              ? '数据已变化，计划已过期，请重新生成。'
                              : '执行状态：尚未执行 · 待确认。请核对目标和修改内容。'}
                </p>
              )}
              <ul className="space-y-2 break-words">
                {result.lines.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
              {result.plan && execution === 'pending' && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={busy || stale || !configured}
                    onClick={() => void confirmPlan()}
                  >
                    确认执行
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={cancelPlan}
                  >
                    取消
                  </Button>
                </div>
              )}
              {execution === 'unsaved' && <PreferenceSaveNotice />}
              {result.total > 100 && (
                <p>仅展示前 100 项，共 {result.total} 项。请缩小查询范围。</p>
              )}
            </section>
          )}
        </div>
      </ScrollArea>
      <form
        className="shrink-0 space-y-3 border-t p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void run('ask');
        }}
      >
        <Label htmlFor="ai-request">管理请求</Label>
        <Textarea
          id="ai-request"
          value={text}
          maxLength={1000}
          disabled={!service || busy}
          className="max-h-28 resize-none"
          placeholder="例如：GitHub 在哪个分类？或：新建开发工具分类。"
          onChange={(e) => {
            setText(e.target.value);
            if (result?.plan && execution === 'pending') {
              cancelPlan();
              setMessage('请求已修改，请重新发送生成计划。');
            }
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <span
            role="status"
            aria-live="polite"
            className="text-sm text-muted-foreground"
          >
            {execution === 'running'
              ? '正在执行…'
              : busy
                ? '正在处理…'
                : '仅当前请求，不保留聊天记录'}
          </span>
          {busy ? (
            <Button
              type="button"
              variant="outline"
              disabled={keyBusy || nativeWriting}
              onClick={(event) => {
                // The following render replaces this control with a submit
                // button. Suppress the click's native form default as well.
                event.preventDefault();
                cancel();
              }}
            >
              {nativeWriting
                ? '正在核对书签结果'
                : execution === 'running'
                  ? '取消执行'
                  : '取消请求'}
            </Button>
          ) : (
            <Button type="submit" disabled={!configured || !text.trim()}>
              发送请求
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
