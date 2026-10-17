import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  ChevronRight,
  Code2,
  Folder,
  Globe,
  NotebookPen,
  PenTool,
  Play,
  Triangle,
  type LucideIcon,
} from 'lucide-react';
import {
  BOOKMARK_FOLDERS,
  FAVORITE_CATEGORIES,
  FAVORITES,
} from '@fff/core/navigation';
import { Button } from './button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from './resizable';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';

const SITE_ICONS: Record<string, LucideIcon> = {
  GitHub: Code2,
  Notion: NotebookPen,
  Figma: PenTool,
  YouTube: Play,
  Vercel: Triangle,
};

function ResourceNavigation({ footer }: { footer: ReactNode }) {
  const { setOpenMobile } = useSidebar();
  const [openFolders, setOpenFolders] = useState(() => new Set(['workspace']));
  const onNavigate = () => setOpenMobile(false);

  return (
    <>
      <SidebarHeader className="flex-row items-center justify-between px-4 py-3">
        <a
          href="/"
          className="rounded-sm text-[15px] leading-5 font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
        >
          FFF Start
        </a>
        <SidebarTrigger className="md:hidden" aria-label="关闭资源导航" />
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ResizablePanelGroup orientation="vertical">
          <ResizablePanel id="favorites" defaultSize="60%" minSize={120}>
            <Tabs defaultValue="all" className="h-full min-h-0 gap-1 px-2">
              <TabsList
                className="mx-1 shrink-0 gap-1 rounded-full bg-transparent p-0"
                aria-label="常用网站分类"
              >
                {FAVORITE_CATEGORIES.map((category) => (
                  <TabsTrigger
                    key={category.id}
                    value={category.id}
                    className="rounded-full border-0 px-2.5 text-[13px] focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none dark:data-[state=active]:bg-sidebar-accent"
                  >
                    {category.name}
                  </TabsTrigger>
                ))}
              </TabsList>
              {FAVORITE_CATEGORIES.map((category) => (
                <TabsContent
                  key={category.id}
                  value={category.id}
                  className="min-h-0 overflow-y-auto py-2"
                >
                  <SidebarMenu>
                    {FAVORITES.filter(
                      (site) =>
                        category.id === 'all' || site.category === category.id,
                    ).map((site) => {
                      const Icon = SITE_ICONS[site.name] ?? Globe;
                      return (
                        <SidebarMenuItem key={site.url}>
                          <SidebarMenuButton asChild>
                            <a href={site.url} onClick={onNavigate}>
                              <Icon className="text-muted-foreground" />
                              <span>{site.name}</span>
                            </a>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </TabsContent>
              ))}
            </Tabs>
          </ResizablePanel>
          <ResizableHandle
            aria-label="调整网站与书签区域高度"
            className="mx-3 aria-[orientation=horizontal]:w-auto"
          />
          <ResizablePanel id="bookmarks" defaultSize="40%" minSize={140}>
            <section className="h-full overflow-y-auto" aria-label="书签文件夹">
              <SidebarGroup>
                <SidebarGroupLabel className="text-[13px] text-muted-foreground">
                  书签
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {BOOKMARK_FOLDERS.map((folder) => (
                      <Collapsible
                        key={folder.id}
                        asChild
                        open={openFolders.has(folder.id)}
                        onOpenChange={(open) => {
                          setOpenFolders((current) => {
                            const next = new Set(current);
                            if (open) next.add(folder.id);
                            else next.delete(folder.id);
                            return next;
                          });
                        }}
                      >
                        <SidebarMenuItem className="group/folder">
                          <CollapsibleTrigger asChild>
                            <SidebarMenuButton
                              aria-label={folder.name}
                              className="font-medium"
                            >
                              <Folder className="text-muted-foreground" />
                              <span>{folder.name}</span>
                              <ChevronRight className="ml-auto text-muted-foreground transition-transform group-data-[state=open]/folder:rotate-90 motion-reduce:transition-none" />
                            </SidebarMenuButton>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <SidebarMenuSub>
                              {folder.links.map((site) => (
                                <SidebarMenuSubItem key={site.url}>
                                  <SidebarMenuSubButton
                                    asChild
                                    className="text-sidebar-foreground/85"
                                  >
                                    <a href={site.url} onClick={onNavigate}>
                                      <span>{site.name}</span>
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
            </section>
          </ResizablePanel>
        </ResizablePanelGroup>
      </SidebarContent>
      <SidebarSeparator className="data-[orientation=horizontal]:w-auto" />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>{footer}</SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}

export function ResourceLayout({
  children,
  footer,
}: {
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <SidebarProvider
      open
      className="resource-layout"
      style={{ '--sidebar-width': 'var(--navigation-width)' } as CSSProperties}
    >
      <Button
        asChild
        className="sr-only z-50 focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        <a href="#search-canvas">跳到搜索</a>
      </Button>
      <Sidebar
        variant="floating"
        role="complementary"
        aria-label="资源侧边栏"
        mobileLabel="FFF Start"
      >
        <ResourceNavigation footer={footer} />
      </Sidebar>
      {children}
    </SidebarProvider>
  );
}
