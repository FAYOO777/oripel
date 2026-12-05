import { useEffect, useRef, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import {
  BackupRestoreError,
  exportBackup,
  inspectBackup,
  restoreBackup,
  type BackupSummary,
} from '@oripel/core/backup';
import {
  readPreferenceBackupState,
  refreshPreferences,
} from '../lib/use-preferences';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';
import { Button } from './button';
import { ScrollArea } from './scroll-area';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';

function capacity(bytes: number, language: string) {
  if (bytes < 1024) return `${bytes} B`;
  const unit = bytes < 1024 * 1024 ? 'KiB' : 'MiB';
  const amount = bytes / (unit === 'KiB' ? 1024 : 1024 * 1024);
  return `${amount.toLocaleString(language, { maximumFractionDigits: 2 })} ${unit}`;
}

type BackupJob =
  { type: 'exporting' } | { type: 'checking' | 'restoring'; file: File };

const restoreErrors = {
  busy: 'data.restoreBusy',
  database: 'data.restoreDatabaseError',
  preferences: 'data.restorePreferencesError',
  rollback: 'data.restoreRollbackError',
} as const;

export function DataManagement() {
  const { t, language } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const job = useRef<AbortController | null>(null);
  const download = useRef<{
    url: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [busy, setBusy] = useState<BackupJob['type'] | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ bytes: number } | 'restored' | null>(
    null,
  );
  const [checked, setChecked] = useState<{
    file: File;
    summary: BackupSummary;
  } | null>(null);
  const summary = checked?.summary;
  const restoring = busy === 'restoring';
  useEffect(
    () => () => {
      job.current?.abort();
      if (download.current) {
        clearTimeout(download.current.timer);
        URL.revokeObjectURL(download.current.url);
      }
    },
    [],
  );

  async function run(operation: BackupJob) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(operation.type);
    setError('');
    setResult(null);
    try {
      if (operation.type === 'checking') {
        const { file } = operation;
        const summary = await inspectBackup(file, controller.signal);
        if (!controller.signal.aborted) setChecked({ file, summary });
      } else if (operation.type === 'restoring') {
        await restoreBackup(
          operation.file,
          { readState: readPreferenceBackupState },
          controller.signal,
        );
        refreshPreferences();
        if (!controller.signal.aborted) {
          setChecked(null);
          setResult('restored');
        }
      } else {
        const result = await exportBackup(
          readPreferenceBackupState,
          controller.signal,
        );
        controller.signal.throwIfAborted();
        if (download.current) {
          clearTimeout(download.current.timer);
          URL.revokeObjectURL(download.current.url);
        }
        const url = URL.createObjectURL(result.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = result.filename;
        document.body.append(link);
        link.click();
        link.remove();
        // Retain long enough for Firefox's asynchronous download handoff.
        download.current = {
          url,
          timer: setTimeout(() => {
            URL.revokeObjectURL(url);
            download.current = null;
          }, 60_000),
        };
        setResult({ bytes: result.blob.size });
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          localizedError(
            cause,
            language,
            t(
              cause instanceof BackupRestoreError
                ? restoreErrors[cause.code]
                : 'data.failed',
            ),
          ),
        );
    } finally {
      if (!controller.signal.aborted) setBusy(null);
      if (job.current === controller) job.current = null;
    }
  }
  function closeSummary() {
    setChecked(null);
    setError('');
  }

  return (
    <ScrollArea
      className="min-h-0 flex-1"
      viewportProps={{
        className: 'settings-appearance-controls',
        role: 'region',
        'aria-label': t('data.aria'),
      }}
    >
      <section
        className="w-full max-w-[50rem] space-y-6"
        aria-labelledby="data-management-title"
      >
        <div className="settings-section-head">
          <h2 id="data-management-title" className="type-section-title">
            {t('data.title')}
          </h2>
          <p className="type-body text-muted-foreground">
            {t('data.description')}
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="type-label">{t('data.fullBackup')}</p>
              <p className="type-meta text-muted-foreground">
                {t('data.fullBackupDescription')}
              </p>
            </div>
            <Button
              size="sm"
              disabled={!!busy}
              onClick={() => void run({ type: 'exporting' })}
            >
              <Download />
              {t('data.exportBackup')}
            </Button>
          </div>
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="type-label">{t('data.inspectTitle')}</p>
              <p className="type-meta text-muted-foreground">
                {t('data.inspectDescription')}
              </p>
            </div>
            <Button
              ref={chooseButton}
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => input.current?.click()}
            >
              <FileCheck2 />
              {t('data.inspect')}
            </Button>
            <input
              ref={input}
              type="file"
              accept=".oripelbackup,application/zip"
              className="hidden"
              aria-label={t('data.chooseFile')}
              disabled={!!busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void run({ type: 'checking', file });
              }}
            />
          </div>
        </div>
        <p className="type-meta text-muted-foreground">
          {t('data.bookmarksExcluded')}
        </p>
        <p
          role="status"
          aria-live="polite"
          className="text-sm leading-6 text-muted-foreground"
        >
          {busy && !restoring
            ? t(busy === 'checking' ? 'data.checking' : 'data.exporting')
            : result === 'restored'
              ? t('data.restored')
              : result &&
                t('data.exported', { size: capacity(result.bytes, language) })}
        </p>
        {error && !checked && (
          <p role="alert" className="text-sm leading-6 text-destructive">
            {error}
          </p>
        )}
      </section>
      <Dialog
        open={!!checked}
        onOpenChange={(open) => {
          if (!open && !job.current) closeSummary();
        }}
      >
        <DialogContent
          className="flex max-h-[85dvh] flex-col"
          showCloseButton={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButton.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            chooseButton.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('data.inspectPassed')}</DialogTitle>
            <DialogDescription>
              {t('data.inspectDescriptionDetail')}
            </DialogDescription>
          </DialogHeader>
          {summary && (
            <ScrollArea
              className="min-h-0 flex-1"
              viewportProps={{ className: 'pr-6' }}
            >
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
                {[
                  [
                    t('data.exportedAt'),
                    new Date(summary.createdAt).toLocaleString(language),
                  ],
                  [t('data.backupVersion'), String(summary.formatVersion)],
                  [
                    t('data.categories'),
                    t('data.countItems', { count: summary.categories }),
                  ],
                  [
                    t('data.websites'),
                    t('data.countItems', { count: summary.websites }),
                  ],
                  [
                    t('data.wallpapers'),
                    t('data.sizeWithCount', {
                      count: t('data.countImages', {
                        count: summary.wallpapers,
                      }),
                      size: capacity(summary.wallpaperBytes, language),
                    }),
                  ],
                  [
                    t('data.logos'),
                    t('data.sizeWithCount', {
                      count: t('data.countItems', { count: summary.logos }),
                      size: capacity(summary.logoBytes, language),
                    }),
                  ],
                  [
                    t('data.resourceBytes'),
                    capacity(summary.resourceBytes, language),
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                  </div>
                ))}
              </dl>
              {summary.warnings.length > 0 && (
                <div className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {summary.warnings.map((warning) => (
                    <p key={warning}>
                      {language === 'en' ? t('data.legacyWarning') : warning}
                    </p>
                  ))}
                </div>
              )}
            </ScrollArea>
          )}
          <p className="type-meta text-muted-foreground">
            {t('data.restoreScope')}
          </p>
          {restoring && (
            <p role="status" className="type-meta text-muted-foreground">
              {t('data.restoring')}
            </p>
          )}
          {checked && error && (
            <p role="alert" className="type-meta text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              ref={closeButton}
              variant="outline"
              disabled={restoring}
              onClick={closeSummary}
            >
              {t('data.close')}
            </Button>
            <Button
              variant="destructive"
              disabled={restoring}
              onClick={() => {
                if (checked)
                  void run({ type: 'restoring', file: checked.file });
              }}
            >
              {t('data.restore')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollArea>
  );
}
