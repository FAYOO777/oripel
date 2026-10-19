import type { ComponentProps, CSSProperties } from 'react';
import type { BackgroundId } from '@fff/core/preferences';
import {
  parseBackgroundSettings,
  solidForeground,
  type BackgroundSettings,
} from '@fff/core/background';
import { DEFAULT_GREETING } from '@fff/core/defaults';
import mistyLake from '../assets/misty-lake.webp';
import { cn } from '../lib/utils';

// Presentation only: no preferences subscription, viewport listener or focus effect.
export function HomeCanvas({
  background,
  settings,
  wallpaperUrl = mistyLake,
  wallpaperClassName = 'absolute',
  wallpaperTestId,
  className,
  style,
  children,
  ...props
}: ComponentProps<'div'> & {
  background: BackgroundId;
  settings?: BackgroundSettings;
  wallpaperUrl?: string;
  wallpaperClassName?: string;
  wallpaperTestId?: string;
}) {
  const effective = settings ?? parseBackgroundSettings(undefined, background);
  const wallpaper = effective.mode === 'wallpaper';
  // Loading/fallback still shows the old decoded surface. Change its overlay
  // and greeting shadow only when the actual custom image is ready as well.
  const customWallpaper = wallpaper && wallpaperUrl !== mistyLake;
  return (
    <div
      className={cn('relative isolate', className)}
      style={
        {
          backgroundColor: wallpaper ? 'var(--canvas-ink)' : effective.color,
          '--canvas-foreground': wallpaper
            ? '#ffffff'
            : solidForeground(effective.color),
          '--canvas-text-shadow': customWallpaper
            ? '0 1px 3px #000, 0 0 8px #0008'
            : 'none',
          ...style,
        } as CSSProperties
      }
      data-background-mode={effective.mode}
      {...props}
    >
      {wallpaper && (
        <div
          data-home-wallpaper=""
          data-testid={wallpaperTestId}
          className={cn('inset-0 -z-10 bg-cover bg-center', wallpaperClassName)}
          style={{
            backgroundImage: `linear-gradient(${customWallpaper ? '#0d141680, #0d141680' : '#0d14164d, #0d14164d'}), url("${wallpaperUrl}")`,
          }}
          aria-hidden="true"
        />
      )}
      {children}
    </div>
  );
}

export function HomeGreeting(props: ComponentProps<'h1'>) {
  return (
    <h1
      {...props}
      className={cn(
        'search-greeting text-center text-xl font-normal tracking-wide text-canvas-foreground sm:text-2xl',
        props.className,
      )}
    >
      {DEFAULT_GREETING}
    </h1>
  );
}
