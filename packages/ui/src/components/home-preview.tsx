import { revealHorizontalItem } from '../lib/reveal-horizontal-item';
import { useReducedMotion } from '../lib/category-motion';
import {
  cancelFlip,
  playHorizontalFlip,
  prepareHorizontalFlip,
  recordFlipPositions,
} from '../lib/motion';
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { ArrowUp, X } from 'lucide-react';
import { NavigationModeSwitch } from './navigation-mode-switch';
import {
  backgroundSettings,
  resolvedSolidColor,
} from '@oripel/core/background';
import { THEME_ENVIRONMENT } from '@oripel/core/theme';
import {
  parseLayoutPreferences,
  type AiIslandSize,
  type Preferences,
} from '@oripel/core/preferences';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import { categorySites, visibleCategories } from '@oripel/core/navigation';
import { AspectRatio } from './aspect-ratio';
import { HomeCanvas, HomeGreeting } from './home-canvas';
import {
  BrandWordmark,
  CategoryTab,
  WebsiteMenu,
} from './navigation-presentation';
import { PreferenceBookmarkTreeItems } from './bookmark-folder';
import { BookmarkStatus } from './bookmark-status';
import { useSidebarBookmarks } from '../lib/bookmark-context';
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
import {
  equalPreferenceValues,
  usePreferencesSelector,
} from '../lib/use-preferences';
import { useNavigationViewing } from '../lib/navigation-viewing-context';
import { useI18n } from '../lib/use-i18n';
import { categoryDisplayName } from '../lib/category-display';

// A desktop presentation viewport, scaled as one surface. Never mount StartPage,
// SearchBox, SidebarProvider, drag controls or another preference store here.
const WIDTH = 1600;
const HEIGHT = 900;
const noop = () => {};

// Keep the greeting line reserved even when the greeting is off (same as the
// real home page), so the preview island cannot change position either.
const ZERO_WIDTH_SPACE = '​';

function HomePreviewView({
  preferences,
  visible,
  category: categoryProp,
  wallpaperUrl,
  backgroundScene,
  previewMode = 'home',
}: {
  preferences: Pick<
    Preferences,
    | 'layout'
    | 'greetingSettings'
    | 'background'
    | 'backgroundSettings'
    | 'themePalette'
    | 'themeMode'
    | 'identity'
    | 'engine'
  >;
  visible: boolean;
  category?: string;
  wallpaperUrl: string;
  backgroundScene?: BackgroundTransition;
  previewMode?: 'home' | 'ai';
}) {
  const { t, language } = useI18n();
  const viewing = useNavigationViewing(visible && categoryProp === undefined);
  const [lastCategory, setLastCategory] = useState('');
  const category = visible
    ? (categoryProp ?? viewing?.viewing ?? '')
    : lastCategory;
  if (visible && category !== lastCategory) setLastCategory(category);
  const layout = parseLayoutPreferences(preferences.layout);
  const aiSize: AiIslandSize = layout.aiSize;
  const targetSearchWidth =
    layout.searchWidth === 'compact'
      ? '30rem'
      : layout.searchWidth === 'spacious'
        ? '37.5rem'
        : '33.75rem';
  const targetNavWidth =
    layout.navigationWidth === 'compact'
      ? '15rem'
      : layout.navigationWidth === 'spacious'
        ? '19rem'
        : '17rem';
  const previewIslandRef = useRef<HTMLDivElement>(null);
  const [islandMorph, setIslandMorph] = useState(false);
  const [prevIslandKey, setPrevIslandKey] = useState({
    mode: previewMode,
    size: aiSize,
  });
  if (prevIslandKey.mode !== previewMode || prevIslandKey.size !== aiSize) {
    setPrevIslandKey({ mode: previewMode, size: aiSize });
    if (
      (prevIslandKey.mode !== previewMode ||
        (previewMode === 'ai' && prevIslandKey.size !== aiSize)) &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      setIslandMorph(true);
  }
  useEffect(() => {
    if (!islandMorph) return;
    const timer = window.setTimeout(() => setIslandMorph(false), 700);
    return () => window.clearTimeout(timer);
  }, [islandMorph]);
  const bookmarks = useSidebarBookmarks();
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
  const navigation = usePreferencesSelector(
    ({ navigation }) => ({
      catalog: favoriteCatalog(navigation),
      categoryOrder: navigation.categoryOrder,
      siteOrder: navigation.siteOrder,
      favoritesPercent: navigation.favoritesPercent,
    }),
    equalPreferenceValues,
  );
  const { catalog } = navigation;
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

  useLayoutEffect(() => {
    const list = categoriesRef.current;
    const tab = list?.querySelector<HTMLElement>(
      '[data-slot=tabs-trigger][data-state=active]',
    );
    if (!list || !tab) return;
    // Use layout coordinates in the scaled strip without scrolling its ancestors.
    revealHorizontalItem(list, tab);
  }, [selected, categoriesRef, navigation]);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const resize = () => {
      if (node.clientWidth && canvas.current) {
        canvas.current.style.transform = `scale(${node.clientWidth / WIDTH})`;
        recordFlipPositions(
          [
            canvas.current.querySelector<HTMLElement>(
              '.home-preview-navigation',
            ),
            canvas.current.querySelector<HTMLElement>('.home-preview-main'),
          ],
          'offset',
        );
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const reduce = useReducedMotion();
  const previousNavigationSide = useRef(layout.navigationSide);
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const targets = [
      root.querySelector<HTMLElement>('.home-preview-navigation'),
      root.querySelector<HTMLElement>('.home-preview-main'),
    ];
    const sideChanged =
      previousNavigationSide.current !== layout.navigationSide;
    previousNavigationSide.current = layout.navigationSide;
    if (sideChanged) {
      const snapshots = prepareHorizontalFlip(targets);
      playHorizontalFlip(snapshots, 'island', reduce, undefined, 'offset');
    } else {
      if (reduce) {
        for (const el of targets) cancelFlip(el);
      }
      recordFlipPositions(targets, 'offset');
    }
  }, [layout.navigationSide, layout.navigationWidth, reduce]);

  return (
    <aside
      className="settings-preview"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div className="home-preview" data-testid="home-preview">
        <h2 id={titleId} className="preview-title mb-3">
          {t('settings.preview.home')}
        </h2>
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
                resolvedColor={resolvedSolidColor(
                  backgroundSettings(preferences),
                  preferences.themePalette ?? 'default',
                  preferences.themeMode === 'system'
                    ? typeof window !== 'undefined' &&
                      matchMedia(THEME_ENVIRONMENT.systemQuery).matches
                      ? 'dark'
                      : 'light'
                    : preferences.themeMode,
                )}
                wallpaperUrl={wallpaperUrl}
                {...(backgroundScene ? { scene: backgroundScene } : {})}
                className="home-preview-canvas"
                data-preview-background={preferences.background}
                data-navigation-side={layout.navigationSide}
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
                      text={preferences.identity?.wordmark}
                      color={preferences.identity?.wordmarkColor}
                      font={preferences.identity?.wordmarkFont}
                    />
                  </SidebarHeader>
                  <Tabs value={selected} className="min-h-0 flex-1 gap-1">
                    <div
                      className="home-preview-sections"
                      style={{
                        gridTemplateRows: `minmax(120px, ${percent}fr) 1px minmax(140px, ${100 - percent}fr)`,
                      }}
                    >
                      <div className="flex min-h-0 min-w-0 flex-col gap-2 pt-2">
                        {categories.length > 0 && (
                          <TabsList
                            ref={categoriesRef}
                            aria-label={t('settings.preview.categories')}
                            className="nav-scroll relative mx-3 max-w-[calc(100%-1.5rem)] shrink-0 justify-start gap-1 overflow-x-auto overflow-y-hidden rounded-lg bg-transparent p-0"
                            data-axis="x"
                          >
                            {categories.map((category) => (
                              <CategoryTab
                                key={category.id}
                                value={category.id}
                                asChild
                              >
                                <span tabIndex={-1}>
                                  {categoryDisplayName(category, language)}
                                </span>
                              </CategoryTab>
                            ))}
                          </TabsList>
                        )}
                        <div
                          ref={sitesRef}
                          className="nav-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2"
                          data-axis="y"
                          data-preview-sites=""
                        >
                          {categories.length ? (
                            <WebsiteMenu sites={sites} readOnly />
                          ) : (
                            <p className="px-3 py-1 text-sm text-muted-foreground">
                              {t('settings.preview.noSites')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="mx-3 bg-border" />
                      <section
                        ref={bookmarksRef}
                        className="nav-scroll min-h-0 overflow-x-hidden overflow-y-auto"
                        data-axis="y"
                      >
                        <SidebarGroup>
                          <SidebarGroupLabel className="type-label text-muted-foreground">
                            {t('settings.preview.bookmarks')}
                          </SidebarGroupLabel>
                          <SidebarGroupContent>
                            <BookmarkStatus readOnly />
                            <SidebarMenu>
                              <PreferenceBookmarkTreeItems
                                nodes={bookmarks.nodes}
                                scope={bookmarks.scope}
                                visible={visible}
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
                    <NavigationModeSwitch
                      mode={previewMode === 'ai' ? 'ai' : 'home'}
                      mirrored={
                        layout.navigationSide === 'right' &&
                        layout.mirrorRightLayout
                      }
                      navigationSide={layout.navigationSide}
                    />
                  </SidebarFooter>
                </div>
                <div
                  className="home-preview-main"
                  data-preview-mode={previewMode}
                  data-island-morph={islandMorph ? 'true' : undefined}
                >
                  <div className="search-stage space-y-6">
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
                    <div
                      className="home-preview-island-slot"
                      aria-hidden="true"
                    />
                  </div>
                  <div
                    ref={previewIslandRef}
                    className="home-preview-island"
                    data-testid="home-preview-island"
                    data-preview-mode={previewMode}
                    data-preview-ai-size={aiSize}
                    data-island-morph={islandMorph ? 'true' : undefined}
                    style={
                      islandMorph
                        ? ({
                            '--preview-target-search-width': targetSearchWidth,
                            '--preview-target-nav-width': targetNavWidth,
                          } as CSSProperties)
                        : undefined
                    }
                    onTransitionEnd={(event) => {
                      if (
                        event.target !== event.currentTarget ||
                        previewMode !== 'home' ||
                        (event.propertyName !== 'width' &&
                          event.propertyName !== 'height')
                      )
                        return;
                      const stillRunning = event.currentTarget
                        .getAnimations()
                        .some(
                          (animation) =>
                            animation.playState === 'running' &&
                            'transitionProperty' in animation &&
                            (animation.transitionProperty === 'width' ||
                              animation.transitionProperty === 'height'),
                        );
                      if (!stillRunning) setIslandMorph(false);
                    }}
                    onTransitionCancel={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (previewMode === 'home') setIslandMorph(false);
                    }}
                  >
                    <div
                      className="primary-island-surface"
                      aria-hidden="true"
                    />
                    <div className="home-preview-search-layer">
                      <SearchSurface>
                        <SearchInputRow>
                          <InputGroupInput
                            readOnly
                            tabIndex={-1}
                            className="h-full pr-2 pl-2"
                            placeholder={t('search.placeholder')}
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
                    <div
                      className="home-preview-pel-layer"
                      data-testid="home-preview-pel"
                      data-preview-ai-size={aiSize}
                    >
                      <header className="flex shrink-0 items-center px-6 pt-5 pb-3">
                        <span className="type-label text-foreground">Pel</span>
                      </header>
                      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-10 pb-12">
                        <div className="flex w-[36rem] shrink-0 flex-col items-center gap-6">
                          <div className="space-y-2 text-center">
                            <p className="whitespace-nowrap text-2xl font-medium tracking-tight text-foreground">
                              {t('settings.preview.aiTitle')}
                            </p>
                            <p className="whitespace-nowrap text-sm text-muted-foreground">
                              {t('settings.preview.aiDescription')}
                            </p>
                          </div>
                          <div className="flex w-full items-center justify-between rounded-2xl border border-input bg-card px-4 py-3 shadow-xs">
                            <span className="whitespace-nowrap text-sm text-muted-foreground">
                              {t('settings.preview.aiPlaceholder')}
                            </span>
                            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                              <ArrowUp className="size-4" />
                            </span>
                          </div>
                          <div className="flex items-center justify-center gap-2">
                            <span className="whitespace-nowrap rounded-full border border-border/75 bg-background/60 px-3.5 py-1.5 text-xs text-muted-foreground">
                              {t('settings.preview.aiChipSites')}
                            </span>
                            <span className="whitespace-nowrap rounded-full border border-border/75 bg-background/60 px-3.5 py-1.5 text-xs text-muted-foreground">
                              {t('settings.preview.aiChipLayout')}
                            </span>
                            <span className="whitespace-nowrap rounded-full border border-border/75 bg-background/60 px-3.5 py-1.5 text-xs text-muted-foreground">
                              {t('settings.preview.aiChipBookmarks')}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </HomeCanvas>
            </div>
          </AspectRatio>
        </div>
        <p id={descriptionId} className="preview-description mt-3">
          {t('settings.preview.live')}
        </p>
      </div>
    </aside>
  );
}

export const HomePreview = memo(HomePreviewView);
