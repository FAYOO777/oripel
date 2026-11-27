import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import {
  categorySites,
  mergeCategoryOrder,
  orderedCategories,
  visibleCategories,
  type FavoriteCategory,
  type FavoriteWebsite,
} from '@oripel/core/navigation';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from './tooltip';
import { useGroupRef } from 'react-resizable-panels';
import { BrandWordmark, WebsiteMenu } from './navigation-presentation';
import { Button } from './button';
import { NavigationModeSwitch } from './navigation-mode-switch';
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
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from './sidebar';
import { Tabs, TabsContent } from './tabs';
import { CategoryTabs } from './category-tabs';
import { BookmarkTreeItems } from './bookmark-folder';
import { BookmarkStatus } from './bookmark-status';
import { bookmarkRoots } from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { SettingsNavigation, type SettingsPage } from './settings-content';
import type { NavigationSide } from '@oripel/core/preferences';
import { usePreferences } from '../lib/use-preferences';
import { motionBlur, motionTiming } from '../lib/motion';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { CATEGORY_SLIDE, useReducedMotion } from '../lib/category-motion';
import { LayoutGroup, motion } from 'motion/react';

const ISLAND_EASE = [0.45, 0, 0.55, 1] as const;
const ISLAND_LAYOUT_TRANSITION = {
  duration: 0.6,
  ease: ISLAND_EASE,
} as const;

function FavoritePanel({
  category,
  order,
  onNavigate,
  inactive = false,
  sites,
  readOnly = false,
  activeLayoutId,
  expandDependency,
  enableLayout = false,
}: {
  category: string;
  order: string[];
  onNavigate: () => void;
  inactive?: boolean;
  sites: FavoriteWebsite[];
  readOnly?: boolean;
  activeLayoutId?: string | undefined;
  expandDependency?: boolean | undefined;
  enableLayout?: boolean;
}) {
  const ref = useScrollEdges<HTMLDivElement>('y');
  const items = categorySites(category, order, sites);
  useLayoutEffect(() => {
    if (!inactive && ref.current) ref.current.scrollTop = 0;
  }, [inactive, ref]);
  const menu = (
    <>
      <WebsiteMenu sites={items} onNavigate={onNavigate} readOnly={readOnly} />
      {readOnly && !items.length && (
        <p className="px-2 py-3 text-sm text-muted-foreground">
          该分类还没有网站。
        </p>
      )}
    </>
  );
  return (
    <TabsContent
      ref={ref}
      asChild
      forceMount
      value={category}
      aria-hidden={inactive || undefined}
      inert={inactive}
      className="nav-scroll h-full min-h-0 overflow-x-hidden overflow-y-auto px-2 pt-0 pb-2"
      data-axis="y"
    >
      <motion.div layoutScroll={enableLayout}>
        {activeLayoutId ? (
          <motion.div
            layoutId={activeLayoutId}
            layout="position"
            layoutDependency={expandDependency}
            transition={ISLAND_LAYOUT_TRANSITION}
          >
            {menu}
          </motion.div>
        ) : (
          menu
        )}
      </motion.div>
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
  readOnly = false,
  enableLayout = false,
  expandDependency,
}: {
  category: string;
  categories: FavoriteCategory[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
  sites: FavoriteWebsite[];
  readOnly?: boolean;
  enableLayout?: boolean;
  expandDependency?: boolean | undefined;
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
      blur: motionBlur(element),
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
      { ...motionTiming(element, 'content-half'), fill: 'both' },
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
      className="relative min-h-0 flex-1 overflow-hidden"
      data-category-viewport=""
      data-direction={slide.direction}
      data-phase={slide.phase}
    >
      <div
        ref={node}
        data-category-pane={slide.active}
        data-exiting={slide.phase === 'exiting'}
        aria-hidden={inactive || undefined}
        inert={inactive}
        className="absolute inset-0"
      >
        <FavoritePanel
          key={slide.active}
          category={slide.active}
          order={orders[slide.active] ?? []}
          onNavigate={onNavigate}
          inactive={inactive}
          sites={sites}
          readOnly={readOnly}
          enableLayout={enableLayout}
          expandDependency={expandDependency}
          activeLayoutId={
            enableLayout && !inactive
              ? `nav-active-sites-${slide.active}`
              : undefined
          }
        />
      </div>
    </div>
  );
}

function CategoryBoard({
  selected,
  categories,
  sites,
  orders,
  onNavigate,
  expanded,
  reduceMotion,
}: {
  selected: string;
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
  expanded: boolean;
  reduceMotion: boolean;
}) {
  const scroll = useScrollEdges<HTMLDivElement>('x', true);
  useLayoutEffect(() => {
    const board = scroll.current;
    if (!board) return;
    const active = board.querySelector<HTMLElement>(
      '[data-navigation-column][data-selected="true"]',
    );
    if (!active) return;
    const x = active.offsetLeft - board.clientLeft;
    if (
      x < board.scrollLeft ||
      x + active.offsetWidth > board.scrollLeft + board.clientWidth
    )
      board.scrollTo({ left: Math.max(0, x - 12), behavior: 'auto' });
  }, [scroll]);

  let nonSelectedOrder = 0;
  return (
    <motion.div
      ref={scroll}
      layoutScroll={!reduceMotion}
      className="nav-scroll relative flex h-full gap-1.5 overflow-x-auto overflow-y-hidden px-3 py-2"
      data-axis="x"
      data-board-scroll=""
      role="region"
      aria-label="常用网站看板"
      tabIndex={0}
    >
      {categories.map((category) => {
        const isSelected = category.id === selected;
        const revealIndex = isSelected ? -1 : nonSelectedOrder++;
        return (
          <BoardColumn
            key={category.id}
            id={category.id}
            name={category.name}
            selected={isSelected}
            revealIndex={revealIndex}
            expanded={expanded}
            reduceMotion={reduceMotion}
            sites={categorySites(category.id, orders[category.id] ?? [], sites)}
            onNavigate={onNavigate}
          />
        );
      })}
    </motion.div>
  );
}

function BoardColumn({
  id,
  selected,
  revealIndex,
  expanded,
  reduceMotion,
  name,
  sites,
  onNavigate,
}: {
  id: string;
  selected: boolean;
  revealIndex: number;
  expanded: boolean;
  reduceMotion: boolean;
  name: string;
  sites: FavoriteWebsite[];
  onNavigate: () => void;
}) {
  const scroll = useScrollEdges<HTMLDivElement>('y');
  const list = <WebsiteMenu sites={sites} onNavigate={onNavigate} />;
  return (
    <section
      className="flex w-40 shrink-0 flex-col"
      aria-label={name}
      data-navigation-column=""
      data-selected={selected ? 'true' : undefined}
    >
      <h2
        className="type-label flex h-8 shrink-0 items-center px-2 text-muted-foreground"
        title={name}
      >
        {reduceMotion ? (
          <span
            className="inline-block max-w-full truncate"
            data-nav-title={id}
          >
            {name}
          </span>
        ) : (
          <motion.span
            layoutId={`nav-cat-title-${id}`}
            layout="position"
            layoutDependency={expanded}
            transition={ISLAND_LAYOUT_TRANSITION}
            className="inline-block max-w-full truncate"
            data-nav-title={id}
          >
            {name}
          </motion.span>
        )}
      </h2>
      {selected || reduceMotion ? (
        <div
          ref={scroll}
          className="nav-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
          data-axis="y"
          data-board-sites={id}
          data-board-selected={selected}
        >
          {selected && !reduceMotion ? (
            <motion.div
              layoutId={`nav-active-sites-${id}`}
              layout="position"
              layoutDependency={expanded}
              transition={ISLAND_LAYOUT_TRANSITION}
            >
              {list}
            </motion.div>
          ) : (
            list
          )}
        </div>
      ) : (
        <motion.div
          ref={scroll}
          className="nav-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
          data-axis="y"
          data-board-sites={id}
          data-board-selected={false}
          initial={{ opacity: 0, y: 8, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{
            duration: 0.225,
            delay: Math.min(0.375, 0.17 + revealIndex * 0.035),
            ease: ISLAND_EASE,
          }}
        >
          {list}
        </motion.div>
      )}
    </section>
  );
}

// The management page's own area in its preview; the other area is only lightened.
export type ManagementArea = 'sites' | 'bookmarks';

function ResourceNavigation({
  navigationRef,
  footer,
  settings,
  aiActive = false,
  side = 'left',
  expanded = false,
  onToggleExpanded,
  busy,
  settingsPage,
  onSettingsPage,
  viewing,
  onViewing,
  onManageSites,
  previewMode = false,
  previewArea,
  onBookmarkFolder,
}: {
  navigationRef: Ref<HTMLDivElement>;
  footer: ReactNode;
  settings: boolean;
  aiActive?: boolean;
  side?: NavigationSide;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  busy: boolean;
  settingsPage: SettingsPage;
  onSettingsPage: (page: SettingsPage) => void;
  viewing: string;
  onViewing: (value: string) => void;
  onManageSites: () => void;
  previewMode?: boolean;
  previewArea?: ManagementArea;
  onBookmarkFolder?: (id: string) => void;
}) {
  const { setOpenMobile } = useSidebar();
  const [preferences, updatePreferences] = usePreferences();
  const navigation = preferences.navigation;
  const catalog = favoriteCatalog(navigation);
  // Management shows empty categories too; the real home keeps its existing filter.
  const categories = previewMode
    ? orderedCategories(navigation.categoryOrder, catalog.categories)
    : visibleCategories(
        navigation.categoryOrder,
        catalog.categories,
        catalog.sites,
      );
  const selected = categories.some(({ id }) => id === viewing)
    ? viewing
    : (categories[0]?.id ?? '');
  const bookmarks = useBookmarks();
  const bookmarksRef = useScrollEdges<HTMLElement>('y');
  const openFolders = new Set(navigation.openFolderIds);
  const onNavigate = () => {
    if (!previewMode) setOpenMobile(false);
  };
  const instanceId = useId();
  const favoritesId = previewMode ? `${instanceId}-favorites` : 'favorites';
  const bookmarksId = previewMode ? `${instanceId}-bookmarks` : 'bookmarks';
  const percent = navigation.favoritesPercent ?? 60;
  const split = useGroupRef();
  useLayoutEffect(() => {
    // defaultLayout only seeds the first layout; a mounted preview follows later saved splits.
    if (previewMode)
      split.current?.setLayout({
        [favoritesId]: percent,
        [bookmarksId]: 100 - percent,
      });
  }, [split, previewMode, favoritesId, bookmarksId, percent]);

  const reduce = useReducedMotion();
  const isBoard = expanded && !previewMode;
  const expandLabel = expanded ? '收起导航' : '展开导航';
  const ExpandIcon =
    (side === 'left') !== expanded ? ChevronRight : ChevronLeft;

  const navigationTabs = (
    <Tabs
      value={selected}
      onValueChange={onViewing}
      className="h-full min-h-0 gap-0"
    >
      <ResizablePanelGroup
        groupRef={split}
        orientation="vertical"
        className="min-h-0 flex-1"
        defaultLayout={{
          [favoritesId]: percent,
          [bookmarksId]: 100 - percent,
        }}
        onLayoutChanged={(layout, meta) => {
          if (!previewMode && meta.isUserInteraction)
            updatePreferences((current) => ({
              navigation: {
                ...current.navigation,
                favoritesPercent: Math.min(
                  99,
                  Math.max(1, (meta.requestedLayout ?? layout)[favoritesId]!),
                ),
              },
            }));
        }}
      >
        <ResizablePanel
          id={favoritesId}
          className="relative"
          style={{ overflow: 'clip' }}
          defaultSize="60%"
          minSize={previewMode ? 60 : 120}
          data-preview-area={previewMode ? 'sites' : undefined}
          data-preview-muted={
            previewMode && previewArea === 'bookmarks' ? '' : undefined
          }
        >
          {categories.length ? (
            isBoard ? (
              <div
                className="navigation-favorites-layer"
                data-board-layer=""
                data-active="true"
              >
                <CategoryBoard
                  selected={selected}
                  categories={categories}
                  sites={catalog.sites}
                  orders={navigation.siteOrder}
                  onNavigate={onNavigate}
                  expanded={isBoard}
                  reduceMotion={reduce}
                />
              </div>
            ) : (
              <div
                className="navigation-favorites-layer flex flex-col pt-2"
                data-narrow-layer=""
                data-active="true"
              >
                <CategoryTabs
                  categories={categories}
                  value={selected}
                  onSelect={onViewing}
                  titleLayout={!previewMode}
                  reducedMotion={reduce}
                  expandDependency={isBoard}
                  onReorder={
                    previewMode
                      ? undefined
                      : (ids) =>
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
                <FavoritePanels
                  category={selected}
                  categories={categories}
                  orders={navigation.siteOrder}
                  onNavigate={onNavigate}
                  sites={catalog.sites}
                  readOnly={previewMode}
                  enableLayout={!previewMode && !reduce}
                  expandDependency={isBoard}
                />
              </div>
            )
          ) : (
            <div className="space-y-2 px-5 py-3 text-sm text-muted-foreground">
              <p>暂无常用网站</p>
              {!previewMode && (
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
              )}
            </div>
          )}
        </ResizablePanel>
        <ResizableHandle
          aria-label="调整网站与书签区域高度"
          className="mx-3 aria-[orientation=horizontal]:w-auto"
        />
        <ResizablePanel
          id={bookmarksId}
          defaultSize="40%"
          minSize={previewMode ? 80 : 140}
          data-preview-area={previewMode ? 'bookmarks' : undefined}
          data-preview-muted={
            previewMode && previewArea === 'sites' ? '' : undefined
          }
        >
          <motion.section
            ref={bookmarksRef}
            layoutScroll={!previewMode && !reduce}
            className="nav-scroll h-full overflow-x-hidden overflow-y-auto"
            data-axis="y"
            aria-label="书签文件夹"
          >
            <SidebarGroup>
              <SidebarGroupLabel className="type-label text-muted-foreground">
                书签
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <BookmarkStatus readOnly={previewMode} />
                <SidebarMenu
                  className={
                    previewMode ? undefined : 'navigation-bookmark-grid'
                  }
                >
                  <BookmarkTreeItems
                    nodes={bookmarkRoots(bookmarks.nodes)}
                    scope={bookmarks.scope}
                    openFolders={openFolders}
                    onNavigate={onNavigate}
                    readOnly={previewMode}
                    animateRootLayout={!previewMode}
                    layoutDependency={isBoard}
                    reduceMotion={reduce}
                    {...(onBookmarkFolder
                      ? { onFolderSelect: onBookmarkFolder }
                      : {})}
                    onToggle={(id, open) =>
                      updatePreferences((current) => {
                        const next = new Set(current.navigation.openFolderIds);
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
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </motion.section>
        </ResizablePanel>
      </ResizablePanelGroup>
    </Tabs>
  );

  return (
    <>
      <SidebarHeader className="flex-row items-center justify-between px-5 pt-4 pb-3">
        <BrandWordmark
          text={preferences.identity?.wordmark}
          color={preferences.identity?.wordmarkColor}
          font={preferences.identity?.wordmarkFont}
        />
        {!previewMode && !settings && !aiActive && onToggleExpanded && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="hidden text-muted-foreground/60 hover:text-foreground md:inline-flex"
                aria-label={expandLabel}
                aria-expanded={expanded}
                disabled={busy}
                onClick={onToggleExpanded}
              >
                <ExpandIcon aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent
              side={side === 'left' ? 'right' : 'left'}
              sideOffset={4}
            >
              {expandLabel}
            </TooltipContent>
          </Tooltip>
        )}
        {!previewMode && (
          <SidebarTrigger className="md:hidden" aria-label="关闭资源导航" />
        )}
      </SidebarHeader>
      <SidebarContent
        ref={navigationRef}
        className="navigation-modes relative overflow-hidden"
      >
        <div
          className="navigation-home navigation-mode-layer"
          data-navigation-side={previewMode ? undefined : side}
          data-half-width={expanded}
          data-active={!settings}
          aria-hidden={settings || undefined}
          inert={settings || busy}
        >
          {previewMode ? (
            navigationTabs
          ) : (
            <LayoutGroup id="resource-navigation-expand">
              {navigationTabs}
            </LayoutGroup>
          )}
        </div>
        {!previewMode && (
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
        )}
      </SidebarContent>
      <SidebarSeparator className="data-[orientation=horizontal]:w-auto" />
      <SidebarFooter onClick={onNavigate}>{footer}</SidebarFooter>
    </>
  );
}

const managementDescriptions = {
  sites: '可切换分类 · 其他入口仅展示',
  bookmarks: '可切换分类、展开文件夹 · 其他入口仅展示',
};

// Same navigation tree as home, in a normal-flow frame rather than a fixed Sidebar.
export function NavigationIslandPreview({
  category,
  onCategory,
  onBookmarkFolder,
  activeArea,
  mirrored = false,
}: {
  category: string;
  onCategory: (id: string) => void;
  onBookmarkFolder?: (id: string) => void;
  activeArea: ManagementArea;
  mirrored?: boolean;
}) {
  const navigationRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  return (
    <aside
      className="management-preview"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <h2 id={titleId} className="preview-title">
        导航岛预览
      </h2>
      <div
        className="management-navigation-island"
        data-slot="sidebar-inner"
        data-management-area={activeArea}
      >
        <ResourceNavigation
          previewMode
          previewArea={activeArea}
          {...(onBookmarkFolder ? { onBookmarkFolder } : {})}
          navigationRef={navigationRef}
          settings={false}
          busy={false}
          settingsPage="sites"
          onSettingsPage={() => {}}
          onManageSites={() => {}}
          viewing={category}
          onViewing={onCategory}
          footer={<NavigationModeSwitch mode="home" mirrored={mirrored} />}
        />
      </div>
      <div className="management-preview-description">
        {/* Both intrinsic text sizes reserve space; only the live p is described. */}
        {Object.entries(managementDescriptions).map(([area, description]) => (
          <span key={area} aria-hidden="true" className="invisible">
            {description}
          </span>
        ))}
        <p
          id={descriptionId}
          className="preview-description"
          data-management-caption=""
        >
          {managementDescriptions[activeArea]}
        </p>
      </div>
    </aside>
  );
}

export function ResourceLayout({
  navigationRef,
  side,
  expanded,
  onToggleExpanded,
  children,
  footer,
  settings,
  aiActive = false,
  busy,
  settingsPage,
  onSettingsPage,
  onManageSites,
}: {
  navigationRef: Ref<HTMLDivElement>;
  side: NavigationSide;
  expanded: boolean;
  onToggleExpanded: () => void;
  children: (viewing: string) => ReactNode;
  footer: ReactNode;
  settings: boolean;
  aiActive?: boolean;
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
        <a href="#search-canvas">
          {settings ? '跳到设置内容' : aiActive ? '跳到 Pel 对话' : '跳到搜索'}
        </a>
      </Button>
      <Sidebar
        side={side}
        variant="floating"
        role="complementary"
        aria-label="资源侧边栏"
        mobileLabel="Oripel"
      >
        <ResourceNavigation
          navigationRef={navigationRef}
          footer={footer}
          settings={settings}
          aiActive={aiActive}
          side={side}
          expanded={expanded}
          onToggleExpanded={onToggleExpanded}
          busy={busy}
          settingsPage={settingsPage}
          onSettingsPage={onSettingsPage}
          viewing={viewing}
          onViewing={setViewing}
          onManageSites={onManageSites}
        />
      </Sidebar>
      {children(viewing)}
    </SidebarProvider>
  );
}
