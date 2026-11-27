import {
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
} from 'react';
import type { BackgroundId } from '@oripel/core/preferences';
import {
  DEFAULT_PATTERN,
  DEFAULT_PATTERN_OPACITY,
  WALLPAPER_OVERLAY_MAX,
  parseBackgroundSettings,
  solidForeground,
  type BackgroundSettings,
} from '@oripel/core/background';
import { canvasPatternStyle } from '../lib/background-patterns';
import { cn } from '../lib/utils';
import type { BackgroundTransition } from '../hooks/use-background-transition';

const emptyLayers: ReturnType<BackgroundTransition['getSnapshot']> = [];
const subscribeEmpty = () => () => {};
const getEmpty = () => emptyLayers;

function wallpaperLayerStyle(
  url: string,
  overlay: number,
  blur: number,
): CSSProperties {
  const tint = `rgb(var(--wallpaper-overlay-rgb) / ${Math.max(0, Math.min(WALLPAPER_OVERLAY_MAX, overlay)) / 100})`;
  return {
    backgroundImage: `linear-gradient(${tint}, ${tint}), url("${url}")`,
    ...(blur > 0
      ? {
          // The blurred image must extend beyond the viewport; this only
          // expands the background layer and leaves layout dimensions intact.
          filter: `blur(${blur}px)`,
          inset: `${-Math.ceil(blur * 3)}px`,
        }
      : {}),
  };
}

// Presentation only: no preferences subscription, viewport listener or focus effect.
export function HomeCanvas({
  background,
  settings,
  resolvedColor,
  wallpaperUrl = '',
  wallpaperClassName = 'absolute',
  wallpaperTestId,
  scene,
  className,
  style,
  children,
  ...props
}: ComponentProps<'div'> & {
  background: BackgroundId;
  settings?: BackgroundSettings;
  resolvedColor?: string;
  wallpaperUrl?: string;
  wallpaperClassName?: string;
  wallpaperTestId?: string;
  scene?: BackgroundTransition;
}) {
  const layers = useSyncExternalStore(
    scene?.subscribe ?? subscribeEmpty,
    scene?.getSnapshot ?? getEmpty,
  );
  const effective = settings ?? parseBackgroundSettings(undefined, background);
  const wallpaper = effective.mode === 'wallpaper' && Boolean(wallpaperUrl);
  const wallpaperOverlay = effective.wallpaperOverlay;
  const wallpaperBlur = effective.wallpaperBlur;
  const pattern = effective.pattern ?? DEFAULT_PATTERN;
  const patternOpacity = effective.patternOpacity ?? DEFAULT_PATTERN_OPACITY;
  const patternInk = solidForeground(resolvedColor ?? effective.color);
  const bindCanvas = useCallback(
    (node: HTMLDivElement | null) =>
      node && scene ? scene.attachCanvas(node) : undefined,
    [scene],
  );
  useLayoutEffect(() => {
    scene?.refreshContrast();
  }, [scene, wallpaperOverlay, wallpaperBlur]);
  // Loading/fallback still shows the old decoded surface. Change its overlay
  // and greeting shadow only when the actual custom image is ready as well.
  return (
    <div
      ref={bindCanvas}
      className={cn('relative isolate', className)}
      style={
        {
          backgroundColor: scene
            ? 'var(--background-scene-color, var(--canvas-ink))'
            : wallpaper
              ? 'var(--canvas-ink)'
              : effective.color,
          '--canvas-foreground': scene
            ? 'var(--background-scene-foreground, #ffffff)'
            : wallpaper
              ? 'var(--wallpaper-foreground)'
              : solidForeground(effective.color),
          '--canvas-text-shadow': scene
            ? 'var(--background-scene-shadow, none)'
            : wallpaper
              ? 'var(--wallpaper-text-shadow)'
              : 'none',
          '--wallpaper-overlay-strength': wallpaperOverlay,
          '--wallpaper-blur': wallpaperBlur,
          ...style,
        } as CSSProperties
      }
      data-background-mode={wallpaper ? 'wallpaper' : 'solid'}
      {...props}
    >
      {scene
        ? layers.map((layer, index) => (
            <div
              key={layer.id}
              ref={(node) =>
                node ? scene.attachLayer(layer, node) : undefined
              }
              data-background-layer={layer.mode}
              data-background-layer-id={layer.id}
              data-home-wallpaper={
                layer.mode === 'wallpaper' && index === layers.length - 1
                  ? ''
                  : undefined
              }
              data-testid={
                layer.mode === 'wallpaper' && index === layers.length - 1
                  ? wallpaperTestId
                  : undefined
              }
              className={cn(
                'home-background-layer inset-0 -z-10 bg-cover bg-center',
                wallpaperClassName,
              )}
              style={
                layer.mode === 'wallpaper'
                  ? wallpaperLayerStyle(
                      layer.url,
                      wallpaperOverlay,
                      wallpaperBlur,
                    )
                  : undefined
              }
              aria-hidden="true"
            />
          ))
        : wallpaper && (
            <div
              data-home-wallpaper=""
              data-testid={wallpaperTestId}
              className={cn(
                'inset-0 -z-10 bg-cover bg-center',
                wallpaperClassName,
              )}
              style={wallpaperLayerStyle(
                wallpaperUrl,
                wallpaperOverlay,
                wallpaperBlur,
              )}
              aria-hidden="true"
            />
          )}
      {!wallpaper && pattern !== 'none' && (
        <div
          data-canvas-pattern={pattern}
          className={cn(
            'pointer-events-none inset-0 -z-10',
            wallpaperClassName,
          )}
          style={{
            ...canvasPatternStyle(pattern, patternInk, false),
            opacity: patternOpacity / 100,
          }}
          aria-hidden="true"
        />
      )}
      {children}
    </div>
  );
}

export function HomeGreeting(
  props: ComponentProps<'h1'> & { scene?: BackgroundTransition | undefined },
) {
  const { scene, ...rest } = props;
  const previousRef = useRef(props.children);
  useLayoutEffect(() => {
    if (previousRef.current !== props.children) {
      previousRef.current = props.children;
      scene?.refreshContrast();
    }
  }, [props.children, scene]);
  return (
    <h1
      {...rest}
      data-home-greeting=""
      className={cn(
        'search-greeting text-center type-display max-sm:text-xl max-sm:leading-[1.4] text-canvas-foreground',
        props.className,
      )}
    />
  );
}
