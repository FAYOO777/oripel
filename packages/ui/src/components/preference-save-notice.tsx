import { CircleAlert } from 'lucide-react';
import { usePreferencePersistence } from '../lib/use-preferences';
import { cn } from '../lib/utils';
import { useI18n } from '../lib/use-i18n';
import { Button } from './button';

export function PreferenceSaveNotice({ className }: { className?: string }) {
  const { t } = useI18n();
  const [status, retry] = usePreferencePersistence();
  if (status.state === 'saved') return null;
  const issue = status.readError ?? status.protectionError ?? status.writeError;
  const details =
    issue?.kind === 'quota'
      ? t('notice.quota')
      : issue?.kind === 'security'
        ? t('notice.security')
        : issue?.kind === 'unsupported-version'
          ? t('notice.unsupported')
          : issue?.kind === 'invalid-data'
            ? t('notice.invalid')
            : issue
              ? t('notice.unavailable')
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
            ? t('notice.unsaved')
            : status.readError
              ? t('notice.readFailed')
              : t('notice.writeFailed')}
        </p>
        {details && (
          <p className="mt-1 text-xs text-muted-foreground">
            {issue?.operation === 'read'
              ? t('notice.readError')
              : issue?.operation === 'migration'
                ? t('notice.migrationError')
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
        {status.hasUnsavedChanges ? t('notice.retrySave') : t('notice.retry')}
      </Button>
    </div>
  );
}
