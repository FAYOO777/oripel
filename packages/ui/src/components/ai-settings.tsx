import { useLayoutEffect, useRef, useState } from 'react';
import type { AiService } from '@fff/core/ai';
import type { AiConfiguration } from '../lib/use-ai-configuration';
import { Button } from './button';
import { Input } from './input';
import { Label } from './label';

type Feedback = {
  message: string;
  failed?: boolean;
};

const keyStatus: Record<AiConfiguration['status'], string> = {
  loading: '正在读取本地 API Key…',
  configured: '已保存 Key，输入新 Key 可替换。',
  unconfigured: '尚未保存 Key。',
  error: '无法读取本地 API Key，请重新打开新标签页重试。',
  unavailable: 'Web 仅作开发预览。请在浏览器扩展中配置 API Key 并使用助手。',
};

export function AiSettings({
  service,
  configuration,
  visible,
}: {
  service: AiService | undefined;
  configuration: AiConfiguration;
  visible: boolean;
}) {
  const [key, setKey] = useState('');
  const [mutation, setMutation] = useState<'save' | 'delete' | null>(null);
  const [keyError, setKeyError] = useState('');
  const [testResult, setTestResult] = useState<Feedback | null>(null);
  const [testing, setTesting] = useState(false);
  const activeTest = useRef<AbortController | null>(null);
  const changingKey = useRef(false);
  const keyInput = useRef<HTMLInputElement>(null);
  const testButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLButtonElement | null>(null);
  const testFeedback = useRef<HTMLParagraphElement>(null);
  const configured = configuration.status === 'configured';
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
    if (!visible || scope.service !== service) {
      setKey('');
      setKeyError('');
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
    if (!visible || busy) return;
    const target = restoreFocus.current;
    restoreFocus.current = null;
    if (
      !target ||
      (document.activeElement !== document.body &&
        document.activeElement !== target)
    )
      return;
    if (target.disabled) keyInput.current?.focus();
    else target.focus({ preventScroll: true });
    if (target === testButton.current && testResult)
      testFeedback.current?.scrollIntoView({ block: 'nearest' });
  }, [busy, visible, testResult]);

  async function updateKey(
    action: 'save' | 'delete',
    trigger: HTMLButtonElement,
  ) {
    if (!service || changingKey.current || activeTest.current || !visible)
      return;
    changingKey.current = true;
    restoreFocus.current = trigger;
    setMutation(action);
    setKeyError('');
    try {
      if (action === 'save') await service.saveKey(key);
      else await service.deleteKey();
      setKey('');
    } catch (cause) {
      setKeyError(
        cause instanceof Error ? cause.message : '操作失败，请重试。',
      );
    } finally {
      changingKey.current = false;
      setMutation(null);
    }
  }

  async function testConnection() {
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
    restoreFocus.current = testButton.current;
    setTesting(true);
    setTestResult(null);
    try {
      await service.test(controller.signal);
      if (activeTest.current === controller)
        setTestResult({ message: '连接成功，结构化响应可用。' });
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

  function cancelTest() {
    activeTest.current?.abort();
    activeTest.current = null;
    setTesting(false);
    setTestResult({ message: '连接测试已取消。' });
    // The cancel button is removed while the test button becomes enabled again.
    if (document.activeElement instanceof HTMLButtonElement)
      document.activeElement.blur();
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h2 className="type-section-title">DeepSeek API Key</h2>
        <p
          id="ai-key-status"
          role="status"
          className="type-body text-muted-foreground"
        >
          {keyStatus[configuration.status]}
        </p>
        <Label htmlFor="deepseek-key" className="sr-only">
          DeepSeek API Key
        </Label>
        <Input
          ref={keyInput}
          className="max-w-xl"
          id="deepseek-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="ai-key-status"
          value={key}
          maxLength={256}
          disabled={!service || Boolean(mutation)}
          placeholder={configured ? '输入新 Key 以替换' : '输入你的 API Key'}
          onChange={(event) => setKey(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!service || busy || !key.trim()}
            onClick={(event) => void updateKey('save', event.currentTarget)}
          >
            保存 Key
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!configured || busy}
            onClick={(event) => void updateKey('delete', event.currentTarget)}
          >
            删除 Key
          </Button>
        </div>
        <p
          role={keyError ? 'alert' : 'status'}
          className={
            keyError
              ? 'type-body text-destructive'
              : 'type-body text-muted-foreground'
          }
        >
          {mutation
            ? mutation === 'save'
              ? '正在保存 Key…'
              : '正在删除 Key…'
            : keyError}
        </p>
      </div>
      <div className="space-y-3">
        <h2 className="type-section-title">连接测试</h2>
        <p className="type-body text-muted-foreground">
          使用已保存的 Key 向 DeepSeek 发送一次请求，会产生少量用量。
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!configured || busy}
            ref={testButton}
            onClick={() => void testConnection()}
          >
            测试连接
          </Button>
          {testing && (
            <Button size="sm" variant="ghost" onClick={cancelTest}>
              取消请求
            </Button>
          )}
        </div>
        <p
          ref={testFeedback}
          role={testResult?.failed ? 'alert' : 'status'}
          className={
            testResult?.failed
              ? 'type-body text-destructive'
              : 'type-body text-muted-foreground'
          }
        >
          {testing ? '正在测试连接…' : testResult?.message}
        </p>
      </div>
      <div className="space-y-3">
        <h2 className="type-section-title">数据与隐私</h2>
        <p className="max-w-xl type-body text-muted-foreground">
          Key 仅保存在本机扩展中，不回填，也不进入备份、同步、日志或会话。
        </p>
        <p className="max-w-xl type-body text-muted-foreground">
          AI 请求会发送至 DeepSeek，修改需确认。指代或补充时仅发送最多 4 KiB
          的必要类型或待补充指令摘要。Plan 对话使用最多 8 KiB
          的当前草案、最近两轮摘要及明确查询的必要结果（至多 10
          行），不发送完整历史或数据树。
        </p>
      </div>
    </div>
  );
}
