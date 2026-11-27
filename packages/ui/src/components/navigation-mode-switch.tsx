import { useRef } from 'react';
import { BotMessageSquare, Search, Settings2 } from 'lucide-react';
import { useSlidingIndicator } from '../hooks/use-sliding-indicator';
import type { IslandMode } from './primary-island';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';

const modes = [
  { mode: 'settings', name: '设置', Icon: Settings2 },
  { mode: 'ai', name: 'Pel', Icon: BotMessageSquare },
  { mode: 'home', name: '搜索', Icon: Search },
] as const;
const mirroredModes = [...modes].reverse();

// Without a callback this is presentation only, including in interactive previews.
export function NavigationModeSwitch({
  mode,
  mirrored = false,
  onModeChange,
}: {
  mode: IslandMode;
  mirrored?: boolean;
  onModeChange?: (mode: IslandMode) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { pill } = useSlidingIndicator(
    list,
    mode,
    '[data-sidebar=menu-button]',
    '[data-sidebar=menu-button][data-active=true]',
    { scaled: !onModeChange },
  );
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
        ({ mode: target, name, Icon }) => (
          <SidebarMenuItem
            key={target}
            className="z-10 min-w-0"
            data-navigation-mode={target}
          >
            <SidebarMenuButton
              asChild={!onModeChange}
              className="justify-center px-1 hover:bg-sidebar-accent/50 data-[active=true]:bg-transparent data-[active=true]:hover:bg-transparent data-[active=true]:active:bg-transparent"
              isActive={mode === target}
              {...(onModeChange
                ? {
                    tooltip: {
                      children: name,
                      hidden: false,
                      side: 'top' as const,
                    },
                    type: 'button' as const,
                    'aria-label': name,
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
                  <Icon className="text-muted-foreground" aria-hidden="true" />
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        ),
      )}
    </SidebarMenu>
  );
}
