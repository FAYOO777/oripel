import { useEffect, useRef, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import {
  exportBackup,
  inspectBackup,
  type BackupSummary,
} from '@oripel/core/backup';
import { readPreferenceBackupState } from '../lib/use-preferences';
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
export function DataManagement() {
  const { t, language } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const download = useRef<{
    url: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [summary, setSummary] = useState<BackupSummary | null>(null);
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

  async function run(file?: File) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(file ? t('data.checking') : t('data.exporting'));
    setError('');
    setMessage('');
    try {
      if (file) {
        const result = await inspectBackup(file, controller.signal);
        if (!controller.signal.aborted) setSummary(result);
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
        setMessage(
          t('data.exported', { size: capacity(result.blob.size, language) }),
        );
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(localizedError(cause, language, t('data.failed')));
    } finally {
      if (!controller.signal.aborted) setBusy('');
      if (job.current === controller) job.current = null;
    }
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
            <Button size="sm" disabled={!!busy} onClick={() => void run()}>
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
                if (file) void run(file);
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
          {busy || message}
        </p>
        {error && (
          <p role="alert" className="text-sm leading-6 text-destructive">
            {error}
          </p>
        )}
      </section>
      <Dialog
        open={!!summary}
        onOpenChange={(open) => {
          if (!open) setSummary(null);
        }}
      >
        <DialogContent className="flex max-h-[85dvh] flex-col">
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
              <div className="mt-6 space-y-2 text-sm leading-6 text-muted-foreground">
                {summary.warnings.map((warning) => (
                  <p key={warning}>
                    {language === 'en' ? t('data.legacyWarning') : warning}
                  </p>
                ))}
              </div>
            </ScrollArea>
          )}
          <DialogFooter>
            <Button onClick={() => setSummary(null)}>{t('data.close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollArea>
  );
}
