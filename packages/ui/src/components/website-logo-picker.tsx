import { useEffect, useRef, useState } from 'react';
import type { Website, WebsiteLogo } from '@oripel/core/navigation';
import { isWebsiteLogo } from '@oripel/core/navigation';
import { prepareWebsiteIcon } from '@oripel/core/website-icons';
import { genericLogos } from '../lib/website-logos';
import { useWebsiteIcon } from '../hooks/use-website-icon';
import { WebsiteIcon } from './website-icon';
import { useI18n } from '../lib/use-i18n';
import { localizedError } from '../lib/localized-error';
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
  const { t, language } = useI18n();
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
        if (active) setLibraryError(t('logo.libraryLoadFailed'));
      },
    );
    return () => {
      active = false;
    };
  }, [open, index, attempt, t]);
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
      <p className="type-label">{t('logo.label')}</p>
      <div className="flex items-center gap-3">
        <div
          className="grid size-10 shrink-0 place-items-center"
          aria-label={t('logo.currentPreview')}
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
              {t('logo.change')}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className="website-logo-popover w-[min(26rem,calc(100vw-2rem))] p-3"
            align="start"
            collisionPadding={16}
            aria-label={t('logo.choose')}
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
                <TabsTrigger value="library">
                  {t('logo.tabLibrary')}
                </TabsTrigger>
                <TabsTrigger value="upload">{t('logo.tabUpload')}</TabsTrigger>
              </TabsList>
              <TabsContent value="library" className="space-y-3">
                <label className="sr-only" htmlFor="website-logo-search">
                  {t('logo.search')}
                </label>
                <Input
                  ref={search}
                  id="website-logo-search"
                  placeholder={t('logo.searchPlaceholder')}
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
                    'aria-label': t('logo.candidates'),
                  }}
                >
                  <div
                    className="grid grid-cols-6 gap-1"
                    role="group"
                    aria-label={t('logo.localLibrary')}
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
                          aria-label={t('logo.chooseItem', {
                            name: item.title,
                          })}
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
                      {t('logo.loading')}
                    </p>
                  )}
                  {index && !matches.length && (
                    <p className="py-6 text-sm text-muted-foreground">
                      {t('logo.noMatch')}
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
                      {t('logo.showMore', {
                        shown: limit,
                        total: matches.length,
                      })}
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
                      {t('logo.retry')}
                    </Button>
                  </>
                )}
              </TabsContent>
              <TabsContent value="upload" className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t('logo.uploadHint')}
                </p>
                <Input
                  ref={input}
                  type="file"
                  aria-label={t('logo.upload')}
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
                            ? localizedError(
                                error,
                                language,
                                t('logo.processFailed'),
                              )
                            : t('logo.processFailed'),
                        );
                    } finally {
                      if (current === generation.current) setReading(false);
                    }
                  }}
                />
                {reading && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t('logo.processing')}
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
          {t('logo.restoreDefault')}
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
