import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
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
  categorySites,
  mergeCategoryOrder,
  visibleCategories,
  type FavoriteCategory,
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
import { Tabs, TabsContent } from './tabs';
import { CategoryTabs } from './category-tabs';
import { usePreferences } from '../lib/use-preferences';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import {
  CATEGORY_SLIDE,
  CATEGORY_TRANSITION,
  useReducedMotion,
} from '../lib/category-motion';

const SITE_ICONS: Record<string, LucideIcon> = {
  GitHub: Code2,
  Notion: NotebookPen,
  Figma: PenTool,
  YouTube: Play,
  Vercel: Triangle,
};

function FavoritePanel({
  category,
  order,
  onNavigate,
  inactive = false,
}: {
  category: string;
  order: string[];
  onNavigate: () => void;
  inactive?: boolean;
}) {
  const ref = useScrollEdges<HTMLDivElement>('y');
  useLayoutEffect(() => {
    if (!inactive && ref.current) ref.current.scrollTop = 0;
  }, [inactive, ref]);
  return (
    <TabsContent
      ref={ref}
      forceMount
      value={category}
      aria-hidden={inactive || undefined}
      inert={inactive}
      className="nav-scroll h-full min-h-0 overflow-x-hidden overflow-y-auto px-2 py-2"
      data-axis="y"
    >
      <SidebarMenu>
        {categorySites(category, order).map((site) => {
          const Icon = SITE_ICONS[site.name] ?? Globe;
          return (
            <SidebarMenuItem key={site.id}>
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
  );
}

function pose(node: HTMLElement) {
  const style = getComputedStyle(node);
  return {
    x:
      !style.transform || style.transform === 'none'
        ? 0
        : new DOMMatrixReadOnly(style.transform).m41,
    opacity: Number(style.opacity),
  };
}

function FavoritePanels({
  category,
  categories,
  orders,
  onNavigate,
}: {
  category: string;
  categories: FavoriteCategory[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
}) {
  const reduce = useReducedMotion();
  const [slide, setSlide] = useState({
    active: category,
    outgoing: null as string | null,
    from: category,
    direction: 1,
  });
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const removed = useRef(new Map<string, ReturnType<typeof pose>>());
  const animations = useRef(new Map<string, Animation>());
  const generation = useRef(0);
  if (slide.active !== category) {
    setSlide({
      active: category,
      from: slide.active,
      outgoing: reduce
        ? null
        : slide.outgoing && slide.outgoing !== category
          ? slide.outgoing
          : slide.active,
      direction:
        categories.findIndex((c) => c.id === category) >
        categories.findIndex((c) => c.id === slide.active)
          ? 1
          : -1,
    });
  } else if (reduce && slide.outgoing) {
    setSlide({ ...slide, outgoing: null });
  }

  useLayoutEffect(() => {
    const token = ++generation.current;
    const incoming = nodes.current.get(slide.active);
    const outgoing = slide.outgoing
      ? nodes.current.get(slide.outgoing)
      : undefined;
    const incomingPose =
      incoming && animations.current.has(slide.active)
        ? pose(incoming)
        : undefined;
    const outgoingPose = outgoing ? pose(outgoing) : undefined;
    const carry = removed.current.get(slide.from);
    for (const animation of animations.current.values()) animation.cancel();
    animations.current.clear();
    removed.current.clear();
    if (!incoming || !outgoing || reduce) {
      return;
    }
    // On rapid changes, retain the exiting layer and carry the visible incoming pose.
    // This preserves brightness and continuity while keeping a strict two-layer limit.
    const enter =
      incomingPose ??
      (slide.outgoing !== slide.from && carry
        ? { x: slide.direction * Math.abs(carry.x), opacity: carry.opacity }
        : { x: slide.direction * CATEGORY_SLIDE, opacity: 0 });
    const frame = (p: { x: number; opacity: number }) => ({
      transform: `translateX(${p.x}px)`,
      opacity: p.opacity,
    });
    const arrival = incoming.animate(
      [frame(enter), frame({ x: 0, opacity: 1 })],
      CATEGORY_TRANSITION,
    );
    const departure = outgoing.animate(
      [
        frame(outgoingPose!),
        frame({ x: -slide.direction * CATEGORY_SLIDE, opacity: 0 }),
      ],
      { ...CATEGORY_TRANSITION, fill: 'forwards' },
    );
    animations.current.set(slide.active, arrival);
    animations.current.set(slide.outgoing!, departure);
    arrival.onfinish = () => {
      if (generation.current === token)
        setSlide((s) => ({ ...s, outgoing: null }));
    };
  }, [slide, reduce]);
  useLayoutEffect(
    () => () => {
      for (const animation of animations.current.values()) animation.cancel();
    },
    [],
  );

  return (
    <div
      className="relative h-full min-h-0 overflow-hidden"
      data-category-viewport=""
      data-direction={slide.direction}
    >
      {[slide.outgoing, slide.active]
        .filter((id): id is string => id !== null)
        .map((id) => (
          <div
            key={id}
            data-category-pane={id}
            data-exiting={id !== slide.active}
            aria-hidden={id !== slide.active || undefined}
            inert={id !== slide.active}
            className="absolute inset-0"
            ref={(node) => {
              if (node) nodes.current.set(id, node);
              else {
                const old = nodes.current.get(id);
                if (old) removed.current.set(id, pose(old));
                nodes.current.delete(id);
              }
            }}
          >
            <FavoritePanel
              category={id}
              order={orders[id] ?? []}
              onNavigate={onNavigate}
              inactive={id !== slide.active}
            />
          </div>
        ))}
    </div>
  );
}

function ResourceNavigation({ footer }: { footer: ReactNode }) {
  const { setOpenMobile } = useSidebar();
  const [preferences, updatePreferences] = usePreferences();
  const navigation = preferences.navigation;
  const categories = visibleCategories(navigation.categoryOrder);
  const [viewing, setViewing] = useState(() => categories[0]?.id ?? '');
  const selected = categories.some(({ id }) => id === viewing)
    ? viewing
    : (categories[0]?.id ?? '');
  const bookmarksRef = useScrollEdges<HTMLElement>('y');
  const footerRef = useRef<HTMLLIElement>(null);
  const openFolders = new Set(navigation.openFolderIds);
  const onNavigate = () => setOpenMobile(false);

  return (
    <>
      <SidebarHeader className="flex-row items-center justify-between px-5 pt-4 pb-3">
        <a
          href="/"
          className="brand-wordmark rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
        >
          Start
        </a>
        <SidebarTrigger className="md:hidden" aria-label="关闭资源导航" />
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <Tabs
          value={selected}
          onValueChange={setViewing}
          className="h-full min-h-0 gap-1"
        >
          {categories.length > 0 && (
            <CategoryTabs
              categories={categories}
              value={selected}
              onSelect={setViewing}
              onReorder={(ids) =>
                updatePreferences((current) => ({
                  navigation: {
                    ...current.navigation,
                    categoryOrder: mergeCategoryOrder(
                      current.navigation.categoryOrder,
                      ids,
                    ),
                  },
                }))
              }
            />
          )}
          <ResizablePanelGroup
            orientation="vertical"
            className="min-h-0 flex-1"
            defaultLayout={{
              favorites: navigation.favoritesPercent ?? 60,
              bookmarks: 100 - (navigation.favoritesPercent ?? 60),
            }}
            onLayoutChanged={(layout, meta) => {
              if (meta.isUserInteraction)
                updatePreferences((current) => ({
                  navigation: {
                    ...current.navigation,
                    favoritesPercent: Math.min(
                      99,
                      Math.max(1, (meta.requestedLayout ?? layout).favorites!),
                    ),
                  },
                }));
            }}
          >
            <ResizablePanel id="favorites" defaultSize="60%" minSize={120}>
              {categories.length ? (
                <FavoritePanels
                  category={selected}
                  categories={categories}
                  orders={navigation.siteOrder}
                  onNavigate={onNavigate}
                />
              ) : (
                <div className="space-y-2 px-5 py-3 text-sm text-muted-foreground">
                  <p>暂无常用网站</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-3"
                    onClick={() =>
                      footerRef.current?.querySelector('button')?.click()
                    }
                  >
                    前往设置
                  </Button>
                </div>
              )}
            </ResizablePanel>
            <ResizableHandle
              aria-label="调整网站与书签区域高度"
              className="mx-3 aria-[orientation=horizontal]:w-auto"
            />
            <ResizablePanel id="bookmarks" defaultSize="40%" minSize={140}>
              <section
                ref={bookmarksRef}
                className="nav-scroll h-full overflow-x-hidden overflow-y-auto"
                data-axis="y"
                aria-label="书签文件夹"
              >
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
                          onOpenChange={(open) =>
                            updatePreferences((current) => {
                              const next = new Set(
                                current.navigation.openFolderIds,
                              );
                              if (open) next.add(folder.id);
                              else next.delete(folder.id);
                              return {
                                navigation: {
                                  ...current.navigation,
                                  openFolderIds: [...next],
                                },
                              };
                            })
                          }
                        >
                          <SidebarMenuItem
                            className="group/folder"
                            data-folder={folder.id}
                          >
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
        </Tabs>
      </SidebarContent>
      <SidebarSeparator className="data-[orientation=horizontal]:w-auto" />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem ref={footerRef}>{footer}</SidebarMenuItem>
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
