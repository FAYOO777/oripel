import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Bookmark, Globe, Palette, SlidersHorizontal } from 'lucide-react';
import type { LayoutPreferences, Preferences } from '@fff/core/preferences';
import {
  backgroundSettings,
  type BackgroundUpdate,
} from '@fff/core/background';
import { HomePreview } from './home-preview';
import { BackgroundPicker } from './background-picker';
import { ThemePicker } from './theme-picker';
import { LayoutPicker } from './layout-picker';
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
import { SettingsTabs } from './settings-tabs';
const WebsiteManagement = lazy(() =>
  import('./website-management').then((module) => ({
    default: module.WebsiteManagement,
  })),
);
import { Button } from './button';

export type SettingsPage = 'appearance' | 'sites' | 'bookmarks' | 'general';

const sections = [
  {
    label: '个性化',
    items: [{ id: 'appearance', label: '外观', icon: Palette }],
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
  onThemeChange,
  onLayoutChange,
  onReturn,
}: {
  page: SettingsPage;
  active: boolean;
  visible: boolean;
  preferences: Preferences;
  previewCategory: string;
  onBackgroundChange: (background: BackgroundUpdate) => void;
  wallpaperUrl: string;
  onThemeChange: (mode: ThemeMode) => void;
  onLayoutChange: (patch: Partial<LayoutPreferences>) => void;
  onReturn: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const content = useContentSwitch(page);
  const [appearanceTab, setAppearanceTab] = useState('theme');
  const [sitesVisited, setSitesVisited] = useState(false);
  const [previewVisited, setPreviewVisited] = useState(false);
  if (page === 'sites' && !sitesVisited) setSitesVisited(true);
  if (visible && page === 'appearance' && !previewVisited)
    setPreviewVisited(true);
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
                  className="text-xl font-medium outline-none"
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
            {item.id === 'appearance' ? (
              <SettingsTabs
                label="外观设置分类"
                value={appearanceTab}
                onChange={setAppearanceTab}
                tabs={[
                  {
                    id: 'theme',
                    label: '主题',
                    content: (
                      <div className="settings-controls-scroll settings-appearance-controls">
                        <ThemePicker
                          mode={preferences.themeMode}
                          onChange={onThemeChange}
                        />
                      </div>
                    ),
                  },
                  {
                    id: 'layout',
                    label: '布局',
                    content: (
                      <div className="settings-controls-scroll settings-appearance-controls">
                        <LayoutPicker
                          layout={preferences.layout}
                          onChange={onLayoutChange}
                        />
                      </div>
                    ),
                  },
                  {
                    id: 'wallpaper',
                    label: '壁纸',
                    content: (
                      <div className="settings-controls-scroll settings-appearance-controls">
                        <BackgroundPicker
                          background={backgroundSettings(preferences)}
                          active={
                            visible &&
                            page === 'appearance' &&
                            appearanceTab === 'wallpaper'
                          }
                          onChange={onBackgroundChange}
                        />
                      </div>
                    ),
                  },
                ]}
                aside={
                  previewVisited ? (
                    <HomePreview
                      preferences={preferences}
                      category={previewCategory}
                      wallpaperUrl={wallpaperUrl}
                    />
                  ) : (
                    <aside className="settings-preview" aria-label="首页预览" />
                  )
                }
              />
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
            ) : (
              <div className="settings-page-scroll">
                {item.id === 'bookmarks' ? (
                  <Placeholder
                    title="书签管理"
                    text="书签编辑与管理将在后续开放。"
                  />
                ) : (
                  <Placeholder
                    title="常规设置"
                    text="常规设置内容将在后续提供。"
                  />
                )}
              </div>
            )}
          </section>
        ))}
    </div>
  );
}

function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <div className="settings-placeholder">
      <h2 className="text-sm font-medium">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}
