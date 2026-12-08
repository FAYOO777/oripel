import { useContext, useEffect, useRef, useState } from 'react';
import {
  isWebsiteLogo,
  isWebsiteMonogram,
  websiteLogoImageId,
  WEBSITE_ICON_IDS,
  type Website,
  type WebsiteLogo,
} from '@oripel/core/navigation';
import {
  matchesBrandQuery,
  type BrandIndexEntry,
} from '@oripel/core/brand-match';
import { validateWebsiteUrl } from '@oripel/core/favorite-catalog';
import {
  hasWebsiteIconTransparency,
  prepareWebsiteIcon,
  styleWebsiteIcon,
  type WebsiteIconStyle,
} from '@oripel/core/website-icons';
import { loadBrandIndex } from '../lib/website-logos';
import {
  fetchWebsiteFavicon,
  WebsiteIconPermission,
} from '../lib/website-favicon';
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
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

export type LogoDraft =
  WebsiteLogo | null | { type: 'file'; blob: Blob; monochrome?: boolean };
type Choice = { id: string; title: string; type: 'brand' | 'icon' };

class FaviconError extends Error {}

const defaultStyle: WebsiteIconStyle = 'grayscale';
const styles: WebsiteIconStyle[] = [defaultStyle, 'monochrome', 'original'];

function parseFaviconOrigin(url: string): URL | null {
  try {
    const address = new URL(validateWebsiteUrl(url));
    if (address.username || address.password || address.hostname.includes('*'))
      return null;
    return new URL(address.origin);
  } catch {
    return null;
  }
}

export function WebsiteLogoPicker({
  site,
  url,
  value,
  onChange,
  disabled,
}: {
  site: Pick<Website, 'name' | 'icon'>;
  url: string;
  value: LogoDraft;
  onChange: (value: LogoDraft) => void;
  disabled: boolean;
}) {
  const { t, language } = useI18n();
  const authorize = useContext(WebsiteIconPermission);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('library');
  const [query, setQuery] = useState(site.name);
  const [monogram, setMonogram] = useState('');
  const [index, setIndex] = useState<readonly BrandIndexEntry[] | null>(null);
  const [limit, setLimit] = useState(60);
  const [libraryError, setLibraryError] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [reading, setReading] = useState(false);
  const [source, setSource] = useState<Blob | null>(null);
  const [style, setStyle] = useState<WebsiteIconStyle>(defaultStyle);
  const [attempt, setAttempt] = useState(0);
  const activity = useRef<AbortController | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => activity.current?.abort(), []);
  useEffect(() => {
    if (!open || tab !== 'library' || index) return;
    let active = true;
    void loadBrandIndex().then((items) => {
      if (!active) return;
      if (items.length) setIndex(items);
      else setLibraryError(true);
    });
    return () => {
      active = false;
    };
  }, [open, tab, index, attempt]);

  function select(next: LogoDraft) {
    activity.current?.abort();
    activity.current = null;
    setReading(false);
    setUploadError('');
    setSource(null);
    onChange(next);
  }

  async function prepare(
    load: (signal: AbortSignal) => Promise<Blob>,
    nextStyle: WebsiteIconStyle,
  ) {
    activity.current?.abort();
    const task = new AbortController();
    activity.current = task;
    setReading(true);
    setUploadError('');
    try {
      const original = await load(task.signal);
      task.signal.throwIfAborted();
      const blob = await styleWebsiteIcon(original, nextStyle);
      if (task.signal.aborted) return;
      setSource(original);
      setStyle(nextStyle);
      onChange({
        type: 'file',
        blob,
        ...(nextStyle === 'monochrome' ? { monochrome: true } : {}),
      });
    } catch (error) {
      if (!task.signal.aborted)
        setUploadError(
          error instanceof FaviconError
            ? error.message
            : localizedError(error, language, t('logo.processFailed')),
        );
    } finally {
      if (activity.current === task) {
        activity.current = null;
        setReading(false);
      }
    }
  }

  function upload(file: File) {
    setTab('upload');
    void prepare(() => prepareWebsiteIcon(file), defaultStyle);
  }

  function fetchFavicon() {
    if (activity.current || disabled) return;
    const origin = parseFaviconOrigin(url);
    if (!origin) {
      setUploadError(t('logo.faviconAddress'));
      return;
    }
    void prepare(async (signal) => {
      // Ask directly from the button gesture, before any asynchronous fetch.
      const granted = await authorize(origin).catch(() => false);
      signal.throwIfAborted();
      if (!granted) throw new FaviconError(t('logo.faviconPermission'));
      try {
        return await fetchWebsiteFavicon(
          origin,
          AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        );
      } catch {
        throw new FaviconError(t('logo.faviconFailed'));
      }
    }, defaultStyle);
  }

  function renderChoice(item: Choice) {
    const selected =
      (value?.type === item.type && value.id === item.id) ||
      (item.type === 'icon' &&
        value?.type === 'lucide' &&
        value.id === item.id);
    return (
      <Button
        key={item.id}
        type="button"
        variant="ghost"
        className="website-logo-option relative h-11 min-w-0 border border-transparent p-2"
        title={item.title}
        aria-label={t('logo.chooseItem', { name: item.title })}
        aria-pressed={selected}
        onClick={() => {
          select({ type: item.type, id: item.id });
          setOpen(false);
        }}
      >
        <WebsiteIcon
          site={{ name: item.title, logo: { type: item.type, id: item.id } }}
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
  }

  const matches = index?.filter((item) => matchesBrandQuery(item, query)) ?? [];
  return (
    <div
      className="space-y-2"
      onPaste={(event) => {
        const file = Array.from(event.clipboardData.files).find((item) =>
          item.type.startsWith('image/'),
        );
        if (disabled || !file) return;
        event.preventDefault();
        setOpen(true);
        upload(file);
      }}
    >
      <p className="type-label">{t('logo.label')}</p>
      <div className="flex items-center gap-3">
        <div
          className="grid size-10 shrink-0 place-items-center"
          aria-label={t('logo.currentPreview')}
        >
          {value?.type === 'file' ? (
            <DraftImage
              blob={value.blob}
              monochrome={value.monochrome === true}
            />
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
              activity.current?.abort();
              activity.current = null;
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
            className="website-logo-popover flex h-[min(25rem,var(--radix-popover-content-available-height))] w-[min(26rem,calc(100vw-2rem))] flex-col p-3"
            align="start"
            collisionPadding={16}
            aria-label={t('logo.choose')}
            role="dialog"
            onOpenAutoFocus={(event) => {
              if (search.current) {
                event.preventDefault();
                search.current.focus();
              }
            }}
            onFocusOutside={(event) => {
              if (activity.current) event.preventDefault();
            }}
            onEscapeKeyDown={(event) => event.stopPropagation()}
          >
            <Tabs
              value={tab}
              onValueChange={(next) => {
                setTab(next);
                if (next === 'monogram')
                  setMonogram(
                    value?.type === 'monogram'
                      ? value.text
                      : (site.name.match(/\p{L}/u)?.[0]?.toLocaleUpperCase() ??
                          ''),
                  );
              }}
              className="min-h-0 flex-1 gap-3"
            >
              <TabsList className="grid h-auto w-full shrink-0 grid-cols-2 sm:grid-cols-4">
                <TabsTrigger value="library">
                  {t('logo.tabLibrary')}
                </TabsTrigger>
                <TabsTrigger value="generic">
                  {t('logo.tabGeneric')}
                </TabsTrigger>
                <TabsTrigger value="monogram">
                  {t('logo.tabMonogram')}
                </TabsTrigger>
                <TabsTrigger value="upload">{t('logo.tabUpload')}</TabsTrigger>
              </TabsList>
              <TabsContent
                value="library"
                className="flex min-h-0 flex-col gap-3"
              >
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
                  className="min-h-0 flex-1"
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
                    {matches
                      .slice(0, limit)
                      .map((item) => renderChoice({ ...item, type: 'brand' }))}
                  </div>
                  {!index && !libraryError && (
                    <p className="py-6 text-sm text-muted-foreground">
                      {t('logo.loading')}
                    </p>
                  )}
                  {index && !matches.length && (
                    <div className="space-y-2 py-6 text-center">
                      <p className="text-sm text-muted-foreground">
                        {t('logo.noMatch')}
                      </p>
                      {parseFaviconOrigin(url) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setTab('upload');
                            fetchFavicon();
                          }}
                          disabled={reading || disabled}
                        >
                          {t('logo.fetchFavicon')}
                        </Button>
                      )}
                    </div>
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
                      {t('logo.libraryLoadFailed')}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setLibraryError(false);
                        setAttempt((current) => current + 1);
                      }}
                    >
                      {t('logo.retry')}
                    </Button>
                  </>
                )}
              </TabsContent>
              <TabsContent value="generic" className="flex min-h-0 flex-col">
                <ScrollArea
                  className="min-h-0 flex-1"
                  viewportProps={{
                    className: 'pr-5',
                    role: 'region',
                    'aria-label': t('logo.tabGeneric'),
                  }}
                >
                  <div className="grid grid-cols-6 gap-1">
                    {WEBSITE_ICON_IDS.map((id) =>
                      renderChoice({
                        id,
                        title: t(`logo.icon.${id}`),
                        type: 'icon',
                      }),
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>
              <TabsContent value="monogram" className="space-y-2">
                <label className="type-label" htmlFor="website-logo-monogram">
                  {t('logo.monogramLabel')}
                </label>
                <Input
                  id="website-logo-monogram"
                  value={monogram}
                  onChange={(event) => setMonogram(event.target.value)}
                  placeholder={t('logo.monogramPlaceholder')}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isWebsiteMonogram(monogram.trim())}
                  onClick={() => {
                    select({ type: 'monogram', text: monogram.trim() });
                    setOpen(false);
                  }}
                >
                  {t('logo.useMonogram')}
                </Button>
              </TabsContent>
              <TabsContent value="upload" className="flex min-h-0 flex-col">
                <ScrollArea
                  className="min-h-0 flex-1"
                  viewportProps={{
                    className:
                      'pr-3 [&>div]:!block [&>div]:w-full [&>div]:min-w-0',
                    'aria-label': t('logo.tabUpload'),
                  }}
                >
                  <div className="space-y-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={fetchFavicon}
                      disabled={disabled}
                      aria-disabled={reading || undefined}
                    >
                      {t('logo.fetchFavicon')}
                    </Button>
                    <p className="text-sm text-muted-foreground">
                      {t('logo.uploadHint')}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      aria-disabled={reading || undefined}
                      onClick={() => {
                        if (!activity.current) fileInput.current?.click();
                      }}
                    >
                      {t('logo.upload')}
                    </Button>
                    <input
                      ref={fileInput}
                      hidden
                      type="file"
                      aria-label={t('logo.upload')}
                      accept="image/png,image/webp,image/jpeg"
                      disabled={reading || disabled}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) upload(file);
                      }}
                    />
                    {source && value?.type === 'file' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <DraftImage
                          blob={value.blob}
                          monochrome={value.monochrome === true}
                        />
                        <ToggleGroup
                          aria-label={t('logo.colorStyle')}
                          type="single"
                          value={style}
                          aria-disabled={reading || undefined}
                          onValueChange={(next) => {
                            if (activity.current) return;
                            const selected = styles.find(
                              (option) => option === next,
                            );
                            if (selected)
                              void prepare(async () => source, selected);
                          }}
                        >
                          {styles.map((option) => (
                            <ToggleGroupItem
                              key={option}
                              size="sm"
                              value={option}
                            >
                              {t(`logo.style.${option}`)}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                      </div>
                    )}
                    {reading && (
                      <p
                        role="status"
                        className="text-sm text-muted-foreground"
                      >
                        {t('logo.processing')}
                      </p>
                    )}
                    {uploadError && (
                      <p role="alert" className="text-sm text-destructive">
                        {uploadError}
                      </p>
                    )}
                  </div>
                </ScrollArea>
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
      {value?.type === 'upload' && (
        <StoredIconNotice id={websiteLogoImageId(value)} />
      )}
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

function DraftImage({ blob, monochrome }: { blob: Blob; monochrome: boolean }) {
  const [preview, setPreview] = useState<{
    blob: Blob;
    url: string;
    hasTransparency: boolean;
  }>();
  useEffect(() => {
    let active = true;
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    void image
      .decode()
      .then(() => {
        if (active)
          setPreview({
            blob,
            url,
            hasTransparency: hasWebsiteIconTransparency(image),
          });
      })
      .catch(() => {
        if (active) setPreview({ blob, url, hasTransparency: false });
      });
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  if (preview?.blob !== blob) return <span className="size-6" />;
  return monochrome || preview.hasTransparency ? (
    <span
      aria-hidden="true"
      className="inline-block size-6 bg-current text-muted-foreground mask-contain mask-center mask-no-repeat"
      style={{ maskImage: `url("${preview.url}")` }}
    />
  ) : (
    <img src={preview.url} alt="" className="size-6 rounded object-contain" />
  );
}
