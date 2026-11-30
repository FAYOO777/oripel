import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type {
  ResolvedTheme,
  ThemeMode,
  ThemePalette,
} from '@oripel/core/theme';
import { PRIMARY_PALETTES, THEME_MODES } from '../lib/theme-options';
import { Button } from './button';
import { useSidebar } from './sidebar';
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
    title: '搜索岛',
    description: '切换搜索引擎后输入关键词，或直接输入网址跳转。',
    preferSide: false,
  },
  {
    anchor: `${sidebar} [data-slot='sidebar-inner']`,
    title: '导航岛与展开看板',
    description:
      '在这里收纳常用网站分类和浏览器原生书签。点击导航岛顶部的展开按钮，即可打开半屏全分类看板。',
    preferSide: true,
  },
  {
    anchor: `${sidebar} [data-navigation-mode='settings'] button`,
    title: '外观与设置',
    description:
      '选择 12 套主题、底纹、壁纸和字标字体，调整导航岛左右布局。也可以导出本地备份和检查备份文件。',
    preferSide: true,
  },
  {
    anchor: `${sidebar} [data-navigation-mode='ai'] button`,
    title: 'Pel 助手',
    description:
      'Pel 可帮你查找和整理本机网站与书签。它完全可选，填入自己的 DeepSeek API Key 即可启用，未配置时起始页照常使用。',
    preferSide: true,
  },
] as const;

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
  const [step, setStep] = useState(0);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const { isMobile } = useSidebar();
  const card = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const current = steps[step - 1];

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
  }, [current, isMobile, radius]);

  useLayoutEffect(() => {
    if (step > 0) title.current?.focus({ preventScroll: true });
  }, [step]);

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
            : 'onboarding-welcome bg-card text-card-foreground'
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
                aria-label={`第 ${step} 步，共 ${steps.length} 步`}
              >
                {step} / {steps.length}
              </p>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {current.title}
              </DialogTitle>
              <DialogDescription>{current.description}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={onFinish}>
                跳过
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={step === 1}
                  onClick={() => setStep(step - 1)}
                >
                  上一步
                </Button>
                <Button
                  size="sm"
                  onClick={
                    step === steps.length ? onFinish : () => setStep(step + 1)
                  }
                >
                  {step === steps.length ? '开始使用' : '下一步'}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            <DialogHeader className="text-left">
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                <span className="sr-only">欢迎使用 </span>
                <span className="brand-wordmark">Oripel</span>
              </DialogTitle>
              <DialogDescription>
                本地优先、安静克制的浏览器起始页。
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-y border-border py-3">
              <div
                role="group"
                aria-label="外观模式"
                className="flex flex-wrap gap-1"
              >
                {THEME_MODES.map(({ id, label }) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={id === mode ? 'secondary' : 'ghost'}
                    aria-pressed={id === mode}
                    onClick={(event) => onThemeChange(id, event.currentTarget)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div
                role="group"
                aria-label="精选配色"
                className="flex flex-wrap items-center gap-1"
              >
                {PRIMARY_PALETTES.slice(0, 4).map(({ id, label, swatches }) => (
                  <Button
                    key={id}
                    size="icon-sm"
                    variant={id === palette ? 'secondary' : 'ghost'}
                    aria-label={label}
                    aria-pressed={id === palette}
                    onClick={(event) =>
                      onPaletteChange(id, event.currentTarget)
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="size-4 rounded-full border border-foreground/20"
                      style={{ backgroundColor: swatches[resolvedTheme][2] }}
                    />
                  </Button>
                ))}
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={onFinish}>
                直接开始
              </Button>
              <Button onClick={() => setStep(1)}>
                开始 30 秒导览 <ArrowRight />
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
