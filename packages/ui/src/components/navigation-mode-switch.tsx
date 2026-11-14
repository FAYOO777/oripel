import { Search, Settings2, Sparkles } from 'lucide-react';
import type { IslandMode } from './primary-island';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from './sidebar';

const modes = [
  { mode: 'settings', label: '设置', name: '设置', Icon: Settings2 },
  { mode: 'ai', label: 'AI', name: 'AI 助手', Icon: Sparkles },
  { mode: 'home', label: '搜索', name: '搜索', Icon: Search },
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
      {modes.map(({ mode: target, label, name, Icon }) => (
        <SidebarMenuItem key={target} className="min-w-0">
          <SidebarMenuButton
            asChild={!onModeChange}
            className="justify-center gap-1 px-1 hover:bg-sidebar-accent/50 data-[active=true]:hover:bg-sidebar-accent [&>span:last-child]:overflow-visible [&>span:last-child]:text-clip"
            isActive={mode === target}
            {...(onModeChange
              ? {
                  type: 'button' as const,
                  'aria-label': name,
                  'aria-pressed': mode === target,
                  'data-ai-trigger': target === 'ai' ? '' : undefined,
                  onClick: () => onModeChange(target),
                }
              : {})}
          >
            {onModeChange ? (
              <>
                <Icon className="text-muted-foreground" aria-hidden="true" />
                <span>{label}</span>
              </>
            ) : (
              <span>
                <Icon className="text-muted-foreground" aria-hidden="true" />
                <span>{label}</span>
              </span>
            )}
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
