import { useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Folder,
  Globe,
  MousePointer2,
  NotebookPen,
  PanelLeft,
  PenTool,
  Pin,
  Play,
  Triangle,
} from 'lucide-react';
import { BOOKMARK_FOLDERS, FAVORITES } from '@fff/core/navigation';
import type { SidebarMode } from '@fff/core/preferences';
import { Avatar, AvatarFallback } from './avatar';
import { Button } from './button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from './sidebar';

const SITE_ICONS = {
  GitHub: Code2,
  Notion: NotebookPen,
  Figma: PenTool,
  YouTube: Play,
  Vercel: Triangle,
};
const MODES = [
  { id: 'pinned', name: '固定展开', icon: Pin },
  { id: 'hover', name: '悬停展开', icon: MousePointer2 },
  { id: 'collapsed', name: '仅图标', icon: PanelLeft },
] as const;

function ResourceNavigation({
  mode,
  onModeChange,
  onMenuOpenChange,
}: {
  mode: SidebarMode;
  onModeChange: (mode: SidebarMode) => void;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const { open, isMobile, setOpenMobile } = useSidebar();
  const [openFolders, setOpenFolders] = useState<Set<string>>(
    () => new Set(['workspace']),
  );
  const compact = !isMobile && !open;
  const pointerMenuSelection = useRef(false);
  const activeMode = MODES.find(({ id }) => id === mode) ?? MODES[0];

  function changeFolder(id: string, nextOpen: boolean) {
    if (compact) onModeChange('pinned');
    setOpenFolders((current) => {
      const next = new Set(current);
      if (compact || nextOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <>
      <SidebarHeader>
        <div className="flex items-center justify-between gap-2">
          <SidebarMenu className="group-data-[collapsible=icon]:hidden">
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <a href="/" aria-label="FFF Start">
                  <Avatar size="sm">
                    <AvatarFallback>F</AvatarFallback>
                  </Avatar>
                  <span>FFF Start</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <SidebarTrigger
            aria-label={
              isMobile ? '关闭资源导航' : open ? '折叠侧边栏' : '展开侧边栏'
            }
          />
        </div>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <nav aria-label="网站与书签">
          <SidebarGroup>
            <SidebarGroupLabel>常用网站</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {FAVORITES.map((site) => {
                  const Icon =
                    SITE_ICONS[site.name as keyof typeof SITE_ICONS] ?? Globe;
                  return (
                    <SidebarMenuItem key={site.url}>
                      <SidebarMenuButton tooltip={site.name} asChild>
                        <a
                          href={site.url}
                          aria-label={site.name}
                          onClick={() => setOpenMobile(false)}
                        >
                          <Icon />
                          <span>{site.name}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>书签</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {BOOKMARK_FOLDERS.map((folder) => (
                  <Collapsible
                    key={folder.id}
                    asChild
                    className="group/folder"
                    open={!compact && openFolders.has(folder.id)}
                    onOpenChange={(value) => changeFolder(folder.id, value)}
                  >
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                          tooltip={folder.name}
                          aria-label={folder.name}
                        >
                          <Folder />
                          <span>{folder.name}</span>
                          <ChevronRight className="ml-auto transition-transform group-data-[state=open]/folder:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {folder.links.map((site) => (
                            <SidebarMenuSubItem key={site.url}>
                              <SidebarMenuSubButton asChild>
                                <a
                                  href={site.url}
                                  onClick={() => setOpenMobile(false)}
                                >
                                  {site.name}
                                </a>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter className="hidden md:flex">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu onOpenChange={onMenuOpenChange}>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton tooltip="侧边栏模式" aria-label="侧边栏模式">
                  <activeMode.icon />
                  <span>{activeMode.name}</span>
                  <ChevronDown className="ml-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="right"
                align="end"
                onPointerDownCapture={() => {
                  pointerMenuSelection.current = true;
                }}
                onKeyDownCapture={() => {
                  pointerMenuSelection.current = false;
                }}
                onCloseAutoFocus={(event) => {
                  if (pointerMenuSelection.current) {
                    event.preventDefault();
                    pointerMenuSelection.current = false;
                  }
                }}
              >
                <DropdownMenuLabel>侧边栏模式</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={mode}
                  onValueChange={(value) => onModeChange(value as SidebarMode)}
                >
                  {MODES.map((option) => (
                    <DropdownMenuRadioItem key={option.id} value={option.id}>
                      <option.icon />
                      {option.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}

export function ResourceLayout({
  mode,
  onModeChange,
  children,
}: {
  mode: SidebarMode;
  onModeChange: (mode: SidebarMode) => void;
  children: ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const expanded =
    mode === 'pinned' || (mode === 'hover' && (hovered || focused || menuOpen));

  function changeMenuOpen(open: boolean) {
    setMenuOpen(open);
    if (!open) setHovered(sidebarRef.current?.matches(':hover') ?? false);
  }

  return (
    <SidebarProvider
      open={expanded}
      onOpenChange={(open) => onModeChange(open ? 'pinned' : 'collapsed')}
    >
      <Button
        asChild
        className="sr-only focus:not-sr-only focus:absolute focus:z-50"
      >
        <a href="#search-canvas">跳转到搜索</a>
      </Button>
      <Sidebar
        ref={sidebarRef}
        collapsible="icon"
        temporaryOverlay={mode === 'hover'}
        mobileLabel="FFF Start"
        role="complementary"
        aria-label="资源侧边栏"
        data-expanded={expanded}
        onPointerEnter={(event) => {
          if (
            event.pointerType === 'mouse' &&
            event.target instanceof Node &&
            event.currentTarget.contains(event.target)
          )
            setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={(event) => {
          // Portalled menu focus must not count as focus inside the sidebar.
          if (event.currentTarget.contains(event.target))
            setFocused(event.target.matches(':focus-visible'));
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <ResourceNavigation
          mode={mode}
          onModeChange={onModeChange}
          onMenuOpenChange={changeMenuOpen}
        />
      </Sidebar>
      {children}
    </SidebarProvider>
  );
}
