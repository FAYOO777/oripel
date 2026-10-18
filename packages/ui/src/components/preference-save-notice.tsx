import { CircleAlert } from 'lucide-react';
import { usePreferencePersistence } from '../lib/use-preferences';
import { cn } from '../lib/utils';
import { Button } from './button';

export function PreferenceSaveNotice({ className }: { className?: string }) {
  const [status, retry] = usePreferencePersistence();
  if (status.state === 'saved') return null;
  const issue = status.readError ?? status.protectionError ?? status.writeError;
  const details =
    issue?.kind === 'quota'
      ? '浏览器存储空间不足。'
      : issue?.kind === 'security'
        ? '浏览器阻止了本地存储访问。'
        : issue?.kind === 'unsupported-version'
          ? '偏好数据来自不兼容的版本，已阻止覆盖。'
          : issue?.kind === 'invalid-data'
            ? '偏好数据无法识别，已保留原始记录。'
            : issue
              ? '本地存储暂时不可用。'
              : '';
  return (
    <div
      className={cn('persistence-notice', className)}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="preference-save-notice"
      data-save-state={status.state}
      data-error-operation={issue?.operation}
    >
      <CircleAlert
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          {status.hasUnsavedChanges
            ? '部分修改尚未保存，刷新页面后可能丢失。'
            : status.readError
              ? '暂时无法读取偏好设置，当前页面仍可使用。'
              : '暂时无法保存偏好设置，当前页面仍可使用。'}
        </p>
        {details && (
          <p className="mt-1 text-xs text-muted-foreground">
            {issue?.operation === 'read'
              ? '读取失败：'
              : issue?.operation === 'migration'
                ? '迁移保存失败：'
                : ''}
            {details}
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0"
        onMouseDown={(event) => event.preventDefault()}
        onClick={retry}
      >
        {status.hasUnsavedChanges ? '重试保存' : '重试'}
      </Button>
    </div>
  );
}
