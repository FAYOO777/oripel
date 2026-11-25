import { useEffect, useRef, useState } from 'react';
import type { Website, WebsiteLogo } from '@oripel/core/navigation';
import { isWebsiteLogo } from '@oripel/core/navigation';
import { prepareWebsiteIcon } from '@oripel/core/website-icons';
import { genericLogos } from '../lib/website-logos';
import { useWebsiteIcon } from '../hooks/use-website-icon';
import { WebsiteIcon } from './website-icon';
import { Button } from './button';
import { Input } from './input';
import { ScrollArea } from './scroll-area';
import { Popover, PopoverContent, PopoverTrigger } from './popover';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs';
import { SelectionCheck } from './selection-check';

export type LogoDraft = WebsiteLogo | null | { type: 'file'; blob: Blob };
type Choice = { id: string; title: string; type: 'brand' | 'lucide' };

export function WebsiteLogoPicker({
  site,
  value,
  onChange,
  disabled,
}: {
  site: Pick<Website, 'name' | 'icon'>;
  value: LogoDraft;
  onChange: (value: LogoDraft) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('library');
  const [query, setQuery] = useState(site.name);
  const [index, setIndex] = useState<Choice[] | null>(null);
  const [limit, setLimit] = useState(60);
  const [libraryError, setLibraryError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [reading, setReading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const blob = value?.type === 'file' ? value.blob : null;
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!open || index) return;
    let active = true;
    void import('virtual:oripel-brand-index').then(
      (module) => {
        if (!active) return;
        setIndex([
          ...Object.entries(genericLogos).map(([id, item]) => ({
            id,
            title: item.title,
            type: 'lucide' as const,
          })),
          ...module.default.map((item) => ({
            ...item,
            type: 'brand' as const,
          })),
        ]);
      },
      () => {
        if (active) setLibraryError('本地图标库加载失败，请重试。');
      },
    );
    return () => {
      active = false;
    };
  }, [open, index, attempt]);
  const term = query.trim().toLowerCase();
  const matches =
    index?.filter((item) =>
      `${item.id} ${item.title}`.toLowerCase().includes(term),
    ) ?? [];
  function select(next: LogoDraft) {
    generation.current++;
    setReading(false);
    // A new selection supersedes a failed upload attempt. The library error
    // stays until its own retry succeeds; clearing it here while the import
    // has failed would leave the library tab without a recovery entry.
    setUploadError('');
    onChange(next);
  }
  return (
    <div className="space-y-2">
      <p className="type-label">图标</p>
      <div className="flex items-center gap-3">
        <div
          className="grid size-10 shrink-0 place-items-center"
          aria-label="当前图标预览"
        >
          {blob ? (
            <DraftImage blob={blob} />
          ) : (
            <WebsiteIcon
              site={{ ...site, logo: isWebsiteLogo(value) ? value : null }}
              className="size-6 text-muted-foreground"
            />
          )}
        </div>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) {
              generation.current++;
              setReading(false);
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
            >
              更换图标
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className="website-logo-popover w-[min(26rem,calc(100vw-2rem))] p-3"
            align="start"
            collisionPadding={16}
            aria-label="选择网站图标"
            role="dialog"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              search.current?.focus();
            }}
            onEscapeKeyDown={(event) => {
              event.stopPropagation();
            }}
          >
            <Tabs value={tab} onValueChange={setTab} className="gap-3">
              <TabsList className="w-full">
                <TabsTrigger value="library">图标库</TabsTrigger>
                <TabsTrigger value="upload">上传图片</TabsTrigger>
              </TabsList>
              <TabsContent value="library" className="space-y-3">
                <label className="sr-only" htmlFor="website-logo-search">
                  搜索图标
                </label>
                <Input
                  ref={search}
                  id="website-logo-search"
                  placeholder="搜索品牌名称或图标标识"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setLimit(60);
                  }}
                />
                <ScrollArea
                  className="h-64"
                  viewportProps={{
                    className: 'pr-5',
                    role: 'region',
                    'aria-label': '图标候选',
                  }}
                >
                  <div
                    className="grid grid-cols-6 gap-1"
                    role="group"
                    aria-label="本地图标库"
                  >
                    {matches.slice(0, limit).map((item) => {
                      const selected =
                        value?.type === item.type &&
                        'id' in value &&
                        value.id === item.id;
                      return (
                        <Button
                          key={`${item.type}:${item.id}`}
                          type="button"
                          variant="ghost"
                          className="website-logo-option relative h-11 min-w-0 border border-transparent p-2"
                          title={item.title}
                          aria-label={`选择 ${item.title} 图标`}
                          aria-pressed={selected}
                          onClick={() => {
                            select({ type: item.type, id: item.id });
                            setOpen(false);
                          }}
                        >
                          <WebsiteIcon
                            site={{
                              name: item.title,
                              logo: { type: item.type, id: item.id },
                            }}
                            className="size-5 text-muted-foreground"
                          />
                          {selected && (
                            <SelectionCheck
                              tone="theme"
                              className="absolute right-0.5 bottom-0.5"
                            />
                          )}
                        </Button>
                      );
                    })}
                  </div>
                  {!index && !libraryError && (
                    <p className="py-6 text-sm text-muted-foreground">
                      正在加载本地图标库…
                    </p>
                  )}
                  {index && !matches.length && (
                    <p className="py-6 text-sm text-muted-foreground">
                      未找到图标，可尝试英文品牌名或上传图片。
                    </p>
                  )}
                  {matches.length > limit && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-2 w-full"
                      onClick={() => setLimit((current) => current + 60)}
                    >
                      显示更多（{limit}/{matches.length}）
                    </Button>
                  )}
                </ScrollArea>
                {libraryError && (
                  <>
                    <p role="alert" className="text-sm text-destructive">
                      {libraryError}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setLibraryError('');
                        setAttempt((current) => current + 1);
                      }}
                    >
                      重试加载
                    </Button>
                  </>
                )}
              </TabsContent>
              <TabsContent value="upload" className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  PNG、WebP、JPG；不超过 2MB、400
                  万像素。推荐透明背景图片，保留原色。
                </p>
                <Input
                  ref={input}
                  type="file"
                  aria-label="上传网站图标"
                  accept="image/png,image/webp,image/jpeg"
                  disabled={reading || disabled}
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    const current = ++generation.current;
                    setReading(true);
                    setUploadError('');
                    try {
                      const result = await prepareWebsiteIcon(file);
                      if (current === generation.current)
                        select({ type: 'file', blob: result });
                    } catch (error) {
                      if (current === generation.current)
                        setUploadError(
                          error instanceof Error
                            ? error.message
                            : '图片处理失败。',
                        );
                    } finally {
                      if (current === generation.current) setReading(false);
                    }
                  }}
                />
                {reading && (
                  <p role="status" className="text-sm text-muted-foreground">
                    正在处理图片…
                  </p>
                )}
                {uploadError && (
                  <p role="alert" className="text-sm text-destructive">
                    {uploadError}
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled || !value}
          onClick={() => select(null)}
        >
          恢复默认
        </Button>
      </div>
      {value?.type === 'upload' && <StoredIconNotice id={value.id} />}
    </div>
  );
}

function StoredIconNotice({ id }: { id: string }) {
  const resource = useWebsiteIcon(id);
  return resource.error ? (
    <p role="status" className="text-xs text-muted-foreground">
      {resource.error}
    </p>
  ) : null;
}

function DraftImage({ blob }: { blob: Blob }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} alt="" className="size-6 object-contain" />;
}
