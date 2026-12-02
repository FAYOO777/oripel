import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type {
  ResolvedTheme,
  ThemeMode,
  ThemePalette,
} from '@oripel/core/theme';
import type { MessageKey } from '@oripel/core/i18n';
import {
  PRIMARY_PALETTES,
  THEME_MODE_LABEL_KEYS,
  THEME_MODES,
  THEME_PALETTE_LABEL_KEYS,
} from '../lib/theme-options';
import { useI18n } from '../lib/use-i18n';
import { cn } from '../lib/utils';
import oripelIcon from '../assets/default-favicon.png';
import { Button } from './button';
import { useSidebar } from './sidebar';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';

const sidebar = ".resource-layout [data-slot='sidebar-container']";
const steps = [
  {
    anchor: '#search-canvas .search-island',
    titleKey: 'onboarding.step1.title',
    descriptionKey: 'onboarding.step1.description',
    preferSide: false,
  },
  {
    anchor: `${sidebar} [data-slot='sidebar-inner']`,
    titleKey: 'onboarding.step2.title',
    descriptionKey: 'onboarding.step2.description',
    preferSide: true,
  },
  {
    anchor: `${sidebar} [data-navigation-mode='settings'] button`,
    titleKey: 'onboarding.step3.title',
    descriptionKey: 'onboarding.step3.description',
    preferSide: true,
  },
  {
    anchor: `${sidebar} [data-navigation-mode='ai'] button`,
    titleKey: 'onboarding.step4.title',
    descriptionKey: 'onboarding.step4.description',
    preferSide: true,
  },
] as const satisfies readonly {
  anchor: string;
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  preferSide: boolean;
}[];

const margin = 16;
const padding = 6;

type Placement = { left: number; top: number; path: string };

function measureSpotlight(
  target: Element | null,
  card: HTMLElement,
  preferSide: boolean,
  radius: number,
): Placement | null {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  if (
    viewportWidth < 768 ||
    !target ||
    target.checkVisibility?.({
      visibilityProperty: true,
      opacityProperty: true,
    }) === false
  )
    return null;

  const bounds = target.getBoundingClientRect();
  if (
    getComputedStyle(target).visibility !== 'visible' ||
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    bounds.right <= 0 ||
    bounds.bottom <= 0 ||
    bounds.left >= viewportWidth ||
    bounds.top >= viewportHeight
  )
    return null;

  const left = Math.max(0, bounds.left - padding);
  const top = Math.max(0, bounds.top - padding);
  const right = Math.min(viewportWidth, bounds.right + padding);
  const bottom = Math.min(viewportHeight, bounds.bottom + padding);
  const { offsetWidth: width, offsetHeight: height } = card;
  const anchorX = (left + right - width) / 2;
  const anchorY = (top + bottom - height) / 2;
  const centeredX = Math.max(
    margin,
    Math.min(anchorX, viewportWidth - width - margin),
  );
  const centeredY = Math.max(
    margin,
    Math.min(anchorY, viewportHeight - height - margin),
  );
  const rightOf = { left: right + margin, top: centeredY };
  const leftOf = { left: left - width - margin, top: centeredY };
  const below = { left: centeredX, top: bottom + margin };
  const above = { left: centeredX, top: top - height - margin };
  const sides =
    left + right <= viewportWidth ? [rightOf, leftOf] : [leftOf, rightOf];
  const candidates = preferSide
    ? [...sides, below, above]
    : [below, above, ...sides];
  const position = candidates.find(
    ({ left, top }) =>
      left >= margin &&
      top >= margin &&
      left + width <= viewportWidth - margin &&
      top + height <= viewportHeight - margin,
  );
  if (!position) return null;

  const r = Math.min(radius, (right - left) / 2, (bottom - top) / 2);
  const hole = `M${left + r},${top} H${right - r} Q${right},${top} ${right},${top + r} V${bottom - r}
    Q${right},${bottom} ${right - r},${bottom} H${left + r} Q${left},${bottom} ${left},${bottom - r}
    V${top + r} Q${left},${top} ${left + r},${top} Z`;
  return {
    ...position,
    path: `M0,0 H${viewportWidth} V${viewportHeight} H0 Z ${hole}`,
  };
}

export function Onboarding({
  mode,
  resolvedTheme,
  palette,
  radius,
  onThemeChange,
  onPaletteChange,
  onFinish,
}: {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  palette: ThemePalette;
  radius: number;
  onThemeChange: (mode: ThemeMode, origin: HTMLElement) => void;
  onPaletteChange: (palette: ThemePalette, origin: HTMLElement) => void;
  onFinish: () => void;
}) {
  const { language, t, setLanguage } = useI18n();
  const [step, setStep] = useState(0);
  const [welcomeStep, setWelcomeStep] = useState<0 | 1>(0);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const { isMobile } = useSidebar();
  const card = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const modeGroupRef = useRef<HTMLDivElement>(null);
  const paletteGridRef = useRef<HTMLDivElement>(null);
  const paletteRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = steps[step - 1];
  const currentTitle = current ? t(current.titleKey) : '';
  const currentDescription = current ? t(current.descriptionKey) : '';

  useLayoutEffect(() => {
    const element = card.current;
    if (!current || !element) return;
    const target = isMobile ? null : document.querySelector(current.anchor);
    const measure = () => {
      const next = measureSpotlight(
        target,
        element,
        current.preferSide,
        radius,
      );
      setPlacement((previous) =>
        previous?.path === next?.path &&
        previous?.left === next?.left &&
        previous?.top === next?.top
          ? previous
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (target) observer.observe(target);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [current, isMobile, radius, language]);

  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [step, welcomeStep]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onFinish();
      }}
    >
      <DialogContent
        ref={card}
        showCloseButton={false}
        className={
          current
            ? 'onboarding-spotlight bg-card text-card-foreground'
            : 'onboarding-welcome gap-6 bg-card p-6 text-card-foreground sm:p-8'
        }
        data-onboarding={current ? 'spotlight' : 'welcome'}
        data-onboarding-step={step}
        style={
          current && placement
            ? { left: placement.left, top: placement.top, translate: 'none' }
            : undefined
        }
        overlayProps={{
          className: current ? 'onboarding-mask' : undefined,
          children: current && placement && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
            >
              <path
                data-onboarding-hole=""
                fillRule="evenodd"
                className="fill-black/55"
                d={placement.path}
              />
            </svg>
          ),
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document
            .querySelector<HTMLInputElement>('#search-canvas input[name=q]')
            ?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (
            !current ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.nativeEvent.isComposing
          )
            return;
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            const delta = event.key === 'ArrowRight' ? 1 : -1;
            setStep((previous) =>
              Math.max(1, Math.min(steps.length, previous + delta)),
            );
          }
        }}
      >
        {current ? (
          <>
            <DialogHeader
              className="text-left"
              data-onboarding-copy=""
              key={step}
            >
              <p
                className="type-meta tabular-nums text-muted-foreground"
                aria-label={t('onboarding.stepAria', {
                  step,
                  total: steps.length,
                })}
              >
                {step} / {steps.length}
              </p>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {currentTitle}
              </DialogTitle>
              <DialogDescription>{currentDescription}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={onFinish}>
                {t('onboarding.skip')}
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={step === 1}
                  onClick={() => setStep(step - 1)}
                >
                  {t('onboarding.previous')}
                </Button>
                <Button
                  size="sm"
                  onClick={
                    step === steps.length ? onFinish : () => setStep(step + 1)
                  }
                >
                  {step === steps.length
                    ? t('onboarding.finish')
                    : t('onboarding.next')}
                </Button>
              </div>
            </div>
          </>
        ) : welcomeStep === 0 ? (
          <>
            <div className="flex items-center justify-end">
              <div
                role="group"
                aria-label={t('language.quickAria')}
                data-language-quick=""
                className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border/80 bg-muted/40 p-0.5"
              >
                <button
                  type="button"
                  className={cn(
                    'inline-flex h-6 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                    language === 'zh-CN'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  aria-label={t('language.zh')}
                  aria-pressed={language === 'zh-CN'}
                  onClick={() => setLanguage('zh-CN')}
                >
                  中
                </button>
                <button
                  type="button"
                  className={cn(
                    'inline-flex h-6 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                    language === 'en'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                  aria-label={t('language.en')}
                  aria-pressed={language === 'en'}
                  onClick={() => setLanguage('en')}
                >
                  EN
                </button>
              </div>
            </div>
            <DialogHeader
              key="welcome-0"
              data-onboarding-copy=""
              className="items-center py-4 text-center sm:py-6"
            >
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                <span className="sr-only">{t('onboarding.welcomeTitle')} </span>
                <span
                  className="inline-flex items-center justify-center gap-3.5 text-foreground"
                  data-onboarding-lockup=""
                >
                  <img
                    src={oripelIcon}
                    alt=""
                    width={192}
                    height={192}
                    draggable={false}
                    className="size-[3.25rem] shrink-0 select-none"
                  />
                  <span className="font-['Bruno_Ace',sans-serif] text-[2.875rem]/[1.15] font-normal">
                    Oripel
                  </span>
                </span>
              </DialogTitle>
              <DialogDescription className="sr-only">
                {t('onboarding.welcomeDescription')}
              </DialogDescription>
              <div
                className="flex items-center justify-center gap-1.5 pt-3"
                aria-hidden="true"
              >
                <span className="h-1.5 w-4 rounded-full bg-foreground/70 transition-all" />
                <span className="size-1.5 rounded-full bg-foreground/20 transition-all" />
              </div>
            </DialogHeader>
            <DialogFooter className="gap-2.5 pt-1 sm:justify-between">
              <Button variant="ghost" onClick={onFinish}>
                {t('onboarding.skip')}
              </Button>
              <Button onClick={() => setWelcomeStep(1)}>
                {t('onboarding.continue')} <ArrowRight />
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader
              key="welcome-1"
              data-onboarding-copy=""
              className="text-left"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <DialogTitle
                    ref={title}
                    tabIndex={-1}
                    className="text-lg font-semibold tracking-tight outline-none"
                  >
                    {t('onboarding.lookTitle')}
                  </DialogTitle>
                  <DialogDescription>
                    {t('onboarding.lookDescription')}
                  </DialogDescription>
                </div>
                <div
                  className="flex shrink-0 items-center gap-1.5 pt-2"
                  aria-hidden="true"
                >
                  <span className="size-1.5 rounded-full bg-foreground/20 transition-all" />
                  <span className="h-1.5 w-4 rounded-full bg-foreground/70 transition-all" />
                </div>
              </div>
            </DialogHeader>
            <div
              key="welcome-1-body"
              data-onboarding-copy=""
              className="space-y-3"
            >
              <ToggleGroup
                ref={modeGroupRef}
                type="single"
                spacing={0}
                value={mode}
                onValueChange={(value) => {
                  const selected = THEME_MODES.find(({ id }) => id === value);
                  if (!selected) return;
                  const origin =
                    modeGroupRef.current?.querySelector<HTMLElement>(
                      `[data-theme-option="${selected.id}"]`,
                    ) ?? modeGroupRef.current;
                  if (origin) onThemeChange(selected.id, origin);
                }}
                className="appearance-segments"
                aria-label={t('onboarding.themeGroup')}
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
              <div
                ref={paletteGridRef}
                role="radiogroup"
                aria-label={t('onboarding.paletteGroup')}
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              >
                {PRIMARY_PALETTES.map((item, index) => {
                  const selected = item.id === palette;
                  const hasSelectedPrimary = PRIMARY_PALETTES.some(
                    (entry) => entry.id === palette,
                  );
                  const colors = item.swatches[resolvedTheme];
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        paletteRefs.current[index] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={
                        selected || (!hasSelectedPrimary && index === 0)
                          ? 0
                          : -1
                      }
                      data-theme-palette-option={item.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                        selected
                          ? 'border-foreground/45 bg-accent/70 text-foreground'
                          : 'border-border/80 bg-background/40 text-muted-foreground hover:bg-accent/45 hover:text-foreground',
                      )}
                      onClick={(event) =>
                        onPaletteChange(item.id, event.currentTarget)
                      }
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
                        const nextIndex =
                          (index + delta + PRIMARY_PALETTES.length) %
                          PRIMARY_PALETTES.length;
                        const nextPalette = PRIMARY_PALETTES[nextIndex]!;
                        const nextElement = paletteRefs.current[nextIndex];
                        if (nextElement) {
                          onPaletteChange(nextPalette.id, nextElement);
                          nextElement.focus({ preventScroll: true });
                        }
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
                })}
              </div>
            </div>
            <DialogFooter className="gap-2.5 pt-1 sm:justify-between">
              <Button variant="ghost" onClick={() => setWelcomeStep(0)}>
                {t('onboarding.previous')}
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                <Button variant="ghost" onClick={onFinish}>
                  {t('onboarding.directStart')}
                </Button>
                <Button onClick={() => setStep(1)}>
                  {t('onboarding.startTour')} <ArrowRight />
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
