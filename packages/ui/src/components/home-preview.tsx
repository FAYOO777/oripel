import { useId, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { NavigationModeSwitch } from './navigation-mode-switch';
import { backgroundSettings } from '@oripel/core/background';
import {
  parseLayoutPreferences,
  type AiIslandSize,
  type Preferences,
} from '@oripel/core/preferences';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import { categorySites, visibleCategories } from '@oripel/core/navigation';
import { AspectRatio } from './aspect-ratio';
import { HomeCanvas, HomeGreeting } from './home-canvas';
import {
  BrandWordmark,
  CategoryTab,
  WebsiteMenu,
} from './navigation-presentation';
import { BookmarkTreeItems } from './bookmark-folder';
import { BookmarkStatus } from './bookmark-status';
import { bookmarkRoots } from '@oripel/core/bookmarks';
import { useBookmarks } from '../lib/bookmark-context';
import { Tabs, TabsList } from './tabs';
import {
  SidebarHeader,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarSeparator,
} from './sidebar';
import {
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from './input-group';
import {
  SearchSurface,
  SearchInputRow,
  SearchEngineButton,
  SearchSubmitButton,
} from './search-input-row';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import type { BackgroundTransition } from '../hooks/use-background-transition';
import { useDailyGreeting } from '../lib/use-daily-greeting';

// A desktop presentation viewport, scaled as one surface. Never mount StartPage,
// SearchBox, SidebarProvider, drag controls or another preference store here.
const WIDTH = 1600;
const HEIGHT = 900;
const noop = () => {};

// Keep the greeting line reserved even when the greeting is off (same as the
// real home page), so the preview island cannot change position either.
const ZERO_WIDTH_SPACE = '​';

export function HomePreview({
  preferences,
  category,
  wallpaperUrl,
  backgroundScene,
  previewMode = 'home',
  onPreviewModeChange,
}: {
  preferences: Preferences;
  category: string;
  wallpaperUrl: string;
  backgroundScene?: BackgroundTransition;
  previewMode?: 'home' | 'ai';
  onPreviewModeChange?: ((mode: 'home' | 'ai') => void) | undefined;
}) {
  const aiSize: AiIslandSize = parseLayoutPreferences(
    preferences.layout,
  ).aiSize;
  const pelStyle: CSSProperties =
    aiSize === 'max'
      ? {
          position: 'absolute',
          top: 8,
          bottom: 8,
          left: 0,
          right: 8,
        }
      : aiSize === 'large'
        ? {
            width: 'min(82rem, calc(100% - 1.5rem))',
            height: 'min(60rem, 92%, calc(100% - 1.5rem))',
          }
        : {
            width: 'min(68rem, calc(100% - 2rem))',
            height: 'min(48rem, 85%, calc(100% - 2rem))',
          };
  const bookmarks = useBookmarks();
  // The preview never owns the accent quota and never reads the page session:
  // it just renders the current settings like a second tab opened later.
  const greeting = useDailyGreeting({
    settings: preferences.greetingSettings,
    consumeAccent: false,
    claimAllowed: false,
  });
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const categoriesRef = useScrollEdges<HTMLDivElement>('x');
  const sitesRef = useScrollEdges<HTMLDivElement>('y');
  const bookmarksRef = useScrollEdges<HTMLElement>('y');
  const navigation = preferences.navigation;
  const catalog = favoriteCatalog(navigation);
  const categories = visibleCategories(
    navigation.categoryOrder,
    catalog.categories,
    catalog.sites,
  );
  const selected = categories.some(({ id }) => id === category)
    ? category
    : (categories[0]?.id ?? '');
  const sites = categorySites(
    selected,
    navigation.siteOrder[selected] ?? [],
    catalog.sites,
  );
  const percent = navigation.favoritesPercent ?? 60;
  const openFolders = new Set(navigation.openFolderIds);

  useLayoutEffect(() => {
    const list = categoriesRef.current;
    const tab = list?.querySelector<HTMLElement>(
      '[data-slot=tabs-trigger][data-state=active]',
    );
    if (!list || !tab) return;
    const inset = list.scrollWidth > list.clientWidth ? 12 : 0;
    // Use layout coordinates within this scaled, read-only strip. Never scroll
    // an ancestor (scrollIntoView could move the actual settings page).
    if (tab.offsetLeft < list.scrollLeft + inset)
      list.scrollLeft = Math.max(0, tab.offsetLeft - inset);
    else if (
      tab.offsetLeft + tab.offsetWidth >
      list.scrollLeft + list.clientWidth - inset
    )
      list.scrollLeft =
        tab.offsetLeft + tab.offsetWidth - list.clientWidth + inset;
  }, [selected, categoriesRef, navigation]);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const resize = () => {
      if (node.clientWidth && canvas.current)
        canvas.current.style.transform = `scale(${node.clientWidth / WIDTH})`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <aside
      className="settings-preview"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div className="home-preview" data-testid="home-preview">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="preview-title">
            首页预览
          </h2>
          {onPreviewModeChange && (
            <ToggleGroup
              type="single"
              spacing={0}
              size="sm"
              value={previewMode}
              onValueChange={(next) => {
                if (next === 'home' || next === 'ai') onPreviewModeChange(next);
              }}
              aria-label="预览模式"
              className="appearance-segments"
            >
              <ToggleGroupItem value="home" aria-label="首页">
                <span>首页</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="ai" aria-label="Pel">
                <span>Pel</span>
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        </div>
        <div
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
        >
          <AspectRatio
            ref={frame}
            ratio={16 / 9}
            className="home-preview-frame"
          >
            <div
              ref={canvas}
              className="home-preview-viewport"
              aria-hidden="true"
              inert
            >
              <HomeCanvas
                background={preferences.background}
                settings={backgroundSettings(preferences)}
                wallpaperUrl={wallpaperUrl}
                {...(backgroundScene ? { scene: backgroundScene } : {})}
                className="home-preview-canvas"
                data-preview-background={preferences.background}
                style={
                  {
                    width: WIDTH,
                    height: HEIGHT,
                    '--home-canvas-height': `${HEIGHT}px`,
                  } as CSSProperties
                }
              >
                <div
                  className="home-preview-navigation"
                  data-preview-navigation=""
                >
                  <SidebarHeader className="flex-row items-center justify-between px-5 pt-4 pb-3">
                    <BrandWordmark
                      readOnly
                      text={preferences.identity?.wordmark}
                      color={preferences.identity?.wordmarkColor}
                    />
                  </SidebarHeader>
                  <Tabs value={selected} className="min-h-0 flex-1 gap-1">
                    {categories.length > 0 && (
                      <TabsList
                        ref={categoriesRef}
                        aria-label="预览分类"
                        className="nav-scroll relative mx-3 max-w-[calc(100%-1.5rem)] shrink-0 justify-start gap-1 overflow-x-auto overflow-y-hidden rounded-lg bg-transparent p-0"
                        data-axis="x"
                      >
                        {categories.map((category) => (
                          <CategoryTab
                            key={category.id}
                            value={category.id}
                            asChild
                          >
                            <span tabIndex={-1}>{category.name}</span>
                          </CategoryTab>
                        ))}
                      </TabsList>
                    )}
                    <div
                      className="home-preview-sections"
                      style={{
                        gridTemplateRows: `minmax(120px, ${percent}fr) 1px minmax(140px, ${100 - percent}fr)`,
                      }}
                    >
                      <div
                        ref={sitesRef}
                        className="nav-scroll min-h-0 overflow-x-hidden overflow-y-auto px-2 py-2"
                        data-axis="y"
                        data-preview-sites=""
                      >
                        {categories.length ? (
                          <WebsiteMenu sites={sites} readOnly />
                        ) : (
                          <p className="px-3 py-1 text-sm text-muted-foreground">
                            暂无常用网站
                          </p>
                        )}
                      </div>
                      <div className="mx-3 bg-border" />
                      <section
                        ref={bookmarksRef}
                        className="nav-scroll min-h-0 overflow-x-hidden overflow-y-auto"
                        data-axis="y"
                      >
                        <SidebarGroup>
                          <SidebarGroupLabel className="type-label text-muted-foreground">
                            书签
                          </SidebarGroupLabel>
                          <SidebarGroupContent>
                            <BookmarkStatus readOnly />
                            <SidebarMenu>
                              <BookmarkTreeItems
                                nodes={bookmarkRoots(bookmarks.nodes)}
                                scope={bookmarks.scope}
                                openFolders={openFolders}
                                onToggle={noop}
                                onNavigate={noop}
                                readOnly
                              />
                            </SidebarMenu>
                          </SidebarGroupContent>
                        </SidebarGroup>
                      </section>
                    </div>
                  </Tabs>
                  <SidebarSeparator className="data-[orientation=horizontal]:w-auto" />
                  <SidebarFooter>
                    <NavigationModeSwitch mode="home" />
                  </SidebarFooter>
                </div>
                <div className="home-preview-main relative">
                  <div
                    className={
                      previewMode === 'ai'
                        ? 'search-stage space-y-6 opacity-0 pointer-events-none'
                        : 'search-stage space-y-6'
                    }
                  >
                    {/* Mirrors the real home: the greeting slot always keeps
                        its line so toggling the greeting cannot move the
                        preview island either. */}
                    <HomeGreeting
                      scene={backgroundScene}
                      className="text-2xl"
                      data-greeting-off={greeting.enabled ? undefined : ''}
                    >
                      {greeting.enabled ? greeting.text : ZERO_WIDTH_SPACE}
                    </HomeGreeting>
                    <SearchSurface>
                      <SearchInputRow>
                        <InputGroupInput
                          readOnly
                          tabIndex={-1}
                          className="h-full pr-2 pl-2"
                          placeholder="搜索，或输入网址"
                        />
                        <InputGroupAddon>
                          <SearchEngineButton
                            engineId={preferences.engine}
                            tabIndex={-1}
                          />
                        </InputGroupAddon>
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton
                            size="icon-sm"
                            className="invisible text-muted-foreground"
                            disabled
                          >
                            <X />
                          </InputGroupButton>
                          <SearchSubmitButton type="button" disabled />
                        </InputGroupAddon>
                      </SearchInputRow>
                    </SearchSurface>
                  </div>
                  {previewMode === 'ai' && (
                    <div
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      data-testid="home-preview-pel-stage"
                    >
                      <div
                        data-testid="home-preview-pel"
                        data-preview-ai-size={aiSize}
                        style={pelStyle}
                        className="flex overflow-hidden rounded-[1.25rem] border border-border/75 bg-background/95 shadow-xl transition-all duration-200"
                      >
                        <div className="w-48 shrink-0 space-y-3 border-r border-border/50 bg-muted/25 p-4">
                          <div className="type-label text-foreground">Pel</div>
                          <div className="space-y-2">
                            <div className="h-7 rounded-md bg-muted/60" />
                            <div className="h-7 rounded-md bg-muted/40" />
                          </div>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col justify-between p-6">
                          <div className="mx-auto w-full max-w-2xl space-y-4">
                            <div className="ml-auto h-9 w-56 rounded-2xl bg-muted/65" />
                            <div className="h-24 w-full rounded-xl border border-border/50 bg-muted/25" />
                          </div>
                          <div className="mx-auto h-12 w-full max-w-2xl rounded-2xl border border-border/60 bg-muted/20" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </HomeCanvas>
            </div>
          </AspectRatio>
        </div>
        <p id={descriptionId} className="preview-description mt-3">
          设置实时同步 · 不可操作
        </p>
      </div>
    </aside>
  );
}
