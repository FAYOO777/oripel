import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Bookmark,
  Globe,
  Palette,
  SlidersHorizontal,
  MessageSquare,
} from 'lucide-react';
import type { LayoutPreferences, Preferences } from '@fff/core/preferences';
import type { GreetingSettings } from '@fff/core/greeting';
import {
  backgroundSettings,
  type BackgroundUpdate,
} from '@fff/core/background';
import { HomePreview } from './home-preview';
import { BackgroundPicker } from './background-picker';
import { ThemePicker } from './theme-picker';
import { LayoutPicker } from './layout-picker';
import { GreetingPicker } from './greeting-picker';
import type { BackgroundTransition } from '../hooks/use-background-transition';
import { ScrollArea } from './scroll-area';
import type { ThemeMode } from '@fff/core/theme';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from './sidebar';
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
import { Label } from './label';
import { Switch } from './switch';

export type SettingsPage =
  'appearance' | 'greeting' | 'sites' | 'bookmarks' | 'general';

const sections = [
  {
    label: '个性化',
    items: [
      { id: 'appearance', label: '外观', icon: Palette },
      { id: 'greeting', label: '欢迎语', icon: MessageSquare },
    ],
  },
  {
    label: '内容管理',
    items: [
      { id: 'sites', label: '网站与分类', icon: Globe },
      { id: 'bookmarks', label: '书签', icon: Bookmark },
    ],
  },
  {
    label: '系统',
    items: [{ id: 'general', label: '常规', icon: SlidersHorizontal }],
  },
] as const;

export function SettingsNavigation({
  page,
  onSelect,
}: {
  page: SettingsPage;
  onSelect: (page: SettingsPage) => void;
}) {
  return (
    <nav aria-label="设置导航" className="h-full overflow-y-auto">
      {sections.map((section) => (
        <SidebarGroup key={section.label}>
          <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
          <SidebarMenu>
            {section.items.map((item) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  isActive={page === item.id}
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

export function SettingsContent({
  page,
  active,
  visible,
  preferences,
  previewCategory,
  onBackgroundChange,
  wallpaperUrl,
  backgroundScene,
  onThemeChange,
  onLayoutChange,
  onOnlineSuggestionsChange,
  onGreetingChange,
  onReturn,
}: {
  page: SettingsPage;
  active: boolean;
  visible: boolean;
  preferences: Preferences;
  previewCategory: string;
  onBackgroundChange: (background: BackgroundUpdate) => void;
  wallpaperUrl: string;
  backgroundScene?: BackgroundTransition;
  onThemeChange: (mode: ThemeMode) => void;
  onLayoutChange: (patch: Partial<LayoutPreferences>) => void;
  onOnlineSuggestionsChange: (enabled: boolean) => void;
  onGreetingChange: (settings: GreetingSettings) => void;
  onReturn: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const content = useContentSwitch(page);
  const { getAnimation: getContentAnimation } = content;
  const [generalVisited, setGeneralVisited] = useState(false);
  if (page === 'general' && !generalVisited) setGeneralVisited(true);
  const [sitesVisited, setSitesVisited] = useState(false);
  const [bookmarksVisited, setBookmarksVisited] = useState(false);
  const [previewVisited, setPreviewVisited] = useState(false);
  if (page === 'sites' && !sitesVisited) setSitesVisited(true);
  if (page === 'bookmarks' && !bookmarksVisited) setBookmarksVisited(true);
  const personalPage = page === 'appearance' || page === 'greeting';
  const personalDisplayed =
    content.displayed === 'appearance' || content.displayed === 'greeting';
  const previewRef = useRef<HTMLDivElement>(null);
  const previewAnimation = useRef<Animation | null>(null);
  const previewWasVisible = useRef(personalDisplayed);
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
    previewWasVisible.current = personalDisplayed;
    const primary = getContentAnimation();
    const to =
      personalDisplayed && !(content.phase === 'exiting' && !personalPage)
        ? 1
        : 0;
    node.style.opacity = String(to);
    if (!personalDisplayed || !primary?.effect || from === to) return;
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
  }, [
    page,
    personalPage,
    personalDisplayed,
    content.displayed,
    content.phase,
    getContentAnimation,
  ]);
  useLayoutEffect(() => () => previewAnimation.current?.cancel(), []);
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
              <Button
                variant="ghost"
                size="sm"
                className="md:hidden"
                onClick={onReturn}
              >
                返回首页
              </Button>
            </header>
            <div
              className={
                item.id === 'appearance' || item.id === 'greeting'
                  ? 'settings-page-body settings-appearance settings-personalization-controls'
                  : 'settings-page-body'
              }
            >
              {item.id === 'appearance' || item.id === 'greeting' ? (
                <ScrollArea
                  className="settings-controls-scroll"
                  viewportProps={{
                    className: 'settings-appearance-controls',
                    role: 'region',
                    'aria-label':
                      item.id === 'appearance'
                        ? '外观设置内容'
                        : '欢迎语设置内容',
                  }}
                >
                  <div className="space-y-10">
                    {item.id === 'appearance' ? (
                      <>
                        <ThemePicker
                          mode={preferences.themeMode}
                          onChange={onThemeChange}
                        />
                        <LayoutPicker
                          layout={preferences.layout}
                          onChange={onLayoutChange}
                        />
                        <BackgroundPicker
                          background={backgroundSettings(preferences)}
                          active={visible && page === 'appearance'}
                          onChange={onBackgroundChange}
                        />
                      </>
                    ) : (
                      <GreetingPicker
                        settings={preferences.greetingSettings}
                        onChange={onGreetingChange}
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
                      active={
                        active &&
                        page === 'bookmarks' &&
                        content.displayed === 'bookmarks' &&
                        content.phase === 'idle'
                      }
                    />
                  </Suspense>
                )
              ) : (
                generalVisited && (
                  <Suspense
                    fallback={
                      <p className="p-8 text-sm text-muted-foreground">
                        正在打开数据管理…
                      </p>
                    }
                  >
                    <section
                      className="flex items-start justify-between gap-6 px-6 pt-6 md:px-8 md:pt-8"
                      aria-label="搜索设置"
                    >
                      <div className="space-y-2">
                        <Label htmlFor="online-suggestions">在线搜索建议</Label>
                        <p
                          id="online-suggestions-description"
                          className="text-sm leading-6 text-muted-foreground"
                        >
                          开启后，输入的搜索内容可能发送至搜索建议服务；关闭后仅显示本地建议。
                        </p>
                      </div>
                      <Switch
                        id="online-suggestions"
                        aria-describedby="online-suggestions-description"
                        checked={preferences.onlineSuggestions}
                        onCheckedChange={onOnlineSuggestionsChange}
                      />
                    </section>
                    <DataManagement />
                  </Suspense>
                )
              )}
            </div>
          </section>
        ))}
      <div
        ref={previewRef}
        className="settings-appearance settings-personalization-preview"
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
            {...(backgroundScene ? { backgroundScene } : {})}
          />
        ) : (
          <aside className="settings-preview" aria-label="首页预览" />
        )}
      </div>
    </div>
  );
}
