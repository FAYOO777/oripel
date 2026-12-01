import { useEffect, useRef, useState } from 'react';
import { normalizeHex } from '@oripel/core/background';
import {
  DEFAULT_TAB_TITLE,
  DEFAULT_WORDMARK,
  DEFAULT_WORDMARK_COLOR,
  DEFAULT_WORDMARK_FONT,
  IDENTITY_TEXT_LIMITS,
  WORDMARK_COLOR_AUTO,
  WORDMARK_FONT_PRESETS,
  parseIdentitySettings,
  resolveWordmarkFont,
  validateIdentityText,
  validateWordmark,
  wordmarkColorPresets,
  type IdentitySettings,
} from '@oripel/core/identity';
import { THEME_ENVIRONMENT } from '@oripel/core/theme';
import {
  prepareFavicon,
  saveFavicon,
  discardFavicon,
} from '@oripel/core/favicon';
import { beginDataWrite } from '@oripel/core/data-activity';
import { wallpaperError } from '@oripel/core/wallpapers';
import {
  usePreferencesSelector,
  equalPreferenceValues,
  updatePreferences as update,
} from '../lib/use-preferences';
import { useWebsiteIcon } from '../hooks/use-website-icon';
import { DEFAULT_FAVICON_URL } from '../hooks/use-tab-identity';
import { DraftField } from './draft-field';
import { Button } from './button';
import { Input } from './input';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { useI18n } from '../lib/use-i18n';

function wordmarkHexDisplay(color: string) {
  return color === WORDMARK_COLOR_AUTO ? '' : color || DEFAULT_WORDMARK_COLOR;
}

export function IdentityPicker() {
  const { t, language } = useI18n();
  const { identity, themeMode, themePalette } = usePreferencesSelector(
    ({ identity, themeMode, themePalette }) => ({
      identity,
      themeMode,
      themePalette,
    }),
    equalPreferenceValues,
  );
  const value = parseIdentitySettings(identity);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(THEME_ENVIRONMENT.systemQuery).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia(THEME_ENVIRONMENT.systemQuery);
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  const resolvedDark =
    themeMode === 'dark' || (themeMode === 'system' && systemDark);
  const wordmarkPresets = wordmarkColorPresets(
    themePalette ?? 'default',
    resolvedDark,
  );
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [resets, setResets] = useState({ tabTitle: 0, wordmark: 0 });
  const [colorDraft, setColorDraft] = useState(() =>
    wordmarkHexDisplay(value.wordmarkColor),
  );
  const [lastWordmarkColor, setLastWordmarkColor] = useState(
    value.wordmarkColor,
  );
  const [colorError, setColorError] = useState('');
  if (lastWordmarkColor !== value.wordmarkColor) {
    setLastWordmarkColor(value.wordmarkColor);
    setColorDraft(wordmarkHexDisplay(value.wordmarkColor));
    setColorError('');
  }
  const input = useRef<HTMLInputElement>(null);
  const task = useRef<AbortController | null>(null);
  const faviconKey = JSON.stringify(value.favicon);
  const small = useWebsiteIcon(value.favicon?.[16] ?? '');
  const medium = useWebsiteIcon(value.favicon?.[32] ?? '');
  const updateIdentity = (patch: Partial<IdentitySettings>) =>
    update((current) => ({
      identity: { ...parseIdentitySettings(current.identity), ...patch },
    }));
  const pickerColor =
    value.wordmarkColor && value.wordmarkColor !== WORDMARK_COLOR_AUTO
      ? value.wordmarkColor
      : DEFAULT_WORDMARK_COLOR;
  const presetValue =
    !value.wordmarkColor || value.wordmarkColor === DEFAULT_WORDMARK_COLOR
      ? 'default'
      : value.wordmarkColor;
  function commitWordmarkColor() {
    if (value.wordmarkColor === WORDMARK_COLOR_AUTO && !colorDraft.trim()) {
      setColorError('');
      return;
    }
    const hex = normalizeHex(colorDraft);
    if (!hex) {
      setColorError(t('identity.colorError'));
      return;
    }
    const stored = hex === DEFAULT_WORDMARK_COLOR ? '' : hex;
    setColorError('');
    setColorDraft(hex);
    updateIdentity({ wordmarkColor: stored });
  }
  // Another tab's replacement supersedes any local upload in flight.
  useEffect(() => {
    task.current?.abort();
  }, [faviconKey]);
  useEffect(() => () => task.current?.abort(), []);
  async function upload(file: File) {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    const base = JSON.stringify(value.favicon);
    setReading(true);
    setError('');
    const finish = beginDataWrite();
    let staged: Awaited<ReturnType<typeof saveFavicon>> | undefined;
    try {
      const frames = await prepareFavicon(file, controller.signal);
      controller.signal.throwIfAborted();
      staged = await saveFavicon(frames);
      controller.signal.throwIfAborted();
      // Recheck persisted preferences inside the synchronous store update too:
      // a storage event may not yet have reached this component.
      let applied = false;
      update((current) => {
        const identity = parseIdentitySettings(current.identity);
        if (base !== JSON.stringify(identity.favicon)) return {};
        applied = true;
        return { identity: { ...identity, favicon: staged! } };
      });
      if (applied) staged = undefined; // Includes pending memory edits on save failure.
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          t('identity.iconUploadFailed', {
            error: wallpaperError(error, language),
          }),
        );
    } finally {
      if (staged) {
        try {
          await discardFavicon(staged);
        } catch (error) {
          if (task.current === controller)
            setError(wallpaperError(error, language));
        }
      }
      finish();
      if (task.current === controller) {
        task.current = null;
        setReading(false);
      }
    }
  }
  return (
    <div className="space-y-6">
      <section aria-label={t('identity.tabSectionAria')}>
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('identity.tabSectionTitle')}
          </h2>
        </div>
        <div className="settings-group">
          <div className="settings-group-row space-y-2.5">
            <DraftField
              id="identity-tab-title"
              label={t('identity.tabNameLabel')}
              placeholder={DEFAULT_TAB_TITLE}
              value={value.tabTitle}
              resetVersion={resets.tabTitle}
              validate={(text) => {
                const result = validateIdentityText(
                  text,
                  IDENTITY_TEXT_LIMITS.tabTitle,
                );
                return result.valid
                  ? result
                  : {
                      valid: false,
                      error: t('identity.validation.max', {
                        count: IDENTITY_TEXT_LIMITS.tabTitle,
                      }),
                    };
              }}
              onCommit={(tabTitle) => updateIdentity({ tabTitle })}
              rightElement={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setResets((v) => ({ ...v, tabTitle: v.tabTitle + 1 }));
                    updateIdentity({ tabTitle: '' });
                  }}
                >
                  {t('identity.restoreName')}
                </Button>
              }
            />
            <p className="type-meta text-muted-foreground">
              {t('identity.tabNameHint', {
                count: IDENTITY_TEXT_LIMITS.tabTitle,
              })}
            </p>
          </div>
          <section
            className="settings-group-row space-y-3"
            aria-label={t('identity.tabIconAria')}
          >
            <h3 className="type-label">{t('identity.tabIconTitle')}</h3>
            <div className="space-y-1">
              <p id="favicon-help" className="type-meta text-muted-foreground">
                {t('identity.tabIconHint')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => input.current?.click()}
              >
                {value.favicon
                  ? t('identity.changeIcon')
                  : t('identity.uploadIcon')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  task.current?.abort();
                  task.current = null;
                  setReading(false);
                  setError('');
                  updateIdentity({ favicon: null });
                }}
              >
                {t('identity.restoreIcon')}
              </Button>
              <input
                ref={input}
                id="identity-favicon"
                className="sr-only"
                type="file"
                accept=".svg,.ico,.png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,image/png"
                aria-label={t('identity.uploadTabIcon')}
                aria-describedby="favicon-help"
                tabIndex={-1}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void upload(file);
                }}
              />
            </div>
            <p
              role="status"
              className={
                reading ? 'type-body text-muted-foreground' : 'sr-only'
              }
            >
              {reading ? t('identity.readingIcon') : ''}
            </p>
            {(error || small.error || medium.error) && (
              <p role="alert" className="type-body text-destructive">
                {error || small.error || medium.error}
              </p>
            )}
            <details className="type-meta text-muted-foreground">
              <summary className="cursor-pointer select-none">
                {t('identity.iconTips')}
              </summary>
              <p className="pt-2 leading-5">{t('identity.iconTipsText')}</p>
            </details>
          </section>
          <section
            className="settings-group-row space-y-3"
            aria-label={t('identity.previewAria')}
          >
            <h3 className="type-label">{t('identity.previewTitle')}</h3>
            <div
              className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted/70 px-3 py-2"
              title={value.tabTitle.trim() || DEFAULT_TAB_TITLE}
            >
              <img
                src={small.url || DEFAULT_FAVICON_URL}
                width={16}
                height={16}
                className="shrink-0"
                alt=""
              />
              <span className="truncate type-body">
                {value.tabTitle.trim() || DEFAULT_TAB_TITLE}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[false, true].map((dark) => (
                <div
                  key={String(dark)}
                  className={`rounded-lg border p-3 ${dark ? 'bg-zinc-900 text-zinc-50' : 'bg-white text-zinc-900'}`}
                  aria-label={t('identity.iconPreviewAria', {
                    shade: t(dark ? 'identity.dark' : 'identity.light'),
                  })}
                >
                  <p className="mb-3 type-meta opacity-75">
                    {t(dark ? 'identity.dark' : 'identity.light')}
                  </p>
                  <div className="flex items-end gap-4">
                    {[16, 32].map((size) => (
                      <div
                        key={size}
                        className="space-y-1.5 text-center type-meta"
                      >
                        <img
                          src={
                            (size === 16 ? small.url : medium.url) ||
                            DEFAULT_FAVICON_URL
                          }
                          width={size}
                          height={size}
                          alt={t('identity.iconAlt', { size })}
                        />
                        <p>{size}px</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </section>
      <section aria-label={t('identity.wordmarkSectionAria')}>
        <div className="settings-section-head">
          <h2 className="type-section-title">
            {t('identity.wordmarkSectionTitle')}
          </h2>
        </div>
        <div className="settings-group">
          <div className="settings-group-row space-y-2.5">
            <DraftField
              id="identity-wordmark"
              label={t('identity.wordmarkLabel')}
              placeholder={DEFAULT_WORDMARK}
              value={value.wordmark}
              resetVersion={resets.wordmark}
              validate={(text) => {
                const result = validateWordmark(text);
                return result.valid
                  ? result
                  : {
                      valid: false,
                      error: t('identity.validation.wordmark', {
                        count: IDENTITY_TEXT_LIMITS.wordmark,
                      }),
                    };
              }}
              onCommit={(wordmark) => updateIdentity({ wordmark })}
              rightElement={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setResets((v) => ({ ...v, wordmark: v.wordmark + 1 }));
                    updateIdentity({ wordmark: '' });
                  }}
                >
                  {t('identity.restoreWordmark')}
                </Button>
              }
            />
            <p className="type-meta text-muted-foreground">
              {t('identity.wordmarkHint', { default: DEFAULT_WORDMARK })}
            </p>
            {!validateWordmark(value.wordmark).valid && (
              <p className="type-body text-muted-foreground">
                {t('identity.wordmarkInvalid', {
                  count: IDENTITY_TEXT_LIMITS.wordmark,
                })}
              </p>
            )}
          </div>
          <div className="settings-group-row space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-label">{t('identity.fontTitle')}</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updateIdentity({ wordmarkFont: '' })}
              >
                {t('identity.restoreFont')}
              </Button>
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={2}
              value={resolveWordmarkFont(value.wordmarkFont)}
              onValueChange={(next) => {
                if (!next) return;
                updateIdentity({
                  wordmarkFont: next === DEFAULT_WORDMARK_FONT ? '' : next,
                });
              }}
              className="flex-wrap justify-start"
              aria-label={t('identity.fontAria')}
            >
              {WORDMARK_FONT_PRESETS.map((option) => (
                <ToggleGroupItem
                  key={option.id}
                  value={option.id}
                  aria-label={t('identity.useFont', { name: option.name })}
                  className="h-8 px-2.5 leading-none"
                  style={{
                    fontFamily: option.family,
                    fontWeight: option.weight,
                    fontSize: `${option.previewSize}px`,
                  }}
                >
                  {language === 'en' ? '' : option.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="settings-group-row space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-label">{t('identity.colorTitle')}</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setColorDraft(DEFAULT_WORDMARK_COLOR);
                  setColorError('');
                  updateIdentity({ wordmarkColor: '' });
                }}
              >
                {t('identity.restoreColor')}
              </Button>
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={2}
              value={presetValue}
              onValueChange={(next) => {
                if (!next) return;
                const stored = next === 'default' ? '' : next;
                setColorError('');
                setColorDraft(wordmarkHexDisplay(stored));
                updateIdentity({ wordmarkColor: stored });
              }}
              className="flex-wrap justify-start"
              aria-label={t('identity.colorPresetAria')}
            >
              {wordmarkPresets.map((option) => (
                <ToggleGroupItem
                  key={option.id}
                  value={option.value || 'default'}
                  aria-label={
                    language === 'en'
                      ? t('identity.useColorHex', {
                          color: option.value || DEFAULT_WORDMARK_COLOR,
                        })
                      : t('identity.useColor', { name: option.name })
                  }
                  className="h-8 px-2.5"
                >
                  {option.swatch ? (
                    <span
                      aria-hidden
                      className="size-3.5 rounded-full border border-input"
                      style={{ backgroundColor: option.swatch }}
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="size-3.5 shrink-0 overflow-hidden rounded-full border border-input"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="block size-full"
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width="8"
                          height="16"
                          fill="#171717"
                        />
                        <rect
                          x="8"
                          y="0"
                          width="8"
                          height="16"
                          fill="#fafafa"
                        />
                      </svg>
                    </span>
                  )}
                  {language === 'en' ? '' : option.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="flex items-end gap-3 border-t border-border/70 pt-3">
              <label className="space-y-1.5 type-label">
                <span className="block">{t('identity.chooseColor')}</span>
                <Input
                  type="color"
                  aria-label={t('identity.colorInput')}
                  value={pickerColor}
                  onChange={(event) => {
                    const hex =
                      normalizeHex(event.target.value) ??
                      DEFAULT_WORDMARK_COLOR;
                    const stored = hex === DEFAULT_WORDMARK_COLOR ? '' : hex;
                    setColorError('');
                    setColorDraft(hex);
                    updateIdentity({ wordmarkColor: stored });
                  }}
                  className="w-12 cursor-pointer p-1"
                />
              </label>
              <form
                className="min-w-0 flex-1 space-y-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  commitWordmarkColor();
                }}
              >
                <label
                  htmlFor="identity-wordmark-color"
                  className="block type-label"
                >
                  HEX
                </label>
                <Input
                  id="identity-wordmark-color"
                  value={colorDraft}
                  placeholder={
                    value.wordmarkColor === WORDMARK_COLOR_AUTO
                      ? t('identity.followTextColor')
                      : DEFAULT_WORDMARK_COLOR
                  }
                  maxLength={7}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={!!colorError}
                  aria-describedby="identity-wordmark-color-help"
                  onChange={(event) => {
                    setColorDraft(event.target.value);
                    setColorError('');
                  }}
                  onBlur={commitWordmarkColor}
                />
              </form>
            </div>
            <p
              id="identity-wordmark-color-help"
              className="type-meta text-muted-foreground"
            >
              {t('identity.hexHint')}
            </p>
            {colorError && (
              <p role="alert" className="type-body text-destructive">
                {colorError}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
