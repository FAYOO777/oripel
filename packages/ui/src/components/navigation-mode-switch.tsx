import { BotMessageSquare, Search, Settings2 } from 'lucide-react';
import type { IslandMode } from './primary-island';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';

const modes = [
  { mode: 'settings', name: '设置', Icon: Settings2 },
  { mode: 'ai', name: 'Pel', Icon: BotMessageSquare },
  { mode: 'home', name: '搜索', Icon: Search },
] as const;

// Without a callback this is presentation only, including in interactive previews.
export function NavigationModeSwitch({
  mode,
  onModeChange,
}: {
  mode: IslandMode;
  onModeChange?: (mode: IslandMode) => void;
}) {
  return (
    <SidebarMenu className="grid grid-cols-3 gap-1" data-mode-switch="">
      {modes.map(({ mode: target, name, Icon }) => (
        <SidebarMenuItem key={target} className="min-w-0">
          <SidebarMenuButton
            asChild={!onModeChange}
            className="justify-center px-1 hover:bg-sidebar-accent/50 data-[active=true]:hover:bg-sidebar-accent"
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
      ))}
    </SidebarMenu>
  );
}
