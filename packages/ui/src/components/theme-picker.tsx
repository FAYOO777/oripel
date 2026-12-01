import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  THEME_ENVIRONMENT,
  type ThemeMode,
  type ThemePalette,
} from '@oripel/core/theme';
import { cn } from '../lib/utils';
import { useI18n } from '../lib/use-i18n';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

import {
  THEME_MODES,
  THEME_MODE_LABEL_KEYS,
  THEME_PALETTE_LABEL_KEYS,
  THEME_PALETTE_OPTIONS,
  PRIMARY_PALETTES,
  EXTRA_PALETTES,
} from '../lib/theme-options';

export function ThemePicker({
  mode,
  palette = 'default',
  onChange,
  onPaletteChange,
}: {
  mode: ThemeMode;
  palette?: ThemePalette;
  onChange: (mode: ThemeMode) => void;
  onPaletteChange?: (palette: ThemePalette) => void;
}) {
  const { t } = useI18n();
  const paletteLabelId = useId();
  const morePalettesId = useId();
  const paletteGridRef = useRef<HTMLDivElement>(null);
  const paletteRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const isExtraPalette = EXTRA_PALETTES.some((item) => item.id === palette);
  const [moreOpen, setMoreOpen] = useState(isExtraPalette);
  const [prevPalette, setPrevPalette] = useState(palette);
  if (prevPalette !== palette) {
    setPrevPalette(palette);
    if (isExtraPalette && !moreOpen) setMoreOpen(true);
  }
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
  const resolvedDark = mode === 'dark' || (mode === 'system' && systemDark);
  const visibleCount = moreOpen
    ? THEME_PALETTE_OPTIONS.length
    : PRIMARY_PALETTES.length;

  function renderPaletteOption(
    item: (typeof THEME_PALETTE_OPTIONS)[number],
    index: number,
  ) {
    const selected = palette === item.id;
    const colors = resolvedDark ? item.swatches.dark : item.swatches.light;
    return (
      <button
        key={item.id}
        ref={(el) => {
          paletteRefs.current[index] = el;
        }}
        type="button"
        role="radio"
        aria-checked={selected}
        tabIndex={selected ? 0 : -1}
        data-theme-palette-option={item.id}
        className={cn(
          'flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          selected
            ? 'border-foreground/45 bg-accent/70 text-foreground'
            : 'border-border/80 bg-background/40 text-muted-foreground hover:bg-accent/45 hover:text-foreground',
        )}
        onClick={() => onPaletteChange?.(item.id)}
        onKeyDown={(event) => {
          const columns = paletteGridRef.current
            ? Math.max(
                1,
                getComputedStyle(
                  paletteGridRef.current,
                ).gridTemplateColumns.split(' ').length,
              )
            : 3;
          let delta = 0;
          if (event.key === 'ArrowRight') delta = 1;
          else if (event.key === 'ArrowLeft') delta = -1;
          else if (event.key === 'ArrowDown') delta = columns;
          else if (event.key === 'ArrowUp') delta = -columns;
          if (!delta) return;
          event.preventDefault();
          const nextIndex = (index + delta + visibleCount) % visibleCount;
          const nextPalette = THEME_PALETTE_OPTIONS[nextIndex]!;
          onPaletteChange?.(nextPalette.id);
          paletteRefs.current[nextIndex]?.focus({
            preventScroll: true,
          });
        }}
      >
        <span className="truncate type-label">
          {t(THEME_PALETTE_LABEL_KEYS[item.id])}
        </span>
        <span
          className="flex shrink-0 items-center -space-x-1"
          aria-hidden="true"
        >
          {colors.map((hex, idx) => (
            <span
              key={idx}
              className="size-3 rounded-full border border-foreground/20"
              style={{ backgroundColor: hex }}
            />
          ))}
        </span>
      </button>
    );
  }

  return (
    <section aria-label={t('theme.section.aria')}>
      <div className="settings-section-head">
        <h2 className="type-section-title">{t('theme.section.title')}</h2>
      </div>
      <div className="settings-group">
        <div className="settings-group-row">
          <ToggleGroup
            type="single"
            spacing={0}
            value={mode}
            onValueChange={(value) => {
              const selected = THEME_MODES.find(({ id }) => id === value);
              if (selected) onChange(selected.id);
            }}
            className="appearance-segments"
            aria-label={t('theme.modeAria')}
          >
            {THEME_MODES.map(({ id }) => (
              <ToggleGroupItem
                key={id}
                value={id}
                data-theme-option={id}
                aria-label={t(THEME_MODE_LABEL_KEYS[id])}
              >
                <span>{t(THEME_MODE_LABEL_KEYS[id])}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="settings-group-row space-y-3">
          <p id={paletteLabelId} className="type-label">
            {t('theme.paletteTitle')}
          </p>
          <div
            role="radiogroup"
            aria-labelledby={paletteLabelId}
            className="space-y-2.5"
          >
            <div
              ref={paletteGridRef}
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
            >
              {PRIMARY_PALETTES.map((item, index) =>
                renderPaletteOption(item, index),
              )}
            </div>
            <div
              id={morePalettesId}
              aria-hidden={!moreOpen || undefined}
              inert={!moreOpen || undefined}
              className={cn(
                'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
                moreOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
              )}
            >
              <div className="min-h-0 overflow-hidden p-0.5 -m-0.5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {EXTRA_PALETTES.map((item, index) =>
                    renderPaletteOption(item, PRIMARY_PALETTES.length + index),
                  )}
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={morePalettesId}
            className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent/50"
            onClick={() => setMoreOpen((open) => !open)}
          >
            <span className="type-label text-muted-foreground">
              {t('theme.more', { count: EXTRA_PALETTES.length })}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
                moreOpen && 'rotate-180',
              )}
            />
          </button>
        </div>
      </div>
    </section>
  );
}
