import { useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MoreHorizontal,
  Square,
} from 'lucide-react';
import {
  AI_REQUEST_OPTIONS,
  type AiConnectionTestResult,
  type AiService,
} from '@oripel/core/ai';
import type { AiConfiguration } from '../lib/use-ai-configuration';
import {
  AI_HISTORY_EXECUTION_LOCK,
  type useAiHistory,
} from '../lib/use-ai-history';
import { usePreferences } from '../lib/use-preferences';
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
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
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

const keyStatus: Record<AiConfiguration['status'], string> = {
  loading: '正在读取本地 API Key…',
  configured: 'DeepSeek · 已保存 Key',
  unconfigured: '尚未保存 Key。',
  error: '无法读取本地 API Key，请重新打开新标签页重试。',
  unavailable: 'Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用 Pel。',
};

export function AiSettings({
  service,
  history,
  configuration,
  visible,
}: {
  service: AiService | undefined;
  history: ReturnType<typeof useAiHistory>;
  configuration: AiConfiguration;
  visible: boolean;
}) {
  const [preferences, updatePreferences] = usePreferences();
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearFeedback, setClearFeedback] = useState<Feedback | null>(null);
  const sessionCount = history.data?.sessions.length;
  const [key, setKey] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [mutation, setMutation] = useState<'save' | 'delete' | null>(null);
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
  const showForm =
    configuration.status === 'unconfigured' || (configured && replacing);
  const busy = Boolean(mutation) || testing;

  const [scope, setScope] = useState({
    visible,
    service,
    revision: configuration.revision,
  });
  if (
    scope.visible !== visible ||
    scope.service !== service ||
    scope.revision !== configuration.revision
  ) {
    setScope({ visible, service, revision: configuration.revision });
    setTestResult(null);
    setTesting(false);
    if (
      !visible ||
      scope.service !== service ||
      scope.revision !== configuration.revision
    ) {
      setKey('');
      setReplacing(false);
      setKeyError('');
      if (!visible) setClearOpen(false);
    }
  }

  useLayoutEffect(() => {
    if (!visible) restoreFocus.current = null;
    return () => {
      activeTest.current?.abort();
      activeTest.current = null;
    };
  }, [configuration.revision, visible, service]);

  useLayoutEffect(() => {
    const request = restoreFocus.current;
    if (!visible || busy || !request) return;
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
    action: 'save' | 'delete',
    from: HTMLElement | null,
  ) {
    if (!service || changingKey.current || activeTest.current || !visible)
      return;
    const focus: FocusRequest = {
      from,
      to: action === 'save' ? 'replace' : 'input',
    };
    restoreFocus.current = focus;
    changingKey.current = true;
    setMutation(action);
    setKeyError('');
    try {
      if (action === 'save') await service.saveKey(key);
      else await service.deleteKey();
      setKey('');
      setReplacing(false);
      setTestResult(null);
    } catch (cause) {
      focus.to = action === 'save' ? 'input' : 'more';
      setKeyError(
        cause instanceof Error ? cause.message : '操作失败，请重试。',
      );
    } finally {
      changingKey.current = false;
      setMutation(null);
    }
  }

  async function testConnection(from: HTMLButtonElement) {
    if (
      !service ||
      !configured ||
      changingKey.current ||
      activeTest.current ||
      !visible
    )
      return;
    const controller = new AbortController();
    activeTest.current = controller;
    restoreFocus.current = { from, to: 'test' };
    setTesting(true);
    setTestResult(null);
    try {
      const details = await service.test(controller.signal);
      if (activeTest.current === controller)
        setTestResult({
          message: '连接成功，结构化响应可用。',
          details,
        });
    } catch (cause) {
      if (activeTest.current === controller)
        setTestResult({
          message:
            cause instanceof Error ? cause.message : '连接测试失败，请重试。',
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
    setTestResult({ message: '连接测试已取消。' });
  }

  async function clearSessions() {
    if (clearing) return;
    setClearing(true);
    setClearFeedback(null);
    try {
      if (!navigator.locks) throw new Error('当前环境不支持安全清空。');
      const removed = await navigator.locks.request(
        AI_HISTORY_EXECUTION_LOCK,
        { ifAvailable: true },
        (lock) => {
          if (!lock)
            throw new Error('有 Pel 操作正在执行或等待核验，请完成后再清空。');
          return history.remove(null);
        },
      );
      setClearFeedback(
        removed
          ? { message: '已清空本地会话。' }
          : { message: '未能清空本地会话，请重试。', failed: true },
      );
    } catch (cause) {
      setClearFeedback({
        failed: true,
        message:
          cause instanceof Error ? cause.message : '未能清空本地会话，请重试。',
      });
    } finally {
      setClearOpen(false);
      setClearing(false);
    }
  }

  const details = testResult?.details;
  const statusDotClass =
    configuration.status === 'configured'
      ? 'bg-status-success'
      : configuration.status === 'error'
        ? 'bg-destructive'
        : 'bg-muted-foreground/45';
  const statusBadgeText: Record<AiConfiguration['status'], string> = {
    loading: '读取中',
    configured: '已就绪',
    unconfigured: '未配置',
    error: '读取异常',
    unavailable: '仅扩展可用',
  };
  return (
    <div className="space-y-7">
      <section aria-labelledby="ai-service-title">
        <div className="settings-section-head">
          <h2 id="ai-service-title" className="type-section-title">
            服务连接
          </h2>
        </div>
        <div className="settings-group" data-ai-service-card="">
          <div className="settings-group-row space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`size-2 shrink-0 rounded-full ${statusDotClass}`}
                  />
                  <p id="ai-key-status" role="status" className="type-label">
                    {keyStatus[configuration.status]}
                  </p>
                  <span className="rounded-full border border-border/80 bg-background/60 px-2 py-0.5 type-meta text-muted-foreground">
                    {statusBadgeText[configuration.status]}
                  </span>
                </div>
                {configured && (
                  <p
                    id="ai-test-usage"
                    className="type-meta text-muted-foreground"
                  >
                    测试使用已保存的 Key 向 DeepSeek
                    发送一次请求，会产生少量用量。
                  </p>
                )}
              </div>
              {configured && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    ref={testButton}
                    aria-label="测试连接"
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
                    {testing ? '测试中…' : '测试连接'}
                  </Button>
                  {testing && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(event) => cancelTest(event.currentTarget)}
                    >
                      取消请求
                    </Button>
                  )}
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
                    更换 Key
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        ref={moreButton}
                        size="icon-sm"
                        variant="ghost"
                        aria-label="更多连接选项"
                        disabled={busy}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          void updateKey('delete', moreButton.current)
                        }
                      >
                        删除 Key
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
            {configured && (testing || testResult) && (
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
                  <p>{testing ? '正在测试连接…' : testResult?.message}</p>
                  {details && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-meta text-muted-foreground">
                      {details.responseModel && (
                        <span className="[overflow-wrap:anywhere]">
                          本次响应模型：{details.responseModel}
                        </span>
                      )}
                      {details.durationMs !== undefined && (
                        <span className="tabular-nums">
                          测试耗时：{details.durationMs} ms
                        </span>
                      )}
                      {details.inputTokens !== undefined && (
                        <span className="tabular-nums">
                          输入 token：{details.inputTokens}
                        </span>
                      )}
                      {details.outputTokens !== undefined && (
                        <span className="tabular-nums">
                          输出 token：{details.outputTokens}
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
                <Label htmlFor="deepseek-key">DeepSeek API Key</Label>
                <Input
                  ref={keyInput}
                  id="deepseek-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={
                    keyError ? 'ai-key-status ai-key-feedback' : 'ai-key-status'
                  }
                  aria-invalid={Boolean(keyError)}
                  value={key}
                  maxLength={256}
                  disabled={Boolean(mutation)}
                  placeholder={
                    replacing ? '输入新 Key 以替换' : '输入你的 API Key'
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
                          ? '正在保存 Key…'
                          : '正在删除 Key…'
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
                  {mutation === 'save' ? '保存中…' : '保存 Key'}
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
                    取消更换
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
                      ? '正在保存 Key…'
                      : '正在删除 Key…'
                    : keyError}
                </span>
              </p>
            </div>
          )}
        </div>
      </section>
      <section aria-labelledby="ai-model-title">
        <div className="settings-section-head">
          <h2 id="ai-model-title" className="type-section-title">
            模型与行为
          </h2>
        </div>
        <div className="settings-group">
          <dl className="divide-y divide-border type-body">
            <div className="settings-group-row flex flex-wrap items-center justify-between gap-x-4">
              <dt className="type-label text-muted-foreground">当前请求模型</dt>
              <dd className="rounded-md border border-border/80 bg-background/60 px-2 py-0.5 font-mono text-xs text-foreground">
                {AI_REQUEST_OPTIONS.model}
              </dd>
            </div>
            <div className="settings-group-row flex flex-wrap items-center justify-between gap-x-4">
              <dt className="type-label text-muted-foreground">深度思考</dt>
              <dd className="type-label">
                {AI_REQUEST_OPTIONS.thinking.type === 'disabled'
                  ? '关闭'
                  : '开启'}
              </dd>
            </div>
          </dl>
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4 border-t border-border">
            <div className="min-w-0 space-y-0.5">
              <p id="ai-default-mode-label" className="type-label">
                新会话默认模式
              </p>
              <p className="type-meta text-muted-foreground">
                Plan 对话用于多轮讨论和调整草案，独立于模型的深度思考设置。
              </p>
            </div>
            <div className="w-full max-w-[14rem] shrink-0">
              <ToggleGroup
                type="single"
                value={preferences.aiDefaultMode ?? 'plan'}
                aria-labelledby="ai-default-mode-label"
                className="appearance-segments"
                onValueChange={(value) => {
                  if (value === 'plan' || value === 'single')
                    updatePreferences({ aiDefaultMode: value });
                }}
              >
                <ToggleGroupItem value="plan">Plan 对话</ToggleGroupItem>
                <ToggleGroupItem value="single">单次操作</ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
        </div>
      </section>
      <section aria-labelledby="ai-privacy-title">
        <div className="settings-section-head">
          <h2 id="ai-privacy-title" className="type-section-title">
            数据与隐私
          </h2>
        </div>
        <div className="settings-group">
          {history.enabled && (
            <div className="settings-group-row space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p role="status" className="type-body text-muted-foreground">
                  {sessionCount === undefined
                    ? history.error || '正在读取本地会话…'
                    : `本机会话：${sessionCount} 条`}
                </p>
                <Dialog
                  open={visible && clearOpen}
                  onOpenChange={(open) => {
                    if (!clearing) setClearOpen(open);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={
                        clearing ||
                        history.saving ||
                        (!sessionCount && !history.error)
                      }
                    >
                      清空全部会话
                    </Button>
                  </DialogTrigger>
                  <DialogContent showCloseButton={false}>
                    <DialogTitle>清空全部会话</DialogTitle>
                    <DialogDescription>
                      此操作将删除本机的全部 Pel 会话记录，无法撤销。
                    </DialogDescription>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline" disabled={clearing}>
                          取消
                        </Button>
                      </DialogClose>
                      <Button
                        variant="destructive"
                        disabled={clearing}
                        onClick={() => void clearSessions()}
                      >
                        {clearing ? '正在清空…' : '确认清空'}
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
                  Key 和会话记录保存在本机。请求会发送给
                  DeepSeek，修改需要你确认。
                </p>
                <CollapsibleTrigger asChild>
                  <Button variant="outline" size="sm" className="group/details">
                    <span>查看详情</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]/details:rotate-180 motion-reduce:transition-none"
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="mt-3 space-y-2 border-t border-border/70 pt-3 type-meta text-muted-foreground">
                <p>Key 不回填，也不进入备份、同步、日志或会话。</p>
                <p>
                  指代或补充时仅发送最多 4 KiB 的必要类型或待补充指令摘要。 Plan
                  对话使用最多 8 KiB
                  的当前草案、最近两轮摘要及明确查询的必要结果（至多 10
                  行），不发送完整历史或数据树。
                </p>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>
      </section>
    </div>
  );
}
