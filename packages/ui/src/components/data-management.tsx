import { useEffect, useRef, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import {
  exportBackup,
  inspectBackup,
  type BackupSummary,
} from '@oripel/core/backup';
import { readPreferenceBackupState } from '../lib/use-preferences';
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

function capacity(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const unit = bytes < 1024 * 1024 ? 'KiB' : 'MiB';
  const amount = bytes / (unit === 'KiB' ? 1024 : 1024 * 1024);
  return `${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} ${unit}`;
}
export function DataManagement({
  onReplayOnboarding,
}: {
  onReplayOnboarding: () => void;
}) {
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
    setBusy(file ? '正在检查备份文件…' : '正在生成完整备份…');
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
          `已生成备份（${capacity(result.blob.size)}）。请确认文件已下载并妥善保管，其中包含网站和图片等个人数据。`,
        );
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : '文件处理失败，请重试。',
        );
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
        'aria-label': '数据管理',
      }}
    >
      <section
        className="w-full max-w-[50rem] space-y-6"
        aria-labelledby="data-management-title"
      >
        <div className="settings-section-head">
          <h2 id="data-management-title" className="type-section-title">
            数据管理
          </h2>
          <p className="type-body text-muted-foreground">
            将网站、分类、外观设置和壁纸保存到本地，所有数据仅在本机处理。
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="type-label">完整备份</p>
              <p className="type-meta text-muted-foreground">
                导出 .oripelbackup 文件，包含全部设置、网站与已上传图片。
              </p>
            </div>
            <Button size="sm" disabled={!!busy} onClick={() => void run()}>
              <Download />
              导出完整备份
            </Button>
          </div>
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="type-label">检查备份文件</p>
              <p className="type-meta text-muted-foreground">
                检查备份文件是否完整并查看内容摘要，不会改动当前数据。
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => input.current?.click()}
            >
              <FileCheck2 />
              检查备份文件
            </Button>
            <input
              ref={input}
              type="file"
              accept=".oripelbackup,application/zip"
              className="hidden"
              aria-label="选择备份文件"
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
          浏览器原生书签不包含在备份中。
        </p>
        <div className="settings-group">
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="type-label">使用引导</p>
              <p className="type-meta text-muted-foreground">
                回到起始页，重看搜索、导航、设置与 Pel 的简短导览。
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={onReplayOnboarding}
            >
              重新查看引导
            </Button>
          </div>
        </div>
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
            <DialogTitle>备份检查通过</DialogTitle>
            <DialogDescription>
              仅完成文件验证，尚未恢复任何数据。
            </DialogDescription>
          </DialogHeader>
          {summary && (
            <ScrollArea
              className="min-h-0 flex-1"
              viewportProps={{ className: 'pr-6' }}
            >
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
                {[
                  ['导出时间', new Date(summary.createdAt).toLocaleString()],
                  ['备份版本', String(summary.formatVersion)],
                  ['分类', `${summary.categories} 个`],
                  ['网站', `${summary.websites} 个`],
                  [
                    '壁纸',
                    `${summary.wallpapers} 张 · ${capacity(summary.wallpaperBytes)}`,
                  ],
                  [
                    '自定义图标',
                    `${summary.logos} 个 · ${capacity(summary.logoBytes)}`,
                  ],
                  ['图片总大小', capacity(summary.resourceBytes)],
                ].map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 space-y-2 text-sm leading-6 text-muted-foreground">
                {summary.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            </ScrollArea>
          )}
          <DialogFooter>
            <Button onClick={() => setSummary(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollArea>
  );
}
