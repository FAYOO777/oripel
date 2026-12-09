import { useLayoutEffect, useRef } from 'react';
import type { NavigationSide } from '@oripel/core/preferences';
import { BotMessageSquare, Search, Settings2 } from 'lucide-react';
import { useSlidingIndicator } from '../hooks/use-sliding-indicator';
import { useReducedMotion } from '../lib/category-motion';
import { useI18n } from '../lib/use-i18n';
import type { MessageKey } from '@oripel/core/i18n';
import {
  cancelFlip,
  playHorizontalFlip,
  captureHorizontalFlip,
  type FlipSnapshot,
} from '../lib/motion';
import type { IslandMode } from './primary-island';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';

const modes = [
  { mode: 'settings', name: 'mode.settings', Icon: Settings2 },
  { mode: 'ai', name: 'mode.ai', Icon: BotMessageSquare },
  { mode: 'home', name: 'mode.search', Icon: Search },
] as const satisfies readonly {
  mode: IslandMode;
  name: MessageKey;
  Icon: typeof Settings2;
}[];
const mirroredModes = [...modes].reverse();

// Without a callback this is presentation only, including in interactive previews.
export function NavigationModeSwitch({
  mode,
  mirrored = false,
  navigationSide,
  onModeChange,
}: {
  mode: IslandMode;
  mirrored?: boolean;
  navigationSide?: NavigationSide;
  onModeChange?: (mode: IslandMode) => void;
}) {
  const { t } = useI18n();
  const list = useRef<HTMLUListElement>(null);
  const reduce = useReducedMotion();
  const previous = useRef({ mirrored, navigationSide });
  const pendingFlip = useRef<FlipSnapshot[]>([]);
  const forceMove = useRef(false);
  const flipping = useRef(false);
  const flipGeneration = useRef(0);
  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const items = node.querySelectorAll<HTMLElement>('[data-navigation-mode]');
    if (
      previous.current.mirrored !== mirrored &&
      previous.current.navigationSide === 'right' &&
      navigationSide === 'right'
    ) {
      pendingFlip.current = captureHorizontalFlip(items);
      forceMove.current = true;
    } else if (reduce || previous.current.mirrored !== mirrored) {
      for (const item of items) cancelFlip(item);
    }
    // React can reorder the keyed buttons before this effect. Explicit grid
    // placement keeps their old visual order until after the live snapshot.
    if (node.dataset.mirrored !== String(mirrored))
      node.dataset.mirrored = String(mirrored);
  });
  const { pill, align } = useSlidingIndicator(
    list,
    mode,
    '[data-sidebar=menu-button]',
    '[data-sidebar=menu-button][data-active=true]',
    {
      scaled: !onModeChange,
      batchMovement: Boolean(onModeChange),
      forceMove,
      skipObserver: flipping,
    },
  );
  useLayoutEffect(() => {
    const mirroredChanged = previous.current.mirrored !== mirrored;
    forceMove.current = false;
    previous.current = { mirrored, navigationSide };
    if (pendingFlip.current.length > 0) {
      const snapshots = pendingFlip.current;
      pendingFlip.current = [];
      const generation = ++flipGeneration.current;
      flipping.current = !reduce;
      playHorizontalFlip(snapshots, 'content', reduce, () => {
        if (flipGeneration.current !== generation) return;
        flipping.current = false;
        // A resize during playback may have moved the final button target.
        align();
      });
    } else {
      if (reduce) flipping.current = false;
      if (mirroredChanged) align();
    }
  }, [mirrored, navigationSide, reduce, align]);
  useLayoutEffect(() => {
    const node = list.current;
    return () => {
      flipGeneration.current += 1;
      flipping.current = false;
      for (const item of node?.querySelectorAll<HTMLElement>(
        '[data-navigation-mode]',
      ) ?? [])
        cancelFlip(item);
    };
  }, []);
  return (
    <SidebarMenu
      ref={list}
      className="relative grid grid-cols-3 gap-1"
      data-mode-switch=""
    >
      <li
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 size-0"
      >
        <span
          ref={pill}
          data-mode-indicator=""
          className="absolute top-0 left-0 rounded-md bg-sidebar-accent"
        />
      </li>
      {(mirrored ? mirroredModes : modes).map(
        ({ mode: target, name, Icon }) => {
          const label = t(name);
          return (
            <SidebarMenuItem
              key={target}
              className="z-10 min-w-0"
              data-navigation-mode={target}
            >
              <SidebarMenuButton
                asChild={!onModeChange}
                className="justify-center px-1 hover:bg-sidebar-accent/45 data-[active=true]:bg-transparent data-[active=true]:hover:bg-transparent data-[active=true]:active:bg-transparent"
                isActive={mode === target}
                {...(onModeChange
                  ? {
                      tooltip: {
                        children: label,
                        hidden: false,
                        side: 'top' as const,
                      },
                      type: 'button' as const,
                      'aria-label': label,
                      'aria-pressed': mode === target,
                      'data-ai-trigger': target === 'ai' ? '' : undefined,
                      onClick: () => onModeChange(target),
                    }
                  : {})}
              >
                {onModeChange ? (
                  <Icon className="text-muted-foreground" aria-hidden="true" />
                ) : (
                  <span>
                    <Icon
                      className="text-muted-foreground"
                      aria-hidden="true"
                    />
                  </span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        },
      )}
    </SidebarMenu>
  );
}
