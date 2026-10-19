import type { ComponentProps } from 'react';
import type { BackgroundId } from '@fff/core/preferences';
import { DEFAULT_GREETING } from '@fff/core/defaults';
import mistyLake from '../assets/misty-lake.webp';
import { cn } from '../lib/utils';

// Presentation only: no preferences subscription, viewport listener or focus effect.
export function HomeCanvas({
  background,
  wallpaperClassName = 'absolute',
  wallpaperTestId,
  className,
  style,
  children,
  ...props
}: ComponentProps<'div'> & {
  background: BackgroundId;
  wallpaperClassName?: string;
  wallpaperTestId?: string;
}) {
  return (
    <div
      className={cn('relative isolate', className)}
      style={{
        backgroundColor: `var(--canvas-${background === 'lake' ? 'ink' : background})`,
        ...style,
      }}
      {...props}
    >
      {background === 'lake' && (
        <div
          data-home-wallpaper=""
          data-testid={wallpaperTestId}
          className={cn('inset-0 -z-10 bg-cover bg-center', wallpaperClassName)}
          style={{
            backgroundImage: `linear-gradient(#0d14164d, #0d14164d), url(${mistyLake})`,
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
