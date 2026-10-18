import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  BOOKMARK_FOLDERS,
  categorySites,
  mergeCategoryOrder,
  visibleCategories,
  type FavoriteCategory,
  type FavoriteWebsite,
} from '@fff/core/navigation';
import { favoriteCatalog } from '@fff/core/favorite-catalog';
import { WebsiteIcon } from './website-icon';
import { Button } from './button';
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
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from './sidebar';
import { Tabs, TabsContent } from './tabs';
import { CategoryTabs } from './category-tabs';
import { BookmarkFolderItem } from './bookmark-folder';
import { SettingsNavigation, type SettingsPage } from './settings-content';
import { usePreferences } from '../lib/use-preferences';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import {
  CATEGORY_SLIDE,
  CATEGORY_BLUR,
  CATEGORY_ENTER,
  CATEGORY_EXIT,
  useReducedMotion,
} from '../lib/category-motion';

function FavoritePanel({
  category,
  order,
  onNavigate,
  inactive = false,
  sites,
}: {
  category: string;
  order: string[];
  onNavigate: () => void;
  inactive?: boolean;
  sites: FavoriteWebsite[];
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
        {categorySites(category, order, sites).map((site) => {
          return (
            <SidebarMenuItem key={site.id}>
              <SidebarMenuButton asChild>
                <a href={site.url} onClick={onNavigate}>
                  <WebsiteIcon site={site} />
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
    x: new DOMMatrixReadOnly(
      style.transform === 'none' ? undefined : style.transform,
    ).m41,
    blur: Number(style.filter.match(/blur\(([\d.e+-]+)px\)/)?.[1] ?? 0),
    opacity: Number(style.opacity),
  };
}

function FavoritePanels({
  category,
  categories,
  orders,
  onNavigate,
  sites,
}: {
  category: string;
  categories: FavoriteCategory[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
  sites: FavoriteWebsite[];
}) {
  const reduce = useReducedMotion();
  const [slide, setSlide] = useState({
    active: category,
    target: category,
    phase: 'idle' as 'idle' | 'exiting' | 'entering',
    direction: 1,
  });
  const node = useRef<HTMLDivElement>(null);
  const animation = useRef<{ id: string; value: Animation } | null>(null);
  if (slide.target !== category) {
    setSlide({
      ...slide,
      target: category,
      phase: category === slide.active ? 'entering' : 'exiting',
      direction:
        categories.findIndex((c) => c.id === category) >
        categories.findIndex((c) => c.id === slide.target)
          ? 1
          : -1,
    });
  } else if (reduce && slide.phase !== 'idle') {
    setSlide({ ...slide, active: category, phase: 'idle' });
  }

  useLayoutEffect(() => {
    const element = node.current;
    if (!element) return;
    const current =
      animation.current?.id === slide.active ? pose(element) : undefined;
    animation.current?.value.cancel();
    animation.current = null;
    if (reduce || slide.phase === 'idle') return;

    const center = { x: 0, opacity: 1, blur: 0 };
    const edge = {
      x: slide.direction * CATEGORY_SLIDE,
      opacity: 0,
      blur: CATEGORY_BLUR,
    };
    const exiting = slide.phase === 'exiting';
    const frame = (p: ReturnType<typeof pose>) => ({
      transform: `translateX(${p.x}px)`,
      opacity: p.opacity,
      filter: `blur(${p.blur}px)`,
    });
    // Finish the visible panel's exit before mounting the latest requested panel.
    // Interrupted/reversed selections continue from the rendered pose, with one layer.
    const next = element.animate(
      [
        frame(current ?? (exiting ? center : edge)),
        frame(exiting ? { ...edge, x: -edge.x } : center),
      ],
      { ...(exiting ? CATEGORY_EXIT : CATEGORY_ENTER), fill: 'both' },
    );
    animation.current = { id: slide.active, value: next };
    next.onfinish = () => {
      if (animation.current?.value !== next) return;
      setSlide((s) =>
        exiting
          ? { ...s, active: s.target, phase: 'entering' }
          : { ...s, phase: 'idle' },
      );
    };
  }, [slide, reduce]);
  useLayoutEffect(() => () => animation.current?.value.cancel(), []);

  const inactive = slide.active !== category;
  return (
    <div
      className="relative h-full min-h-0 overflow-hidden"
      data-category-viewport=""
      data-direction={slide.direction}
      data-phase={slide.phase}
    >
      <div
        key={slide.active}
        ref={node}
        data-category-pane={slide.active}
        data-exiting={slide.phase === 'exiting'}
        aria-hidden={inactive || undefined}
        inert={inactive}
        className="absolute inset-0"
      >
        <FavoritePanel
          category={slide.active}
          order={orders[slide.active] ?? []}
          onNavigate={onNavigate}
          inactive={inactive}
          sites={sites}
        />
      </div>
    </div>
  );
}

function ResourceNavigation({
  footer,
  settings,
  busy,
  settingsPage,
  onSettingsPage,
  viewing,
  onViewing,
  onManageSites,
}: {
  footer: ReactNode;
  settings: boolean;
  busy: boolean;
  settingsPage: SettingsPage;
  onSettingsPage: (page: SettingsPage) => void;
  viewing: string;
  onViewing: (value: string) => void;
  onManageSites: () => void;
}) {
  const { setOpenMobile } = useSidebar();
  const [preferences, updatePreferences] = usePreferences();
  const navigation = preferences.navigation;
  const catalog = favoriteCatalog(navigation);
  const categories = visibleCategories(
    navigation.categoryOrder,
    catalog.categories,
    catalog.sites,
  );
  const selected = categories.some(({ id }) => id === viewing)
    ? viewing
    : (categories[0]?.id ?? '');
  const bookmarksRef = useScrollEdges<HTMLElement>('y');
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
      <SidebarContent className="relative overflow-hidden">
        <div
          className="navigation-home navigation-mode-layer"
          data-active={!settings}
          aria-hidden={settings || undefined}
          inert={settings || busy}
        >
          <Tabs
            value={selected}
            onValueChange={onViewing}
            className="h-full min-h-0 gap-1"
          >
            {categories.length > 0 && (
              <CategoryTabs
                categories={categories}
                value={selected}
                onSelect={onViewing}
                onReorder={(ids) =>
                  updatePreferences((current) => ({
                    navigation: {
                      ...current.navigation,
                      categoryOrder: mergeCategoryOrder(
                        current.navigation.categoryOrder,
                        ids,
                        favoriteCatalog(current.navigation).categories,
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
                        Math.max(
                          1,
                          (meta.requestedLayout ?? layout).favorites!,
                        ),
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
                    sites={catalog.sites}
                  />
                ) : (
                  <div className="space-y-2 px-5 py-3 text-sm text-muted-foreground">
                    <p>暂无常用网站</p>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-ml-3"
                      onClick={() => {
                        onManageSites();
                        setOpenMobile(false);
                      }}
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
                          <BookmarkFolderItem
                            key={folder.id}
                            folder={folder}
                            openFolders={openFolders}
                            onNavigate={onNavigate}
                            onToggle={(id, open) =>
                              updatePreferences((current) => {
                                const next = new Set(
                                  current.navigation.openFolderIds,
                                );
                                if (open) next.add(id);
                                else next.delete(id);
                                return {
                                  navigation: {
                                    ...current.navigation,
                                    openFolderIds: [...next],
                                  },
                                };
                              })
                            }
                          />
                        ))}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                </section>
              </ResizablePanel>
            </ResizablePanelGroup>
          </Tabs>
        </div>
        <div
          className="navigation-settings navigation-mode-layer"
          data-active={settings}
          aria-hidden={!settings || undefined}
          inert={!settings || busy}
        >
          <SettingsNavigation
            page={settingsPage}
            onSelect={(page) => {
              onSettingsPage(page);
              setOpenMobile(false);
            }}
          />
        </div>
      </SidebarContent>
      <SidebarSeparator className="data-[orientation=horizontal]:w-auto" />
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem onClick={() => setOpenMobile(false)}>
            {footer}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}

export function ResourceLayout({
  children,
  footer,
  settings,
  busy,
  settingsPage,
  onSettingsPage,
  onManageSites,
}: {
  children: ReactNode;
  footer: ReactNode;
  settings: boolean;
  busy: boolean;
  settingsPage: SettingsPage;
  onSettingsPage: (page: SettingsPage) => void;
  onManageSites: () => void;
}) {
  // Survive the mobile Sheet portal closing while switching page modes.
  const [preferences] = usePreferences();
  const [viewing, setViewing] = useState(() => {
    const catalog = favoriteCatalog(preferences.navigation);
    return (
      visibleCategories(
        preferences.navigation.categoryOrder,
        catalog.categories,
        catalog.sites,
      )[0]?.id ?? ''
    );
  });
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
        <a href="#search-canvas">{settings ? '跳到设置内容' : '跳到搜索'}</a>
      </Button>
      <Sidebar
        variant="floating"
        role="complementary"
        aria-label="资源侧边栏"
        mobileLabel="FFF Start"
      >
        <ResourceNavigation
          footer={footer}
          settings={settings}
          busy={busy}
          settingsPage={settingsPage}
          onSettingsPage={onSettingsPage}
          viewing={viewing}
          onViewing={setViewing}
          onManageSites={onManageSites}
        />
      </Sidebar>
      {children}
    </SidebarProvider>
  );
}
