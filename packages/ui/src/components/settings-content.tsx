import { OripelLogo } from './navigation-presentation';
import type { AiUsageService } from '@oripel/core/ai-usage';
import {
  lazy,
  memo,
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
import { GeneralSettings } from './general-settings';
import { SettingsTabs } from './settings-tabs';
import type { BackgroundTransition } from '../hooks/use-background-transition';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { useSlidingIndicator } from '../hooks/use-sliding-indicator';
import { useReducedMotion } from '../lib/category-motion';
import {
  cancelFlip,
  playHorizontalFlip,
  captureHorizontalFlip,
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
import { useI18n } from '../lib/use-i18n';
import type { useAiHistory } from '../lib/use-ai-history';
const AiSettings = lazy(() =>
  import('./ai-settings').then(({ AiSettings }) => ({ default: AiSettings })),
);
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
  | 'general'
  | 'data';

const normalizeSettingsPage = (page: SettingsPage) =>
  page === 'data' ? 'general' : page;

const sections = [
  {
    labelKey: 'settings.section.personalization',
    items: [
      {
        id: 'appearance',
        labelKey: 'settings.page.appearance',
        icon: Palette,
      },
      { id: 'identity', labelKey: 'settings.page.identity', icon: Type },
      {
        id: 'greeting',
        labelKey: 'settings.page.greeting',
        icon: MessageSquare,
      },
    ],
  },
  {
    labelKey: 'settings.section.preferences',
    items: [
      {
        id: 'general',
        labelKey: 'settings.page.general',
        icon: SlidersHorizontal,
      },
      { id: 'search', labelKey: 'settings.page.search', icon: Search },
      { id: 'ai', labelKey: 'settings.page.ai', icon: BotMessageSquare },
    ],
  },
  {
    labelKey: 'settings.section.content',
    items: [
      { id: 'sites', labelKey: 'settings.page.sites', icon: Globe },
      { id: 'bookmarks', labelKey: 'settings.page.bookmarks', icon: Bookmark },
    ],
  },
] as const satisfies readonly {
  labelKey: import('@oripel/core/i18n').MessageKey;
  items: readonly {
    id: SettingsPage;
    labelKey: import('@oripel/core/i18n').MessageKey;
    icon: typeof Palette;
  }[];
}[];

export function SettingsNavigation({
  page: requestedPage,
  onSelect,
}: {
  page: SettingsPage;
  onSelect: (page: SettingsPage) => void;
}) {
  const page = normalizeSettingsPage(requestedPage);
  const { t } = useI18n();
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
      aria-label={t('settings.nav.aria')}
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
        <SidebarGroup key={section.labelKey} className="z-10">
          <SidebarGroupLabel>{t(section.labelKey)}</SidebarGroupLabel>
          <SidebarMenu>
            {section.items.map((item) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  aria-label={
                    item.id === 'search' ? t('settings.nav.search') : undefined
                  }
                  isActive={page === item.id}
                  className="data-[active=true]:bg-transparent data-[active=true]:hover:bg-transparent data-[active=true]:active:bg-transparent"
                  aria-current={page === item.id ? 'page' : undefined}
                  aria-controls={`settings-page-${item.id}`}
                  onClick={() => onSelect(item.id)}
                >
                  <item.icon className="text-muted-foreground" />
                  <span>{t(item.labelKey)}</span>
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

export interface AiSettingsFocusRequest {
  section: 'habits' | 'history';
  revision: number;
}

function SettingsContentView({
  page: requestedPage,
  aiService,
  waitingForAiService,
  aiHistory,
  aiUsage,
  aiConfiguration,
  aiSettingsFocus,
  active,
  visible,
  displayed,
  preferences,
  mirrored,
  onBackgroundChange,
  wallpaperUrl,
  backgroundScene,
  onThemeChange,
  onThemePaletteChange,
  onLayoutChange,
  onGreetingChange,
  onReplayOnboarding,
  onReturn,
}: {
  page: SettingsPage;
  aiService: AiService | undefined;
  waitingForAiService: boolean;
  aiHistory: ReturnType<typeof useAiHistory>;
  aiUsage: AiUsageService | undefined;
  aiConfiguration: AiConfiguration;
  aiSettingsFocus: AiSettingsFocusRequest | null;
  active: boolean;
  visible: boolean;
  displayed: boolean;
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
  mirrored: boolean;
  onBackgroundChange: (background: BackgroundUpdate) => void;
  wallpaperUrl: string;
  backgroundScene?: BackgroundTransition;
  onThemeChange: (mode: ThemeMode) => void;
  onThemePaletteChange: (palette: ThemePalette) => void;
  onLayoutChange: (patch: Partial<LayoutPreferences>) => void;
  onGreetingChange: (settings: GreetingSettings) => void;
  onReplayOnboarding: () => void;
  onReturn: () => void;
}) {
  const page = normalizeSettingsPage(requestedPage);
  const { t } = useI18n();
  const aiLoading = (
    <p role="status" className="type-meta text-muted-foreground">
      {t('ai.loading')}
    </p>
  );
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const navigationSide = parseLayoutPreferences(
    preferences.layout,
  ).navigationSide;
  const content = useContentSwitch<SettingsPage>(page);
  const previousMirror = useRef({ mirrored, navigationSide });
  useLayoutEffect(() => {
    const container = ref.current;
    const mirrorSwitched =
      previousMirror.current.mirrored !== mirrored &&
      previousMirror.current.navigationSide === 'right' &&
      navigationSide === 'right';
    previousMirror.current = { mirrored, navigationSide };
    const root = document.documentElement;
    const targets =
      container?.querySelectorAll<HTMLElement>(
        ".settings-page[data-active='true'] > .settings-page-body.settings-appearance > *, " +
          ".settings-shared-preview[data-visible='true'] > .settings-preview > .home-preview, " +
          ".settings-shared-preview[data-visible='true'] > .management-preview > *",
      ) ?? [];
    // The preview column swaps its inline padding. Measure the visible
    // children so the animation also compensates for that content offset.
    const snapshots =
      mirrorSwitched && visible && !reduce
        ? captureHorizontalFlip(targets)
        : [];
    if (mirrored) root.dataset.mirrorRight = 'true';
    else delete root.dataset.mirrorRight;
    if (reduce) {
      for (const element of targets) cancelFlip(element);
    } else {
      playHorizontalFlip(snapshots, 'content', false);
    }
  }, [mirrored, navigationSide, content.displayed, visible, reduce]);
  // Shells and headers always participate in the shared grid. Mount a form
  // on its first request and retain it from then on, including during handoffs.
  const [visitedPages, setVisitedPages] = useState(
    () => new Set<SettingsPage>([page]),
  );
  if (!visitedPages.has(page))
    setVisitedPages(new Set([...visitedPages, page]));
  const [previewVisited, setPreviewVisited] = useState(false);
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
  const handledAiFocus = useRef<AiSettingsFocusRequest | null>(null);
  useEffect(() => {
    if (!active || content.displayed !== page || content.phase !== 'idle')
      return;
    if (page === 'ai' && aiSettingsFocus !== handledAiFocus.current) {
      handledAiFocus.current = aiSettingsFocus;
      return;
    }
    ref.current
      ?.querySelector<HTMLElement>(`#settings-page-${CSS.escape(page)} h1`)
      ?.focus({ preventScroll: true });
  }, [page, active, content.displayed, content.phase, aiSettingsFocus]);
  return (
    <div
      ref={ref}
      className="settings-content"
      data-content-phase={content.phase}
    >
      <div className="settings-header-divider" aria-hidden="true" />
      {sections
        .flatMap<{
          id: SettingsPage;
          labelKey: import('@oripel/core/i18n').MessageKey;
        }>((section) => section.items)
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
                  aria-label={t('settings.openNav')}
                >
                  <OripelLogo />
                </SidebarTrigger>
                <h1
                  id={`settings-title-${item.id}`}
                  tabIndex={-1}
                  className="type-page-title outline-none"
                >
                  {t(item.labelKey)}
                </h1>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="ghost"
                  size="sm"
                  className="md:hidden"
                  onClick={onReturn}
                >
                  {t('settings.returnHome')}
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
              {!visitedPages.has(item.id) ? null : item.id === 'appearance' ? (
                <SettingsTabs
                  label={t('settings.appearance.tabs')}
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
                      label: t('settings.tab.theme'),
                      content: (
                        <ScrollArea
                          className="settings-controls-scroll"
                          viewportProps={{
                            className: 'settings-appearance-controls',
                            role: 'region',
                            'aria-label': t('settings.content.theme'),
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
                      label: t('settings.tab.layout'),
                      content: (
                        <ScrollArea
                          className="settings-controls-scroll"
                          viewportProps={{
                            className: 'settings-appearance-controls',
                            role: 'region',
                            'aria-label': t('settings.content.layout'),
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
                        ? t('settings.content.identity')
                        : t('settings.content.greeting'),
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
                <Suspense
                  fallback={
                    <div className="settings-page-scroll text-sm text-muted-foreground">
                      {t('settings.loading.sites')}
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
              ) : item.id === 'bookmarks' ? (
                <Suspense
                  fallback={
                    <p className="p-8 text-sm text-muted-foreground">
                      {t('settings.loading.bookmarks')}
                    </p>
                  }
                >
                  <BookmarkManagement
                    displayed={visible && content.displayed === 'bookmarks'}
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
              ) : item.id === 'general' ? (
                <GeneralSettings onReplayOnboarding={onReplayOnboarding} />
              ) : item.id === 'search' || item.id === 'ai' ? (
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    className: 'settings-appearance-controls',
                    role: 'region',
                    'aria-label':
                      item.id === 'search'
                        ? t('settings.content.search')
                        : t('settings.content.ai'),
                  }}
                >
                  {item.id === 'search' ? (
                    <SearchSettings />
                  ) : (
                    <Suspense fallback={aiLoading}>
                      {waitingForAiService ? (
                        aiLoading
                      ) : (
                        <AiSettings
                          service={aiService}
                          history={aiHistory}
                          usage={aiUsage}
                          configuration={aiConfiguration}
                          active={
                            active &&
                            page === 'ai' &&
                            content.displayed === 'ai'
                          }
                          displayed={displayed && content.displayed === 'ai'}
                          focusRequest={
                            active &&
                            content.displayed === 'ai' &&
                            content.phase === 'idle'
                              ? aiSettingsFocus
                              : null
                          }
                        />
                      )}
                    </Suspense>
                  )}
                </ScrollArea>
              ) : null}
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
            visible={visible && personalDisplayed}
            wallpaperUrl={wallpaperUrl}
            previewMode={activePreviewMode}
            {...(backgroundScene ? { backgroundScene } : {})}
          />
        ) : (
          <aside
            className="settings-preview"
            aria-label={t('settings.preview.home')}
          />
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
            visible={visible && managementDisplayed}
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

export const SettingsContent = memo(
  SettingsContentView,
  (previous, next) =>
    (!previous.displayed && !next.displayed) ||
    (Object.keys(next) as (keyof typeof next)[]).every((key) =>
      Object.is(previous[key], next[key]),
    ),
);
