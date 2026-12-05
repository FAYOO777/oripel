import {
  memo,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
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
import {
  BrandWordmark,
  WebsiteMenu,
  type WebsiteMenuWindow,
} from './navigation-presentation';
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
import { PreferenceBookmarkTreeItems } from './bookmark-folder';
import { BookmarkStatus } from './bookmark-status';
import { bookmarkRoots } from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { SettingsNavigation, type SettingsPage } from './settings-content';
import type { NavigationSide } from '@oripel/core/preferences';
import {
  equalPreferenceValues,
  updatePreferences,
  usePreferencesSelector,
} from '../lib/use-preferences';
import { NavigationViewingProvider } from '../lib/navigation-viewing';
import { useNavigationViewing } from '../lib/navigation-viewing-context';
import { motionBlur, motionTiming } from '../lib/motion';
import { useI18n } from '../lib/use-i18n';
import { categoryDisplayName } from '../lib/category-display';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { CATEGORY_SLIDE, useReducedMotion } from '../lib/category-motion';
import {
  boardWindowSync,
  useNavigationExpandMotion,
} from '../hooks/use-navigation-expand-motion';

function FavoritePanel({
  category,
  order,
  onNavigate,
  inactive = false,
  sites,
  readOnly = false,
}: {
  category: string;
  order: string[];
  onNavigate: () => void;
  inactive?: boolean;
  sites: FavoriteWebsite[];
  readOnly?: boolean;
}) {
  const { t } = useI18n();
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
          {t('nav.emptyCategory')}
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
      <div>
        <div data-navigation-site-content="">{menu}</div>
      </div>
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
}: {
  category: string;
  categories: FavoriteCategory[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
  sites: FavoriteWebsite[];
  readOnly?: boolean;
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
        />
      </div>
    </div>
  );
}

// A range's end is exclusive. Keep one column or three rows on either side.
function visibleRange(
  count: number,
  offset: number,
  viewport: number,
  step: number,
  itemSize: number,
  overscan: number,
) {
  const first = Math.floor((offset - itemSize) / step) + 1;
  const last = Math.ceil((offset + viewport) / step);
  return {
    start: Math.max(0, first - overscan),
    end: Math.min(count, last + overscan),
  };
}

function observeBoardWindow(
  node: HTMLElement,
  content: Element,
  measure: () => void,
  update: () => void,
) {
  let frame = 0;
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    update();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(sync);
  };
  const resize = new ResizeObserver(measure);
  resize.observe(node);
  resize.observe(content);
  node.addEventListener('scroll', schedule, { passive: true });
  node.addEventListener('focusin', schedule);
  node.addEventListener('focusout', schedule);
  node.addEventListener(boardWindowSync, sync);
  measure();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    node.removeEventListener('scroll', schedule);
    node.removeEventListener('focusin', schedule);
    node.removeEventListener('focusout', schedule);
    node.removeEventListener(boardWindowSync, sync);
  };
}

const CategoryBoard = memo(function CategoryBoard({
  active,
  selected,
  categories,
  sites,
  orders,
  onNavigate,
}: {
  active: boolean;
  selected: string;
  categories: FavoriteCategory[];
  sites: FavoriteWebsite[];
  orders: Record<string, string[]>;
  onNavigate: () => void;
}) {
  const { t, language } = useI18n();
  const scroll = useScrollEdges<HTMLDivElement>('x', true);
  const lastRevealed = useRef<string | null>(null);
  const [range, setRange] = useState({
    start: 0,
    end: 0,
    pinned: null as string | null,
  });
  const lastRange = useRef(range);
  useLayoutEffect(() => {
    const board = scroll.current;
    const first = board?.firstElementChild;
    if (!active || !board || !first) return;
    if (lastRevealed.current !== selected) {
      const column = board.querySelector<HTMLElement>(
        '[data-navigation-column][data-selected="true"]',
      );
      if (column) {
        const x = column.offsetLeft - board.clientLeft;
        if (
          x < board.scrollLeft ||
          x + column.offsetWidth > board.scrollLeft + board.clientWidth
        )
          board.scrollTo({ left: Math.max(0, x - 12), behavior: 'instant' });
        lastRevealed.current = selected;
      }
    }
    let columnWidth = 0;
    let step = 0;
    let inset = 0;
    const update = () => {
      if (!step || !board.clientWidth) return;
      const window = visibleRange(
        categories.length,
        board.scrollLeft - inset,
        board.clientWidth,
        step,
        columnWidth,
        1,
      );
      const focused = document.activeElement?.closest<HTMLElement>(
        '[data-navigation-column]',
      );
      const focusedColumn =
        focused?.parentElement === board
          ? categories.findIndex(
              ({ id }) => id === focused.dataset.navigationColumn,
            )
          : -1;
      const pinned =
        focusedColumn >= 0 &&
        (focusedColumn < window.start || focusedColumn >= window.end)
          ? (focused?.dataset.navigationColumn ?? null)
          : null;
      const previous = lastRange.current;
      if (
        previous.start === window.start &&
        previous.end === window.end &&
        previous.pinned === pinned
      )
        return;
      lastRange.current = { ...window, pinned };
      setRange(lastRange.current);
    };
    const measure = () => {
      const rect = first.getBoundingClientRect();
      columnWidth = rect.width;
      step = first.nextElementSibling
        ? first.nextElementSibling.getBoundingClientRect().left - rect.left
        : columnWidth;
      inset =
        rect.left -
        board.getBoundingClientRect().left -
        board.clientLeft +
        board.scrollLeft;
      update();
    };
    return observeBoardWindow(board, first, measure, update);
  }, [active, categories, scroll, selected]);

  return (
    <div
      ref={scroll}
      className="nav-scroll relative flex h-full gap-1.5 overflow-x-auto overflow-y-hidden px-2 py-2"
      data-axis="x"
      data-board-scroll=""
      role="region"
      aria-label={t('nav.boardAria')}
      tabIndex={0}
    >
      {categories.map((category, index) => (
        <BoardColumn
          key={category.id}
          id={category.id}
          name={categoryDisplayName(category, language)}
          active={active}
          mounted={
            (index >= range.start && index < range.end) ||
            category.id === selected ||
            category.id === range.pinned
          }
          selected={category.id === selected}
          order={orders[category.id]}
          sites={sites}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
});

const BoardColumn = memo(function BoardColumn({
  active,
  id,
  mounted,
  selected,
  name,
  sites,
  order,
  onNavigate,
}: {
  active: boolean;
  id: string;
  mounted: boolean;
  selected: boolean;
  name: string;
  sites: FavoriteWebsite[];
  order: string[] | undefined;
  onNavigate: () => void;
}) {
  const savedScroll = useRef(0);
  return (
    <section
      className="flex w-40 shrink-0 flex-col gap-2"
      aria-label={name}
      data-navigation-column={id}
      data-selected={selected ? 'true' : undefined}
    >
      <h2
        className="type-label flex h-8 shrink-0 items-center px-3.5 text-muted-foreground"
        title={name}
      >
        <span className="inline-block max-w-full truncate" data-nav-title={id}>
          {name}
        </span>
      </h2>
      {mounted && (
        <BoardSites
          active={active}
          id={id}
          selected={selected}
          sites={sites}
          order={order}
          onNavigate={onNavigate}
          savedScroll={savedScroll}
        />
      )}
    </section>
  );
});

function BoardSites({
  active,
  id,
  selected,
  sites,
  order,
  onNavigate,
  savedScroll,
}: {
  active: boolean;
  id: string;
  selected: boolean;
  sites: FavoriteWebsite[];
  order: string[] | undefined;
  onNavigate: () => void;
  savedScroll: RefObject<number>;
}) {
  const items = useMemo(
    () => categorySites(id, order ?? [], sites),
    [id, order, sites],
  );
  const windowed = items.length > 16;
  const scroll = useScrollEdges<HTMLDivElement>('y');
  const restored = useRef(false);
  const pendingFocus = useRef<number | null>(null);
  const [window, setWindow] = useState<WebsiteMenuWindow>({
    start: 0,
    end: 1,
    step: 0,
    pinned: null,
  });
  const lastWindow = useRef(window);
  const count = items.length;
  // Clamp a previous range when editing the catalog reduces the number of rows.
  const end = Math.min(count, window.end);
  const start = Math.min(window.start, Math.max(0, end - 1));
  const pinned =
    window.pinned !== null && window.pinned < count ? window.pinned : null;
  useLayoutEffect(() => {
    const node = scroll.current;
    if (active && node && !restored.current) {
      node.scrollTo({ top: savedScroll.current, behavior: 'instant' });
      restored.current = true;
    }
  }, [active, savedScroll, scroll]);
  useLayoutEffect(() => {
    const node = scroll.current;
    return () => {
      if (node && restored.current) savedScroll.current = node.scrollTop;
    };
  }, [savedScroll, scroll]);
  useLayoutEffect(() => {
    if (!active || !windowed) return;
    const node = scroll.current!;
    const list = node.querySelector('ul')!;
    let height = 0;
    let step = 0;
    const update = () => {
      if (!step || !node.clientHeight) return;
      const range = visibleRange(
        count,
        node.scrollTop,
        node.clientHeight,
        step,
        height,
        3,
      );
      const focused = document.activeElement?.closest('[aria-posinset]');
      const index =
        focused && list.contains(focused)
          ? Number(focused.getAttribute('aria-posinset')) - 1
          : -1;
      const pinned =
        index >= 0 && (index < range.start || index >= range.end)
          ? index
          : null;
      const previous = lastWindow.current;
      if (
        previous.start === range.start &&
        previous.end === range.end &&
        previous.step === step &&
        previous.pinned === pinned
      )
        return;
      lastWindow.current = { ...range, step, pinned };
      setWindow(lastWindow.current);
    };
    const measure = () => {
      height = list.firstElementChild?.getBoundingClientRect().height ?? 0;
      step = height
        ? height + (parseFloat(getComputedStyle(list).rowGap) || 0)
        : 0;
      update();
    };
    return observeBoardWindow(node, list, measure, update);
  }, [active, count, scroll, windowed]);
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    const link = scroll.current?.querySelector<HTMLAnchorElement>(
      `[aria-posinset="${pendingFocus.current}"] > a`,
    );
    if (link) {
      pendingFocus.current = null;
      link.focus({ preventScroll: true });
    }
  }, [scroll, window]);

  function focusNextRow(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== 'Tab' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !window.step
    )
      return;
    const item = (event.target as HTMLElement).closest('[aria-posinset]');
    if (!item) return;
    const next =
      Number(item.getAttribute('aria-posinset')) + (event.shiftKey ? -1 : 1);
    const node = event.currentTarget;
    if (
      next < 1 ||
      next > count ||
      node.querySelector(`[aria-posinset="${next}"]`)
    )
      return;
    event.preventDefault();
    pendingFocus.current = next;
    node.scrollTop = (next - 1) * window.step;
    node.dispatchEvent(new Event(boardWindowSync));
  }

  return (
    <div
      ref={scroll}
      className="nav-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      style={windowed ? { overflowAnchor: 'none' } : undefined}
      data-axis="y"
      data-board-sites={id}
      data-board-selected={selected}
      onKeyDown={windowed ? focusNextRow : undefined}
    >
      <div data-navigation-site-content="">
        <WebsiteMenu
          sites={items}
          onNavigate={onNavigate}
          window={windowed ? { ...window, start, end, pinned } : undefined}
        />
      </div>
    </div>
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
  captureExpandMotion,
  busy,
  settingsPage,
  onSettingsPage,
  viewing,
  onViewing,
  onManageSites,
  previewMode = false,
  previewVisible = true,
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
  captureExpandMotion?: RefObject<(() => void) | null>;
  busy: boolean;
  settingsPage: SettingsPage;
  onSettingsPage: (page: SettingsPage) => void;
  viewing: string;
  onViewing: (value: string) => void;
  onManageSites: () => void;
  previewMode?: boolean;
  previewVisible?: boolean;
  previewArea?: ManagementArea;
  onBookmarkFolder?: (id: string) => void;
}) {
  const { t } = useI18n();
  const { setOpenMobile } = useSidebar();
  const { catalog, categoryOrder, siteOrder, favoritesPercent, identity } =
    usePreferencesSelector(
      ({ navigation, identity }) => ({
        catalog: favoriteCatalog(navigation),
        categoryOrder: navigation.categoryOrder,
        siteOrder: navigation.siteOrder,
        favoritesPercent: navigation.favoritesPercent,
        identity,
      }),
      equalPreferenceValues,
    );
  // Management shows empty categories too; the real home keeps its existing filter.
  const categories = useMemo(
    () =>
      previewMode
        ? orderedCategories(categoryOrder, catalog.categories)
        : visibleCategories(categoryOrder, catalog.categories, catalog.sites),
    [previewMode, categoryOrder, catalog],
  );
  const selected = categories.some(({ id }) => id === viewing)
    ? viewing
    : (categories[0]?.id ?? '');
  const bookmarks = useBookmarks();
  const bookmarksRef = useScrollEdges<HTMLElement>('y');
  const onNavigate = useCallback(() => {
    if (!previewMode) setOpenMobile(false);
  }, [previewMode, setOpenMobile]);
  const instanceId = useId();
  const favoritesId = previewMode ? `${instanceId}-favorites` : 'favorites';
  const bookmarksId = previewMode ? `${instanceId}-bookmarks` : 'bookmarks';
  const percent = favoritesPercent ?? 60;
  const split = useGroupRef();
  useLayoutEffect(() => {
    // defaultLayout only seeds the first layout; a mounted preview follows later saved splits.
    if (previewMode)
      split.current?.setLayout({
        [favoritesId]: percent,
        [bookmarksId]: 100 - percent,
      });
  }, [split, previewMode, favoritesId, bookmarksId, percent]);

  const isBoard = expanded && !previewMode;
  const home = useRef<HTMLDivElement>(null);
  const favorites = useRef<HTMLDivElement>(null);
  useNavigationExpandMotion(
    home,
    favorites,
    captureExpandMotion,
    isBoard,
    selected,
    selected === categories[0]?.id,
    side,
  );
  const expandLabel = expanded ? t('nav.collapse') : t('nav.expand');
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
            <>
              {/* Both layers stay mounted after the first render. The inactive
                  layer is skipped for layout/paint and removed from the a11y tree;
                  this keeps expand/collapse from rebuilding hundreds of rows. */}
              <div
                className="navigation-favorites-layer flex flex-col gap-2 pt-2"
                data-narrow-layer=""
                data-active={!isBoard}
                aria-hidden={isBoard || undefined}
                inert={isBoard}
              >
                <CategoryTabs
                  categories={categories}
                  value={selected}
                  onSelect={onViewing}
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
                  orders={siteOrder}
                  onNavigate={onNavigate}
                  sites={catalog.sites}
                  readOnly={previewMode}
                />
              </div>
              {!previewMode && (
                <div
                  className="navigation-favorites-layer"
                  data-board-layer=""
                  data-active={isBoard}
                  aria-hidden={!isBoard || undefined}
                  inert={!isBoard}
                >
                  <CategoryBoard
                    active={isBoard}
                    selected={selected}
                    categories={categories}
                    sites={catalog.sites}
                    orders={siteOrder}
                    onNavigate={onNavigate}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2 px-5 py-3 text-sm text-muted-foreground">
              <p>{t('nav.emptyFavorites')}</p>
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
                  {t('nav.settings')}
                </Button>
              )}
            </div>
          )}
          {!previewMode && (
            <div
              ref={favorites}
              className="navigation-motion-overlay"
              aria-hidden="true"
              inert
            />
          )}
        </ResizablePanel>
        <ResizableHandle
          aria-label={t('nav.resize')}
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
          <section
            ref={bookmarksRef}
            className="nav-scroll h-full overflow-x-hidden overflow-y-auto"
            data-axis="y"
            aria-label={t('nav.bookmarksAria')}
          >
            <SidebarGroup>
              <SidebarGroupLabel className="type-label text-muted-foreground">
                {t('nav.bookmarks')}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <BookmarkStatus readOnly={previewMode} />
                <SidebarMenu
                  className={
                    previewMode ? undefined : 'navigation-bookmark-grid'
                  }
                >
                  <PreferenceBookmarkTreeItems
                    nodes={bookmarkRoots(bookmarks.nodes)}
                    scope={bookmarks.scope}
                    visible={previewMode ? previewVisible : !settings}
                    onNavigate={onNavigate}
                    readOnly={previewMode}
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
          </section>
        </ResizablePanel>
      </ResizablePanelGroup>
    </Tabs>
  );

  return (
    <>
      <SidebarHeader className="flex-row items-center justify-between px-5 pt-4 pb-3">
        <BrandWordmark
          text={identity?.wordmark}
          color={identity?.wordmarkColor}
          font={identity?.wordmarkFont}
        />
        {!previewMode && !settings && !aiActive && onToggleExpanded && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="-mr-2 hidden text-muted-foreground/60 hover:text-foreground md:inline-flex"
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
          <SidebarTrigger className="md:hidden" aria-label={t('nav.close')} />
        )}
      </SidebarHeader>
      <SidebarContent
        ref={navigationRef}
        className="navigation-modes relative overflow-hidden"
      >
        <div
          ref={home}
          className="navigation-home navigation-mode-layer"
          data-navigation-side={previewMode ? undefined : side}
          data-half-width={expanded}
          data-active={!settings}
          aria-hidden={settings || undefined}
          inert={settings || busy}
        >
          {navigationTabs}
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
  sites: 'settings.managementPreview.sites',
  bookmarks: 'settings.managementPreview.bookmarks',
} as const;

// Same navigation tree as home, in a normal-flow frame rather than a fixed Sidebar.
export function NavigationIslandPreview({
  category,
  onCategory,
  onBookmarkFolder,
  activeArea,
  visible = true,
  mirrored = false,
}: {
  category: string;
  onCategory: (id: string) => void;
  onBookmarkFolder?: (id: string) => void;
  activeArea: ManagementArea;
  visible?: boolean;
  mirrored?: boolean;
}) {
  const { t } = useI18n();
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
        {t('settings.managementPreview.title')}
      </h2>
      <div
        className="management-navigation-island"
        data-slot="sidebar-inner"
        data-management-area={activeArea}
      >
        <ResourceNavigation
          previewMode
          previewVisible={visible}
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
            {t(description)}
          </span>
        ))}
        <p
          id={descriptionId}
          className="preview-description"
          data-management-caption=""
        >
          {t(managementDescriptions[activeArea])}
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
  captureExpandMotion,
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
  captureExpandMotion: RefObject<(() => void) | null>;
  children: ReactNode;
  footer: ReactNode;
  settings: boolean;
  aiActive?: boolean;
  busy: boolean;
  settingsPage: SettingsPage;
  onSettingsPage: (page: SettingsPage) => void;
  onManageSites: () => void;
}) {
  const { t } = useI18n();
  // Survive the mobile Sheet portal closing while switching page modes.
  const initialViewing = usePreferencesSelector(({ navigation }) => {
    const catalog = favoriteCatalog(navigation);
    return (
      visibleCategories(
        navigation.categoryOrder,
        catalog.categories,
        catalog.sites,
      )[0]?.id ?? ''
    );
  });
  return (
    <NavigationViewingProvider initial={initialViewing}>
      <SidebarProvider
        open
        className="resource-layout"
        style={
          { '--sidebar-width': 'var(--navigation-width)' } as CSSProperties
        }
      >
        <Button
          asChild
          className="sr-only z-50 focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
        >
          <a href="#search-canvas">
            {settings
              ? t('nav.skipSettings')
              : aiActive
                ? t('nav.skipAi')
                : t('nav.skipSearch')}
          </a>
        </Button>
        <Sidebar
          side={side}
          variant="floating"
          role="complementary"
          aria-label={t('nav.sidebarAria')}
          mobileLabel="Oripel"
        >
          <ContextualResourceNavigation
            navigationRef={navigationRef}
            footer={footer}
            settings={settings}
            aiActive={aiActive}
            side={side}
            expanded={expanded}
            onToggleExpanded={onToggleExpanded}
            captureExpandMotion={captureExpandMotion}
            busy={busy}
            settingsPage={settingsPage}
            onSettingsPage={onSettingsPage}
            onManageSites={onManageSites}
          />
        </Sidebar>
        {children}
      </SidebarProvider>
    </NavigationViewingProvider>
  );
}

type ResourceNavigationProps = Parameters<typeof ResourceNavigation>[0];

function ContextualResourceNavigation({
  ...props
}: Omit<ResourceNavigationProps, 'viewing' | 'onViewing'>) {
  const viewing = useNavigationViewing();
  if (!viewing) return null;
  return (
    <ResourceNavigation
      {...props}
      viewing={viewing.viewing}
      onViewing={viewing.setViewing}
    />
  );
}
