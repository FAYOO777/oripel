import { useEffect, useRef } from 'react';
import { Bookmark, Globe, Palette, SlidersHorizontal } from 'lucide-react';
import type { BackgroundId } from '@fff/core/preferences';
import { BackgroundPicker } from './background-picker';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from './sidebar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';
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
  background,
  onBackgroundChange,
  onReturn,
}: {
  page: SettingsPage;
  active: boolean;
  background: BackgroundId;
  onBackgroundChange: (background: BackgroundId) => void;
  onReturn: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active)
      ref.current
        ?.querySelector<HTMLElement>(`#settings-page-${page} h1`)
        ?.focus({ preventScroll: true });
  }, [page, active]);
  return (
    <div ref={ref} className="settings-content">
      {sections
        .flatMap<{ id: SettingsPage; label: string }>(
          (section) => section.items,
        )
        .map((item) => (
          <section
            key={item.id}
            id={`settings-page-${item.id}`}
            data-settings-page={item.id}
            className="settings-page"
            data-active={page === item.id}
            aria-hidden={page !== item.id || undefined}
            inert={page !== item.id}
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
              <div className="settings-appearance">
                <Tabs defaultValue="theme" className="settings-controls">
                  <TabsList aria-label="外观设置分类" className="shrink-0">
                    <TabsTrigger value="theme">主题</TabsTrigger>
                    <TabsTrigger value="layout">布局</TabsTrigger>
                    <TabsTrigger value="wallpaper">壁纸</TabsTrigger>
                  </TabsList>
                  <div className="settings-controls-scroll">
                    <TabsContent value="theme">
                      <Placeholder title="主题" text="主题设置将在后续开放。" />
                    </TabsContent>
                    <TabsContent value="layout">
                      <Placeholder title="布局" text="布局设置将在后续开放。" />
                    </TabsContent>
                    <TabsContent value="wallpaper">
                      <BackgroundPicker
                        background={background}
                        onChange={onBackgroundChange}
                      />
                    </TabsContent>
                  </div>
                </Tabs>
                <aside
                  className="settings-preview"
                  aria-label="首页预览预留区域"
                >
                  <div>
                    <h2 className="text-sm font-medium">首页预览</h2>
                    <p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">
                      后续将在这里复用真实首页，展示外观调整效果。
                    </p>
                  </div>
                </aside>
              </div>
            ) : (
              <div className="settings-page-scroll">
                {item.id === 'sites' ? (
                  <>
                    <Placeholder
                      title="分类与网站"
                      text="分类和网站管理将在后续开放。"
                    />
                    <Placeholder
                      title="网站顺序"
                      text="手动排序管理将在这里提供。"
                    />
                  </>
                ) : item.id === 'bookmarks' ? (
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
