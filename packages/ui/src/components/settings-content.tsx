import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  Bookmark,
  Globe,
  Palette,
  Type,
  SlidersHorizontal,
  Search,
  MessageSquare,
  BotMessageSquare,
} from 'lucide-react';
import {
  parseLayoutPreferences,
  type LayoutPreferences,
  type Preferences,
} from '@oripel/core/preferences';
import type { GreetingSettings } from '@oripel/core/greeting';
import {
  backgroundSettings,
  type BackgroundUpdate,
} from '@oripel/core/background';
import { IdentityPicker } from './identity-picker';
import { HomePreview } from './home-preview';
import { NavigationIslandPreview } from './resource-sidebar';
import { BackgroundPicker } from './background-picker';
import { ThemePicker } from './theme-picker';
import { LayoutPicker } from './layout-picker';
import { GreetingPicker } from './greeting-picker';
import { SettingsTabs } from './settings-tabs';
import type { BackgroundTransition } from '../hooks/use-background-transition';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { useSlidingIndicator } from '../hooks/use-sliding-indicator';
import { useReducedMotion } from '../lib/category-motion';
import {
  cancelFlip,
  playHorizontalFlip,
  prepareHorizontalFlip,
  recordFlipPositions,
} from '../lib/motion';
import { ScrollArea } from './scroll-area';
import type { ThemeMode, ThemePalette } from '@oripel/core/theme';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from './sidebar';
import { animateWithContent } from '../lib/motion';
import { useContentSwitch } from '../hooks/use-content-switch';
const DataManagement = lazy(() =>
  import('./data-management').then((module) => ({
    default: module.DataManagement,
  })),
);
const WebsiteManagement = lazy(() =>
  import('./website-management').then((module) => ({
    default: module.WebsiteManagement,
  })),
);
const BookmarkManagement = lazy(() =>
  import('./bookmark-management').then((module) => ({
    default: module.BookmarkManagement,
  })),
);
import { Button } from './button';
import { SearchSettings } from './search-settings';
import type { useAiHistory } from '../lib/use-ai-history';
import { AiSettings } from './ai-settings';
import type { AiService } from '@oripel/core/ai';
import type { AiConfiguration } from '../lib/use-ai-configuration';

export type SettingsPage =
  | 'appearance'
  | 'identity'
  | 'greeting'
  | 'sites'
  | 'bookmarks'
  | 'search'
  | 'ai'
  | 'general';

const sections = [
  {
    label: '个性化',
    items: [
      { id: 'appearance', label: '主题与布局', icon: Palette },
      { id: 'identity', label: '名称与图标', icon: Type },
      { id: 'greeting', label: '欢迎语', icon: MessageSquare },
    ],
  },
  {
    label: '使用偏好',
    items: [
      { id: 'search', label: '搜索', icon: Search },
      { id: 'ai', label: 'Pel', icon: BotMessageSquare },
    ],
  },
  {
    label: '内容管理',
    items: [
      { id: 'sites', label: '网站与分类', icon: Globe },
      { id: 'bookmarks', label: '书签', icon: Bookmark },
      { id: 'general', label: '数据与备份', icon: SlidersHorizontal },
    ],
  },
] as const;

export function SettingsNavigation({
  page,
  onSelect,
}: {
  page: SettingsPage;
  onSelect: (page: SettingsPage) => void;
}) {
  const navRef = useScrollEdges<HTMLElement>('y');
  const { pill } = useSlidingIndicator(
    navRef,
    page,
    '[data-sidebar=menu-button]',
    '[aria-current=page]',
  );
  return (
    <nav
      ref={navRef}
      aria-label="设置导航"
      data-axis="y"
      className="nav-scroll relative h-full min-h-0 overflow-x-hidden overflow-y-auto"
    >
      <span
        ref={pill}
        aria-hidden="true"
        data-settings-nav-indicator=""
        className="pointer-events-none absolute top-0 left-0 z-0 rounded-md bg-sidebar-accent"
      />
      {sections.map((section) => (
        <SidebarGroup key={section.label} className="z-10">
          <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
          <SidebarMenu>
            {section.items.map((item) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  aria-label={item.id === 'search' ? '搜索设置' : undefined}
                  isActive={page === item.id}
                  className="data-[active=true]:bg-transparent data-[active=true]:hover:bg-transparent data-[active=true]:active:bg-transparent"
                  aria-current={page === item.id ? 'page' : undefined}
                  aria-controls={`settings-page-${item.id}`}
                  onClick={() => onSelect(item.id)}
                >
                  <item.icon className="text-muted-foreground" />
                  <span>{item.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  );
}

// A shared surface follows the displayed panel's animation, never a separate clock.
function previewGroup(page: SettingsPage) {
  return page === 'appearance' || page === 'identity' || page === 'greeting'
    ? 'personal'
    : page === 'sites' || page === 'bookmarks'
      ? 'management'
      : null;
}

function usePreviewHandoff(
  group: 'personal' | 'management',
  page: SettingsPage,
  content: ReturnType<typeof useContentSwitch<SettingsPage>>,
) {
  const { phase, getAnimation } = content;
  const displayed = previewGroup(content.displayed) === group;
  const target = previewGroup(page) === group;
  const previewRef = useRef<HTMLDivElement>(null);
  const previewAnimation = useRef<Animation | null>(null);
  const previewWasVisible = useRef(displayed);
  useLayoutEffect(() => {
    const node = previewRef.current;
    if (!node) return;
    const from = previewAnimation.current
      ? Number(getComputedStyle(node).opacity)
      : previewWasVisible.current
        ? 1
        : 0;
    previewAnimation.current?.cancel();
    previewAnimation.current = null;
    previewWasVisible.current = displayed;
    const primary = getAnimation();
    const to = displayed && !(phase === 'exiting' && !target) ? 1 : 0;
    node.style.opacity = String(to);
    if (!displayed || !primary?.effect || from === to) return;
    const follower = node.animate(
      [{ opacity: from }, { opacity: to }],
      primary.effect.getTiming(),
    );
    previewAnimation.current = follower;
    // Both effects use the primary panel's document timeline and start time.
    // Reading the current pose before cancellation also preserves reversals.
    Promise.all([primary.ready, follower.ready])
      .then(() => {
        if (previewAnimation.current === follower && primary.startTime !== null)
          follower.startTime = primary.startTime;
      })
      .catch(() => {
        /* A newer page transition cancelled this pair. */
      });
  }, [page, content.displayed, target, displayed, phase, getAnimation]);
  useLayoutEffect(() => () => previewAnimation.current?.cancel(), []);
  return previewRef;
}

// Only bookkeeping for followers of the existing column animation. Page IDs
// and phases continue to come exclusively from useContentSwitch.
function useManagementPreviewMotion(
  page: SettingsPage,
  content: ReturnType<typeof useContentSwitch<SettingsPage>>,
  previewRef: RefObject<HTMLDivElement | null>,
) {
  const animations = useRef<{
    caption: Animation | null;
    emphasis: { value: Animation; target: SettingsPage } | null;
  }>({ caption: null, emphasis: null });
  const { displayed, phase, getAnimation } = content;
  useLayoutEffect(() => {
    const island = previewRef.current?.querySelector<HTMLElement>(
      '.management-navigation-island',
    );
    const caption = previewRef.current?.querySelector<HTMLElement>(
      '[data-management-caption]',
    );
    if (!island || !caption) return;
    const local = animations.current;
    const fromOpacity = getComputedStyle(caption).opacity;
    const fromWeight = getComputedStyle(island).getPropertyValue(
      '--preview-bookmarks-weight',
    );
    const primary = getAnimation();
    const managementDisplayed = previewGroup(displayed) === 'management';
    const within = managementDisplayed && previewGroup(page) === 'management';
    const exiting = phase === 'exiting';
    const reset = () => {
      local.caption?.cancel();
      local.emphasis?.value.cancel();
      local.caption = null;
      local.emphasis = null;
      caption.style.opacity = '1';
      island.style.setProperty(
        '--preview-bookmarks-weight',
        displayed === 'bookmarks' ? '1' : '0',
      );
    };
    if (!managementDisplayed || phase === 'idle' || !primary?.effect) {
      reset();
      return;
    }
    if (!within) {
      // The outer preview now owns the exit. Hold the local pose instead of
      // brightening the caption or restoring a color endpoint underneath it.
      local.caption?.cancel();
      local.emphasis?.value.cancel();
      caption.style.opacity = fromOpacity;
      island.style.setProperty('--preview-bookmarks-weight', fromWeight);
      // Retain cancelled handles until hidden/reset so an immediate return can
      // resume this held pose rather than treating it as a fresh group entry.
      return;
    }
    if (!exiting && !local.caption) {
      reset(); // First entry from another group: only the outer preview fades.
      return;
    }
    local.caption?.cancel();
    const opacity = exiting ? '0' : '1';
    caption.style.opacity = opacity;
    local.caption = animateWithContent(
      caption,
      [{ opacity: fromOpacity }, { opacity }],
      primary,
    );
    if (
      !local.emphasis ||
      local.emphasis.target !== page ||
      local.emphasis.value.playState === 'idle'
    ) {
      local.emphasis?.value.cancel();
      const weight = page === 'bookmarks' ? '1' : '0';
      island.style.setProperty('--preview-bookmarks-weight', weight);
      // One curve spans exit + entry. Keep it at the content handoff; only a
      // new target (or return from an outer exit) starts from the rendered pose.
      local.emphasis = {
        target: page,
        value: animateWithContent(
          island,
          [
            { '--preview-bookmarks-weight': fromWeight },
            { '--preview-bookmarks-weight': weight },
          ],
          primary,
          exiting ? 2 : 1,
        ),
      };
    }
  }, [page, displayed, phase, getAnimation, previewRef]);
  useLayoutEffect(
    () => () => {
      animations.current.caption?.cancel();
      animations.current.emphasis?.value.cancel();
    },
    [],
  );
}

export function SettingsContent({
  page,
  aiService,
  aiHistory,
  aiConfiguration,
  active,
  visible,
  preferences,
  mirrored,
  previewCategory,
  onBackgroundChange,
  wallpaperUrl,
  backgroundScene,
  onThemeChange,
  onThemePaletteChange,
  onLayoutChange,
  onGreetingChange,
  onReturn,
}: {
  page: SettingsPage;
  aiService: AiService | undefined;
  aiHistory: ReturnType<typeof useAiHistory>;
  aiConfiguration: AiConfiguration;
  active: boolean;
  visible: boolean;
  preferences: Preferences;
  mirrored: boolean;
  previewCategory: string;
  onBackgroundChange: (background: BackgroundUpdate) => void;
  wallpaperUrl: string;
  backgroundScene?: BackgroundTransition;
  onThemeChange: (mode: ThemeMode) => void;
  onThemePaletteChange: (palette: ThemePalette) => void;
  onLayoutChange: (patch: Partial<LayoutPreferences>) => void;
  onGreetingChange: (settings: GreetingSettings) => void;
  onReturn: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const navigationSide = parseLayoutPreferences(
    preferences.layout,
  ).navigationSide;
  const content = useContentSwitch(page);
  const previousMirror = useRef({ mirrored, navigationSide });
  useLayoutEffect(() => {
    const container = ref.current;
    const mirrorSwitched =
      previousMirror.current.mirrored !== mirrored &&
      previousMirror.current.navigationSide === 'right' &&
      navigationSide === 'right';
    previousMirror.current = { mirrored, navigationSide };
    const root = document.documentElement;
    const targets = container
      ? [
          container.querySelector<HTMLElement>(
            ".settings-page[data-active='true'] > .settings-page-body.settings-appearance > *",
          ),
          container.querySelector<HTMLElement>(
            ".settings-shared-preview[data-visible='true'] > :is(.settings-preview, .management-preview)",
          ),
        ]
      : [];
    const snapshots = mirrorSwitched ? prepareHorizontalFlip(targets) : [];
    if (mirrored) root.dataset.mirrorRight = 'true';
    else delete root.dataset.mirrorRight;
    if (mirrorSwitched) {
      playHorizontalFlip(snapshots, 'content', reduce);
    } else {
      if (reduce) {
        for (const el of targets) cancelFlip(el);
      }
      recordFlipPositions(targets);
    }
  }, [
    mirrored,
    navigationSide,
    page,
    content.displayed,
    active,
    visible,
    reduce,
  ]);
  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    const onResize = () => {
      recordFlipPositions([
        container.querySelector<HTMLElement>(
          ".settings-page[data-active='true'] > .settings-page-body.settings-appearance > *",
        ),
        container.querySelector<HTMLElement>(
          ".settings-shared-preview[data-visible='true'] > :is(.settings-preview, .management-preview)",
        ),
      ]);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [generalVisited, setGeneralVisited] = useState(false);
  if (page === 'general' && !generalVisited) setGeneralVisited(true);
  const [sitesVisited, setSitesVisited] = useState(false);
  const [bookmarksVisited, setBookmarksVisited] = useState(false);
  const [previewVisited, setPreviewVisited] = useState(false);
  if (page === 'sites' && !sitesVisited) setSitesVisited(true);
  if (page === 'bookmarks' && !bookmarksVisited) setBookmarksVisited(true);
  const personalPage =
    page === 'appearance' || page === 'identity' || page === 'greeting';
  const personalDisplayed = previewGroup(content.displayed) === 'personal';
  const managementPage = page === 'sites' || page === 'bookmarks';
  const managementDisplayed =
    content.displayed === 'sites' || content.displayed === 'bookmarks';
  const previewRef = usePreviewHandoff('personal', page, content);
  const managementPreviewRef = usePreviewHandoff('management', page, content);
  useManagementPreviewMotion(page, content, managementPreviewRef);
  const [managementVisited, setManagementVisited] = useState(false);
  if (visible && managementPage && !managementVisited)
    setManagementVisited(true);
  const [managementCategory, setManagementCategory] = useState('');
  const [managementTab, setManagementTab] = useState('categories');
  const [appearanceTab, setAppearanceTab] = useState('theme');
  const [bookmarkLocation, setBookmarkLocation] = useState('');
  const [previewMode, setPreviewMode] = useState<'home' | 'ai'>('home');
  const [previewModePage, setPreviewModePage] = useState<SettingsPage>(page);
  if (previewModePage !== page) {
    setPreviewModePage(page);
    if (page !== 'appearance' && previewMode !== 'home') setPreviewMode('home');
  }
  const activePreviewMode = page === 'appearance' ? previewMode : 'home';
  const handleLayoutChange = (patch: Partial<LayoutPreferences>) => {
    if (patch.aiSize !== undefined) setPreviewMode('ai');
    else if (
      patch.searchWidth !== undefined ||
      patch.navigationWidth !== undefined
    )
      setPreviewMode('home');
    onLayoutChange(patch);
  };
  if (visible && personalPage && !previewVisited) setPreviewVisited(true);
  useEffect(() => {
    if (active && content.displayed === page && content.phase === 'idle')
      ref.current
        ?.querySelector<HTMLElement>(`#settings-page-${page} h1`)
        ?.focus({ preventScroll: true });
  }, [page, active, content.displayed, content.phase]);
  return (
    <div
      ref={ref}
      className="settings-content"
      data-content-phase={content.phase}
    >
      <div className="settings-header-divider" aria-hidden="true" />
      {sections
        .flatMap<{ id: SettingsPage; label: string }>(
          (section) => section.items,
        )
        .map((item) => (
          <section
            key={item.id}
            id={`settings-page-${item.id}`}
            data-settings-page={item.id}
            data-content-id={item.id}
            className="settings-page"
            ref={content.panelRef(item.id)}
            data-active={content.displayed === item.id}
            aria-hidden={
              page !== item.id || content.displayed !== item.id || undefined
            }
            inert={
              page !== item.id ||
              content.displayed !== item.id ||
              content.phase === 'exiting'
            }
            aria-labelledby={`settings-title-${item.id}`}
          >
            <header className="settings-page-header">
              <div className="flex items-center gap-3">
                <SidebarTrigger
                  className="md:hidden"
                  aria-label="打开设置导航"
                />
                <h1
                  id={`settings-title-${item.id}`}
                  tabIndex={-1}
                  className="type-page-title outline-none"
                >
                  {item.label}
                </h1>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="ghost"
                  size="sm"
                  className="md:hidden"
                  onClick={onReturn}
                >
                  返回首页
                </Button>
              </div>
            </header>
            <div
              className={
                previewGroup(item.id) === 'personal'
                  ? 'settings-page-body settings-appearance settings-personalization-controls'
                  : item.id === 'sites' || item.id === 'bookmarks'
                    ? 'settings-page-body settings-appearance settings-management-controls'
                    : 'settings-page-body'
              }
            >
              {item.id === 'appearance' ? (
                <SettingsTabs
                  label="主题与布局设置分类"
                  value={appearanceTab}
                  onChange={(next) => {
                    setAppearanceTab(next);
                    if (next === 'theme' && previewMode !== 'home') {
                      setPreviewMode('home');
                    }
                  }}
                  tabs={[
                    {
                      id: 'theme',
                      label: '主题',
                      content: (
                        <ScrollArea
                          className="settings-controls-scroll"
                          viewportProps={{
                            className: 'settings-appearance-controls',
                            role: 'region',
                            'aria-label': '主题设置内容',
                          }}
                        >
                          <div className="space-y-6">
                            <ThemePicker
                              mode={preferences.themeMode}
                              palette={preferences.themePalette ?? 'default'}
                              onChange={onThemeChange}
                              onPaletteChange={onThemePaletteChange}
                            />
                            <BackgroundPicker
                              background={backgroundSettings(preferences)}
                              active={
                                visible &&
                                page === 'appearance' &&
                                appearanceTab === 'theme'
                              }
                              onChange={onBackgroundChange}
                            />
                          </div>
                        </ScrollArea>
                      ),
                    },
                    {
                      id: 'layout',
                      label: '布局',
                      content: (
                        <ScrollArea
                          className="settings-controls-scroll"
                          viewportProps={{
                            className: 'settings-appearance-controls',
                            role: 'region',
                            'aria-label': '布局设置内容',
                          }}
                        >
                          <div className="space-y-6">
                            <LayoutPicker
                              layout={preferences.layout}
                              onChange={handleLayoutChange}
                            />
                          </div>
                        </ScrollArea>
                      ),
                    },
                  ]}
                />
              ) : previewGroup(item.id) === 'personal' ? (
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    className: 'settings-appearance-controls',
                    role: 'region',
                    'aria-label':
                      item.id === 'identity'
                        ? '名称与图标设置内容'
                        : '欢迎语设置内容',
                  }}
                >
                  <div className="space-y-6">
                    {item.id === 'identity' ? (
                      <IdentityPicker />
                    ) : (
                      <GreetingPicker
                        settings={preferences.greetingSettings}
                        onChange={(greeting) => {
                          setPreviewMode('home');
                          onGreetingChange(greeting);
                        }}
                      />
                    )}
                  </div>
                </ScrollArea>
              ) : item.id === 'sites' ? (
                sitesVisited && (
                  <Suspense
                    fallback={
                      <div className="settings-page-scroll text-sm text-muted-foreground">
                        正在打开管理页面…
                      </div>
                    }
                  >
                    <WebsiteManagement
                      viewing={managementCategory}
                      onViewing={setManagementCategory}
                      tab={managementTab}
                      onTabChange={setManagementTab}
                      active={
                        active &&
                        page === 'sites' &&
                        content.displayed === 'sites' &&
                        content.phase === 'idle'
                      }
                    />
                  </Suspense>
                )
              ) : item.id === 'bookmarks' ? (
                bookmarksVisited && (
                  <Suspense
                    fallback={
                      <p className="p-8 text-sm text-muted-foreground">
                        正在加载书签管理…
                      </p>
                    }
                  >
                    <BookmarkManagement
                      location={bookmarkLocation}
                      onLocation={setBookmarkLocation}
                      active={
                        active &&
                        page === 'bookmarks' &&
                        content.displayed === 'bookmarks' &&
                        content.phase === 'idle'
                      }
                    />
                  </Suspense>
                )
              ) : item.id === 'search' || item.id === 'ai' ? (
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    className: 'settings-appearance-controls',
                    role: 'region',
                    'aria-label':
                      item.id === 'search' ? '搜索设置内容' : 'Pel 设置内容',
                  }}
                >
                  <div
                    className="w-full max-w-[50rem]"
                    data-settings-single-column=""
                  >
                    {item.id === 'search' ? (
                      <SearchSettings />
                    ) : (
                      <AiSettings
                        service={aiService}
                        history={aiHistory}
                        configuration={aiConfiguration}
                        visible={visible && page === 'ai'}
                      />
                    )}
                  </div>
                </ScrollArea>
              ) : (
                generalVisited && (
                  <Suspense
                    fallback={
                      <p className="p-8 text-sm text-muted-foreground">
                        正在打开数据管理…
                      </p>
                    }
                  >
                    <DataManagement />
                  </Suspense>
                )
              )}
            </div>
          </section>
        ))}
      <div
        ref={previewRef}
        className="settings-appearance settings-shared-preview settings-personalization-preview"
        data-visible={personalDisplayed}
        aria-hidden={!personalPage || !personalDisplayed || undefined}
        inert={
          !personalPage || !personalDisplayed || content.phase === 'exiting'
        }
      >
        {previewVisited ? (
          <HomePreview
            preferences={preferences}
            category={previewCategory}
            wallpaperUrl={wallpaperUrl}
            previewMode={activePreviewMode}
            {...(backgroundScene ? { backgroundScene } : {})}
          />
        ) : (
          <aside className="settings-preview" aria-label="首页预览" />
        )}
      </div>
      <div
        ref={managementPreviewRef}
        className="settings-appearance settings-shared-preview settings-management-preview"
        data-visible={managementDisplayed}
        aria-hidden={!managementPage || !managementDisplayed || undefined}
        inert={
          !managementPage || !managementDisplayed || content.phase === 'exiting'
        }
      >
        {managementVisited && (
          <NavigationIslandPreview
            category={managementCategory}
            mirrored={mirrored}
            onCategory={(id) => {
              setManagementCategory(id);
              if (content.displayed === 'sites') setManagementTab('websites');
            }}
            {...(content.displayed === 'bookmarks'
              ? { onBookmarkFolder: setBookmarkLocation }
              : {})}
            activeArea={
              content.displayed === 'bookmarks' ? 'bookmarks' : 'sites'
            }
          />
        )}
      </div>
    </div>
  );
}
