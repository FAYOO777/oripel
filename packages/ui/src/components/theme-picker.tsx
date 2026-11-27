import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  THEME_ENVIRONMENT,
  type ThemeMode,
  type ThemePalette,
} from '@oripel/core/theme';
import { cn } from '../lib/utils';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const MODES = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '跟随系统' },
] as const;

const PALETTES: readonly {
  id: ThemePalette;
  label: string;
  swatches: {
    light: readonly [string, string, string];
    dark: readonly [string, string, string];
  };
}[] = [
  {
    id: 'default',
    label: '默认',
    swatches: {
      light: ['#ffffff', '#e5e5e5', '#171717'],
      dark: ['#171717', '#262626', '#e5e5e5'],
    },
  },
  {
    id: 'flexoki',
    label: '纸墨',
    swatches: {
      light: ['#fffcf0', '#e6e4d9', '#af3029'],
      dark: ['#1c1b1a', '#282726', '#d14d41'],
    },
  },
  {
    id: 'rose-pine',
    label: '松玫',
    swatches: {
      light: ['#fffaf3', '#ebe1d8', '#286983'],
      dark: ['#2a273f', '#393552', '#ea9a97'],
    },
  },
  {
    id: 'everforest',
    label: '苍林',
    swatches: {
      light: ['#fdf6e3', '#e6e2cc', '#4e6b1b'],
      dark: ['#343f44', '#424e54', '#a7c080'],
    },
  },
  {
    id: 'nord',
    label: '极北',
    swatches: {
      light: ['#f5f7fa', '#d8dee9', '#4c6f99'],
      dark: ['#3b4252', '#434c5e', '#88c0d0'],
    },
  },
  {
    id: 'catppuccin',
    label: '拿铁',
    swatches: {
      light: ['#f7f8fa', '#dce0e8', '#7830dc'],
      dark: ['#242438', '#313244', '#b4befe'],
    },
  },
  {
    id: 'kanagawa',
    label: '神奈川',
    swatches: {
      light: ['#f2ecbc', '#e5ddb0', '#3d598a'],
      dark: ['#2a2a37', '#363646', '#7e9cd8'],
    },
  },
  {
    id: 'tokyo-night',
    label: '东京夜',
    swatches: {
      light: ['#ebecf0', '#d5d7e0', '#215cb5'],
      dark: ['#24283b', '#323854', '#7aa2f7'],
    },
  },
  {
    id: 'gruvbox',
    label: '复古陶',
    swatches: {
      light: ['#f2e5bc', '#e5d5a7', '#af3a03'],
      dark: ['#32302f', '#45403d', '#fe8019'],
    },
  },
  {
    id: 'solarized',
    label: '日光',
    swatches: {
      light: ['#eee8d5', '#e2dbc7', '#166094'],
      dark: ['#073642', '#114552', '#33b5ab'],
    },
  },
  {
    id: 'ayu',
    label: '晨雾',
    swatches: {
      light: ['#ffffff', '#e9edf2', '#a34d00'],
      dark: ['#242936', '#323846', '#ffcc66'],
    },
  },
  {
    id: 'one',
    label: '深空',
    swatches: {
      light: ['#f0f0f1', '#e2e3e5', '#245ec7'],
      dark: ['#2c313c', '#3a404d', '#61afef'],
    },
  },
];

const PRIMARY_PALETTES = PALETTES.slice(0, 6);
const EXTRA_PALETTES = PALETTES.slice(6);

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
  const visibleCount = moreOpen ? PALETTES.length : PRIMARY_PALETTES.length;

  function renderPaletteOption(item: (typeof PALETTES)[number], index: number) {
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
          const nextPalette = PALETTES[nextIndex]!;
          onPaletteChange?.(nextPalette.id);
          paletteRefs.current[nextIndex]?.focus({
            preventScroll: true,
          });
        }}
      >
        <span className="truncate type-label">{item.label}</span>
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
    <section aria-label="界面主题">
      <div className="settings-section-head">
        <h2 className="type-section-title">主题</h2>
      </div>
      <div className="settings-group">
        <div className="settings-group-row">
          <ToggleGroup
            type="single"
            spacing={0}
            value={mode}
            onValueChange={(value) => {
              const selected = MODES.find(({ id }) => id === value);
              if (selected) onChange(selected.id);
            }}
            className="appearance-segments"
            aria-label="主题模式"
          >
            {MODES.map(({ id, label }) => (
              <ToggleGroupItem
                key={id}
                value={id}
                data-theme-option={id}
                aria-label={label}
              >
                <span>{label}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="settings-group-row space-y-3">
          <p id={paletteLabelId} className="type-label">
            主题配色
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
              更多配色（{EXTRA_PALETTES.length}）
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
