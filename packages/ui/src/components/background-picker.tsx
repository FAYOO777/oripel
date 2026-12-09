import { ColorPicker } from './color-picker';
import { beginDataWrite } from '@oripel/core/data-activity';
import { useEffect, useId, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import {
  DEFAULT_PATTERN,
  DEFAULT_PATTERN_OPACITY,
  DEFAULT_WALLPAPER_OVERLAY,
  DEFAULT_WALLPAPER_BLUR,
  PATTERN_OPACITY_MAX,
  PATTERN_OPACITY_MIN,
  WALLPAPER_BLUR_MAX,
  WALLPAPER_OVERLAY_MAX,
  normalizeHex,
  resolvedSolidColor,
  type BackgroundPatternId,
  type BackgroundSettings,
  type BackgroundUpdate,
} from '@oripel/core/background';
import { THEME_ENVIRONMENT, themeCanvasColor } from '@oripel/core/theme';
import {
  usePreferencesSelector,
  equalPreferenceValues,
} from '../lib/use-preferences';
import { db, liveQuery, type Wallpaper } from '@oripel/core/storage';
import {
  deleteWallpaper,
  saveWallpaper,
  wallpaperError,
} from '@oripel/core/wallpapers';
import { AspectRatio } from './aspect-ratio';
import { Button } from './button';
import { Input } from './input';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { SelectionCheck } from './selection-check';
import { useI18n } from '../lib/use-i18n';
import { Label } from './label';
import { Slider } from './slider';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from './dialog';

function Thumbnail({ blob }: { blob: Blob }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} alt="" className="size-full object-cover" />;
}

export function BackgroundPicker({
  background,
  onChange,
  active,
}: {
  background: BackgroundSettings;
  onChange: (update: BackgroundUpdate) => void;
  active: boolean;
}) {
  const { t, language } = useI18n();
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Browsing the upload panel is not an applied wallpaper preference.
  const [view, setView] = useState<'wallpaper' | null>(null);
  const panel = view ?? background.mode;
  const [readError, setReadError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Wallpaper | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let unsubscribe = () => {};
    // liveQuery suppresses DatabaseClosedError, including wrapped auto-open
    // failures. Observe open() directly instead of showing an empty library.
    const fail = (error: unknown) => {
      if (!disposed)
        setReadError(
          t('background.readError', {
            error: wallpaperError(error, language),
          }),
        );
    };
    void db.open().then(() => {
      if (disposed) return;
      const subscription = liveQuery(() =>
        db.wallpapers.orderBy('createdAt').toArray(),
      ).subscribe({
        next: (items) => {
          setWallpapers(items);
          setLoaded(true);
          setReadError('');
        },
        error: fail,
      });
      unsubscribe = () => subscription.unsubscribe();
    }, fail);
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [active, retry, language, t]);
  const { themePalette, themeMode } = usePreferencesSelector(
    ({ themePalette, themeMode }) => ({ themePalette, themeMode }),
    equalPreferenceValues,
  );
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(THEME_ENVIRONMENT.systemQuery).matches
      : true,
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia(THEME_ENVIRONMENT.systemQuery);
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  const palette = themePalette ?? 'default';
  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;
  const followColor = themeCanvasColor(palette, resolvedTheme);
  const effectiveColor = resolvedSolidColor(background, palette, resolvedTheme);
  const patternLabelId = useId();
  const pattern = background.pattern ?? DEFAULT_PATTERN;
  const patternOpacity = background.patternOpacity ?? DEFAULT_PATTERN_OPACITY;
  const [draft, setDraft] = useState(effectiveColor);
  const [lastColor, setLastColor] = useState(effectiveColor);
  const [colorError, setColorError] = useState('');
  if (lastColor !== effectiveColor) {
    setLastColor(effectiveColor);
    setDraft(effectiveColor);
    setColorError('');
  }
  function commitColor() {
    const color = normalizeHex(draft);
    if (!color) {
      setColorError(t('background.colorError'));
      return;
    }
    setColorError('');
    setDraft(color);
    onChange({ mode: 'solid', followTheme: false, color });
  }
  async function upload(file: File) {
    const finishWrite = beginDataWrite();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await saveWallpaper(file);
      if (mounted.current) {
        setView(null);
        onChange({ mode: 'wallpaper', wallpaperId: saved.id });
        setMessage(t('background.uploadApplied'));
      }
    } catch (error) {
      if (mounted.current)
        setError(
          t('background.uploadFailed', {
            error: wallpaperError(error, language),
          }),
        );
    } finally {
      finishWrite();
      if (mounted.current) setBusy(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    const finishWrite = beginDataWrite();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await deleteWallpaper(deleting.id);
      if (mounted.current) {
        setView('wallpaper');
        onChange((current) =>
          current.wallpaperId === deleting.id
            ? { mode: 'solid', wallpaperId: null }
            : {},
        );
        setDeleting(null);
      }
    } catch (error) {
      if (mounted.current) setError(wallpaperError(error, language));
    } finally {
      finishWrite();
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section aria-label={t('background.section.aria')}>
      <div className="settings-section-head">
        <h2 className="type-section-title">{t('background.section.title')}</h2>
      </div>
      <div className="settings-group">
        <div className="settings-group-row space-y-4">
          <ToggleGroup
            type="single"
            spacing={0}
            value={panel}
            onValueChange={(mode) => {
              if (mode !== 'wallpaper' && mode !== 'solid') return;
              if (mode === 'wallpaper' && !background.wallpaperId) {
                setView('wallpaper');
              } else {
                setView(null);
                onChange({ mode });
              }
            }}
            aria-label={t('background.modeAria')}
            className="appearance-segments"
          >
            <ToggleGroupItem value="wallpaper">
              <span>{t('background.mode.wallpaper')}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="solid">
              <span>{t('background.mode.solid')}</span>
            </ToggleGroupItem>
          </ToggleGroup>
          {panel === 'wallpaper' ? (
            <div className="space-y-4">
              {background.mode !== 'wallpaper' && (
                <p className="type-meta text-muted-foreground">
                  {t('background.solidActive')}
                </p>
              )}
              {wallpapers.length ? (
                <ToggleGroup
                  type="single"
                  spacing={3}
                  value={
                    background.mode === 'wallpaper'
                      ? (background.wallpaperId ?? '')
                      : ''
                  }
                  onValueChange={(id) => {
                    if (id) {
                      setView(null);
                      onChange({ mode: 'wallpaper', wallpaperId: id });
                    }
                  }}
                  aria-label={t('background.wallpaperOptions')}
                  className="grid w-full grid-cols-2 items-start gap-3"
                >
                  {wallpapers.map((item) => (
                    <div
                      key={item.id}
                      className="min-w-0"
                      data-wallpaper-id={item.id}
                    >
                      <ToggleGroupItem
                        value={item.id}
                        aria-label={t('background.useWallpaper', {
                          name: item.name,
                        })}
                        className="relative block h-auto w-full overflow-hidden rounded-lg border border-input p-0 data-[state=on]:ring-2 data-[state=on]:ring-ring"
                      >
                        <AspectRatio ratio={16 / 9}>
                          <Thumbnail blob={item.thumbnail} />
                        </AspectRatio>
                        {background.mode === 'wallpaper' &&
                          background.wallpaperId === item.id && (
                            <SelectionCheck className="absolute right-2 bottom-2" />
                          )}
                      </ToggleGroupItem>
                      <div className="mt-1 flex min-w-0 items-center gap-1">
                        <span
                          className="min-w-0 flex-1 truncate type-meta text-muted-foreground"
                          title={item.name}
                        >
                          {item.name}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('background.deleteWallpaper', {
                            name: item.name,
                          })}
                          disabled={busy}
                          onClick={() => {
                            setError('');
                            setDeleting(item);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </ToggleGroup>
              ) : (
                loaded &&
                !readError && (
                  <div className="space-y-1 rounded-lg border border-dashed border-border/80 px-4 py-4">
                    <h3 className="type-label">{t('background.emptyTitle')}</h3>
                    <p className="type-meta text-muted-foreground">
                      {t('background.emptyDescription')}
                    </p>
                  </div>
                )
              )}
              <input
                ref={input}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label={t('background.uploadFile')}
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void upload(file);
                }}
              />
              <div className="space-y-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload />
                  {busy
                    ? t('background.processing')
                    : wallpapers.length
                      ? t('background.uploadAndSave')
                      : t('background.upload')}
                </Button>
                <p className="type-meta text-muted-foreground">
                  {t('background.formats')}
                </p>
              </div>
              {readError && (
                <div
                  role="status"
                  className="space-y-2 type-body text-destructive"
                >
                  <p>{readError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRetry((value) => value + 1)}
                  >
                    {t('background.reload')}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={2}
                value={background.followTheme ? 'follow' : background.color}
                onValueChange={(value) => {
                  if (!value) return;
                  if (value === 'follow') {
                    onChange({ mode: 'solid', followTheme: true });
                  } else {
                    onChange({
                      mode: 'solid',
                      followTheme: false,
                      color: value,
                    });
                  }
                }}
                className="flex-wrap justify-start"
                aria-label={t('background.presets')}
              >
                {[
                  {
                    id: 'follow',
                    name: t('background.preset.follow'),
                    value: 'follow',
                    color: followColor,
                  },
                  {
                    id: 'ink',
                    name: t('background.preset.ink'),
                    value: '#151819',
                    color: '#151819',
                  },
                  {
                    id: 'cloud',
                    name: t('background.preset.cloud'),
                    value: '#eef0f2',
                    color: '#eef0f2',
                  },
                ].map((option) => (
                  <ToggleGroupItem
                    key={option.id}
                    value={option.value}
                    aria-label={t('background.usePreset', {
                      name: option.name,
                    })}
                    className="h-8 px-2.5"
                  >
                    <span
                      aria-hidden
                      className="size-3.5 rounded-full border border-input"
                      style={{ backgroundColor: option.color }}
                    />
                    {option.name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <div className="flex items-end gap-3 border-t border-border/70 pt-4">
                <div className="space-y-1.5 type-label">
                  <span className="block">{t('background.chooseColor')}</span>
                  <ColorPicker
                    label={t('background.colorInput')}
                    value={effectiveColor}
                    onChange={(hex) =>
                      onChange({
                        mode: 'solid',
                        followTheme: false,
                        color: hex,
                      })
                    }
                  />
                </div>
                <form
                  className="min-w-0 flex-1 space-y-1.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    commitColor();
                  }}
                >
                  <label htmlFor="background-hex" className="block type-label">
                    HEX
                  </label>
                  <Input
                    id="background-hex"
                    value={draft}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={!!colorError}
                    aria-describedby="background-hex-help"
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setColorError('');
                    }}
                    onBlur={commitColor}
                  />
                </form>
              </div>
              <p
                id="background-hex-help"
                className="type-meta text-muted-foreground"
              >
                {t('background.hexHint')}
              </p>
              {colorError && (
                <p role="status" className="type-body text-destructive">
                  {colorError}
                </p>
              )}
              <div className="space-y-3 border-t border-border/70 pt-3">
                <p id={patternLabelId} className="type-label">
                  {t('background.pattern')}
                </p>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  spacing={2}
                  value={pattern}
                  onValueChange={(value) => {
                    if (value)
                      onChange({
                        mode: 'solid',
                        pattern: value as BackgroundPatternId,
                      });
                  }}
                  aria-labelledby={patternLabelId}
                  className="flex-wrap justify-start"
                >
                  {(
                    [
                      { id: 'none', name: t('background.patternNone') },
                      { id: 'dots', name: t('background.patternDots') },
                      { id: 'cross', name: t('background.patternCross') },
                      { id: 'grid', name: t('background.patternGrid') },
                      {
                        id: 'dashed-grid',
                        name: t('background.patternDashedGrid'),
                      },
                      { id: 'diagonal', name: t('background.patternDiagonal') },
                      {
                        id: 'topography',
                        name: t('background.patternTopography'),
                      },
                      { id: 'circles', name: t('background.patternCircles') },
                      { id: 'circuit', name: t('background.patternCircuit') },
                      { id: 'wiggle', name: t('background.patternWiggle') },
                      { id: 'clouds', name: t('background.patternClouds') },
                    ] as const
                  ).map((option) => (
                    <ToggleGroupItem
                      key={option.id}
                      value={option.id}
                      aria-label={t('background.usePattern', {
                        name: option.name,
                      })}
                      className="h-8 px-2.5"
                    >
                      {option.name}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {pattern !== 'none' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-4">
                      <Label>{t('background.patternStrength')}</Label>
                      <span className="type-meta tabular-nums text-muted-foreground">
                        {patternOpacity}%
                      </span>
                    </div>
                    <Slider
                      value={[patternOpacity]}
                      min={PATTERN_OPACITY_MIN}
                      max={PATTERN_OPACITY_MAX}
                      step={1}
                      thumbLabel={t('background.patternStrength')}
                      onValueChange={([value]) => {
                        if (value !== undefined)
                          onChange({ mode: 'solid', patternOpacity: value });
                      }}
                    />
                    <div className="flex justify-between type-meta text-muted-foreground">
                      <span>{t('background.soft')}</span>
                      <span>{t('background.strong')}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          {message && (
            <p role="status" className="type-body text-muted-foreground">
              {message}
            </p>
          )}
          {error && (
            <p role="status" className="type-body text-destructive">
              {error}
            </p>
          )}
        </div>
        {panel === 'wallpaper' &&
          background.mode === 'wallpaper' &&
          background.wallpaperId &&
          wallpapers.some(({ id }) => id === background.wallpaperId) && (
            <div className="settings-group-row space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="type-label">
                  {t('background.wallpaperEffects')}
                </h2>
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={
                      background.wallpaperOverlay ===
                        DEFAULT_WALLPAPER_OVERLAY &&
                      background.wallpaperBlur === DEFAULT_WALLPAPER_BLUR
                    }
                    onClick={() =>
                      onChange({
                        wallpaperOverlay: DEFAULT_WALLPAPER_OVERLAY,
                        wallpaperBlur: DEFAULT_WALLPAPER_BLUR,
                      })
                    }
                  >
                    {t('background.restoreEffects')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        wallpaperOverlay: 0,
                        wallpaperBlur: 0,
                      })
                    }
                  >
                    {t('background.restoreOriginal')}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <Label>{t('background.overlay')}</Label>
                  <span className="type-meta tabular-nums text-muted-foreground">
                    {background.wallpaperOverlay}%
                  </span>
                </div>
                <Slider
                  value={[background.wallpaperOverlay]}
                  min={0}
                  max={WALLPAPER_OVERLAY_MAX}
                  step={1}
                  thumbLabel={t('background.overlay')}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    onChange({ wallpaperOverlay: value });
                  }}
                />
                <div className="flex items-center justify-between type-meta text-muted-foreground">
                  <span>{t('background.overlayOriginal')}</span>
                  <span className="dark:hidden">
                    {t('background.overlayLighter')}
                  </span>
                  <span className="hidden dark:inline">
                    {t('background.overlayDarker')}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <Label>{t('background.blur')}</Label>
                  <span className="type-meta tabular-nums text-muted-foreground">
                    {background.wallpaperBlur}px
                  </span>
                </div>
                <Slider
                  value={[background.wallpaperBlur]}
                  min={0}
                  max={WALLPAPER_BLUR_MAX}
                  step={1}
                  thumbLabel={t('background.blur')}
                  onValueChange={([value]) => {
                    if (value === undefined) return;
                    onChange({ wallpaperBlur: value });
                  }}
                />
                <div className="flex items-center justify-between type-meta text-muted-foreground">
                  <span>{t('background.blurSharp')}</span>
                  <span>{t('background.blurSoft')}</span>
                </div>
              </div>
            </div>
          )}
      </div>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('background.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('background.deleteDescription', {
                name: deleting?.name ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="status" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              {t('background.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              {t('background.confirmDelete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
