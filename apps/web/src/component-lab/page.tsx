import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Globe,
  GripVertical,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@oripel/ui/components/button';
import { Input } from '@oripel/ui/components/input';
import { Textarea } from '@oripel/ui/components/textarea';
import { Label } from '@oripel/ui/components/label';
import { Switch } from '@oripel/ui/components/switch';
import { Slider } from '@oripel/ui/components/slider';
import { ThemePicker } from '@oripel/ui/components/theme-picker';
import { LayoutPicker } from '@oripel/ui/components/layout-picker';
import { BackgroundPicker } from '@oripel/ui/components/background-picker';
import { DraftField } from '@oripel/ui/components/draft-field';
import { SearchBox } from '@oripel/ui/components/search-box';
import { BookmarkProvider } from '../../../../packages/ui/src/lib/bookmark-provider';
import { NavigationIslandPreview } from '@oripel/ui/components/resource-sidebar';
import {
  SidebarProvider,
  SidebarMenuButton,
} from '@oripel/ui/components/sidebar';
import { CategoryTabs } from '@oripel/ui/components/category-tabs';
import { Tabs } from '@oripel/ui/components/tabs';
import { SettingsTabs } from '@oripel/ui/components/settings-tabs';
import { Separator } from '@oripel/ui/components/separator';
import { ScrollArea } from '@oripel/ui/components/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from '@oripel/ui/components/dialog';
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@oripel/ui/components/sheet';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@oripel/ui/components/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@oripel/ui/components/dropdown-menu';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@oripel/ui/components/popover';
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from '@oripel/ui/components/tooltip';
import {
  WebsiteLogoPicker,
  type LogoDraft,
} from '@oripel/ui/components/website-logo-picker';
import { PreferenceSaveNotice } from '@oripel/ui/components/preference-save-notice';
import { Skeleton } from '@oripel/ui/components/skeleton';
import { BookmarkStatus } from '@oripel/ui/components/bookmark-status';
import {
  AiMessageLines,
  AiPlanDisclosure,
} from '@oripel/ui/components/ai-message-content';
import { usePreferences } from '@oripel/ui/lib/use-preferences';
import { useThemeReveal } from '@oripel/ui/hooks/use-theme-reveal';
import { applyDocumentTheme } from '@oripel/ui/lib/theme';
import { backgroundSettings } from '@oripel/core/background';
import { THEME_ENVIRONMENT } from '@oripel/core/theme';
import { favoriteCatalog } from '@oripel/core/favorite-catalog';
import { validateWebsiteUrl } from '@oripel/core/favorite-catalog';
import { parseLayoutPreferences } from '@oripel/core/preferences';
import { createDemoBookmarks } from './fixtures';
import { StyleExperiments } from './style-experiments';
import { styles, type LabStyle } from './style-contract';
import { ButtonDepthExperiment } from './button-depth';
import { UntitledButtonReference } from './untitled-button';

const sections = [
  ['untitled-button-reference', 'Untitled UI 按钮参考'],
  ['button-depth', '按钮厚度对照'],
  ['experiments', '风格实验'],
  ['foundations', '基础视觉'],
  ['islands', '岛与容器'],
  ['actions', '按钮与入口'],
  ['forms', '输入与表单'],
  ['choices', '选择控件'],
  ['navigation', '列表与导航'],
  ['overlays', '浮层与反馈'],
  ['coverage', '覆盖与限制'],
] as const;
function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="lab-section">
      <h2 className="type-page-title">{title}</h2>
      {children}
    </section>
  );
}
function Sample({
  title,
  place,
  source = '基础组件',
  children,
  note,
}: {
  title: string;
  place: string;
  source?: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <article className="lab-sample">
      <div className="lab-caption">
        <h3 className="type-section-title">{title}</h3>
        <p className="type-meta text-muted-foreground">
          {place} · {source}
        </p>
        {note && <p className="type-meta text-muted-foreground">{note}</p>}
      </div>
      <div className="lab-specimen">{children}</div>
    </article>
  );
}

export function ComponentLab() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [width, setWidth] = useState('full');
  const [productStyle, setProductStyle] = useState<LabStyle>('current');
  const styleRef = useRef<LabStyle>('current');
  const [feedback, setFeedback] = useState(
    '所有交互仅作用于本页演示数据，刷新可复原。',
  );
  const frame = useRef<HTMLIFrameElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstReady = useRef(false);
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewportWidth(Math.round(entry.contentRect.width));
    });
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const themeRef = useRef<HTMLButtonElement>(null);
  const replayTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const reveal = useThemeReveal();
  const [preferences, updatePreferences] = usePreferences();
  const [source] = useState(createDemoBookmarks);
  const [emptySource] = useState(() => ({
    ...createDemoBookmarks(),
    getTree: async () => [],
  }));
  const [category, setCategory] = useState('daily');
  const [categories, setCategories] = useState(
    () => favoriteCatalog(preferences.navigation).categories,
  );
  const [checked, setChecked] = useState(true);
  const [slider, setSlider] = useState([35]);
  const [selected, setSelected] = useState('daily');
  const [logo, setLogo] = useState<LogoDraft>(null);
  const [draft, setDraft] = useState('https://example.com');
  const [saveFailed, setSaveFailed] = useState(false);
  const [tab, setTab] = useState('sites');
  const [collapsed, setCollapsed] = useState(true);
  const [loading, setLoading] = useState(false);
  const failRestore = useRef<(() => void) | null>(null);
  useEffect(() => {
    const listener = () =>
      setFeedback('已拦截演示导航；没有发送搜索或打开外部网站。');
    const message = (event: MessageEvent) => {
      if (
        event.origin === location.origin &&
        event.source === frame.current?.contentWindow &&
        event.data?.type === 'component-lab-ready'
      ) {
        if (!firstReady.current) {
          firstReady.current = true;
          heading.current?.focus({ preventScroll: true });
          const anchor = location.hash.slice(1);
          if (sections.some(([id]) => id === anchor))
            document.getElementById(anchor)?.scrollIntoView();
          else window.scrollTo(0, 0);
        }
        frame.current?.contentWindow?.postMessage(
          {
            type: 'component-lab',
            theme: document.documentElement.dataset.theme,
            style: styleRef.current,
          },
          location.origin,
        );
      }
      if (
        event.origin === location.origin &&
        event.source === frame.current?.contentWindow &&
        event.data?.type === 'component-lab-navigation'
      )
        listener();
    };
    window.addEventListener('lab-navigation', listener);
    window.addEventListener('message', message);
    return () => {
      window.removeEventListener('lab-navigation', listener);
      window.removeEventListener('message', message);
      failRestore.current?.();
      clearTimeout(replayTimer.current);
    };
  }, []);
  function send(message: object) {
    frame.current?.contentWindow?.postMessage(
      { type: 'component-lab', ...message },
      location.origin,
    );
  }
  function changeTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    reveal(themeRef.current, () => {
      setTheme(next);
      applyDocumentTheme(next, THEME_ENVIRONMENT);
      send({ theme: next });
    });
  }
  function failure() {
    if (saveFailed) return;
    const storage = window.localStorage;
    const original = storage.setItem;
    storage.setItem = () => {
      throw new DOMException('演示写入失败', 'QuotaExceededError');
    };
    failRestore.current = () => {
      storage.setItem = original;
    };
    updatePreferences({
      engine: preferences.engine === 'bing' ? 'google' : 'bing',
    });
    setSaveFailed(true);
    // Retry uses the same product store and real save notice; restore only the
    // in-memory writer so the notice's retry button can actually recover.
    failRestore.current();
    failRestore.current = null;
  }
  return (
    <TooltipProvider>
      <div className="lab-shell">
        <header className="lab-header">
          <div>
            <p className="type-meta text-muted-foreground">ORIPEL / 开发参照</p>
            <h1 ref={heading} tabIndex={-1} className="type-display">
              组件拆解台
            </h1>
            <p className="type-body text-muted-foreground">
              原尺寸比较 Oripel 的两套视觉候选，也可随时回看当前组件。
            </p>
          </div>
          <div className="lab-toolbar">
            <Button variant="ghost" onClick={() => location.reload()}>
              复原全部演示
            </Button>
            <Button ref={themeRef} variant="outline" onClick={changeTheme}>
              切换为{theme === 'dark' ? '浅色' : '深色'}
            </Button>
            <div className="space-y-2">
              <Label htmlFor="lab-width">展示区域宽度</Label>
              <Select value={width} onValueChange={setWidth}>
                <SelectTrigger id="lab-width">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full">自适应 · 全宽</SelectItem>
                  <SelectItem value="960">桌面 · 960px</SelectItem>
                  <SelectItem value="390">窄屏 · 390px</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </header>
        <nav className="lab-nav" aria-label="组件分类">
          {sections.map(([id, title]) => (
            <a key={id} href={`#${id}`}>
              {title}
            </a>
          ))}
        </nav>
        <p role="status" className="lab-feedback type-meta">
          {feedback}
        </p>
        <main
          className="lab-content"
          style={{ maxWidth: width === 'full' ? undefined : `${width}px` }}
        >
          <UntitledButtonReference />
          <ButtonDepthExperiment />
          <StyleExperiments theme={theme} />
          <Section id="foundations" title="01 / 基础视觉">
            <div className="lab-grid">
              <Sample
                title="字体层级"
                place="首页、设置、输入与辅助信息"
                source="项目定制"
                note="直接使用现有文字角色；业务中尚存旧字号类。"
              >
                {(
                  [
                    'display',
                    'page-title',
                    'section-title',
                    'label',
                    'body',
                    'reading',
                    'input',
                    'meta',
                  ] as const
                ).map((role) => (
                  <p key={role} className={`type-${role}`}>
                    {
                      {
                        display: '欢迎回来，开始探索',
                        'page-title': '主题与布局',
                        'section-title': '界面主题',
                        label: '字段标签与按钮',
                        body: '正文：把常用的事物放在身边。',
                        reading: '阅读：清楚、安静、易于比较。',
                        input: '输入：搜索网站或书签',
                        meta: '辅助：仅保存在当前演示页面',
                      }[role]
                    }
                  </p>
                ))}
              </Sample>
              <Sample
                title="语义颜色与品牌"
                place="全局主题、字标、错误反馈"
                source="项目定制"
                note="品牌规范与当前 --brand 的色值存在差异，保留现状。"
              >
                <div className="lab-swatches">
                  {[
                    'background',
                    'foreground',
                    'card',
                    'primary',
                    'secondary',
                    'muted',
                    'accent',
                    'destructive',
                    'border',
                    'ring',
                    'sidebar',
                    'brand',
                  ].map((token) => (
                    <div key={token}>
                      <span style={{ background: `var(--${token})` }} />
                      <span className="type-meta">{token}</span>
                    </div>
                  ))}
                </div>
                <div className="lab-row">
                  {['#C94E4E', '#863030', '#461B1B'].map((color) => (
                    <span
                      key={color}
                      className="type-meta lab-brand"
                      style={{ borderColor: color }}
                    >
                      {color}
                    </span>
                  ))}
                </div>
              </Sample>
              <Sample title="圆角、边框、阴影与分割线" place="控件、岛屿与浮层">
                <div className="lab-row">
                  {['sm', 'md', 'lg', 'xl'].map((size) => (
                    <div
                      key={size}
                      className="lab-geometry type-meta"
                      style={{ borderRadius: `var(--radius-${size})` }}
                    >
                      {size}
                    </div>
                  ))}
                  <div className="lab-geometry shadow-xs">xs</div>
                  <div className="lab-geometry shadow-sm">sm</div>
                  <div className="lab-geometry shadow-lg">lg</div>
                </div>
                <Separator />
              </Sample>
              <Sample
                title="线性图标与图标选择入口"
                place="搜索、导航、网站编辑"
              >
                <div className="lab-row">
                  {[
                    Search,
                    Globe,
                    Bookmark,
                    Settings2,
                    Sparkles,
                    Plus,
                    X,
                    Check,
                    ChevronDown,
                    ArrowRight,
                    GripVertical,
                  ].map((Icon, i) => (
                    <Icon key={i} aria-hidden className="size-4" />
                  ))}
                </div>
                <WebsiteLogoPicker
                  site={{ name: '演示网站' }}
                  url="https://example.com"
                  value={logo}
                  onChange={setLogo}
                  disabled={false}
                />
              </Sample>
            </div>
          </Section>
          <Section id="islands" title="02 / 岛与容器">
            <Sample
              title="导航岛、搜索岛、设置岛、AI 岛"
              place="正式首页"
              source="项目定制"
              note="下面是完整 StartPage 原尺寸交互实例。宽度直接改变视口；未缩放。窄屏使用左上角菜单。"
            >
              <div className="lab-row">
                <div
                  className="lab-style-switch"
                  role="group"
                  aria-label="完整岛屿风格"
                >
                  {styles.map((style) => (
                    <Button
                      key={style.id}
                      size="sm"
                      variant={productStyle === style.id ? 'default' : 'ghost'}
                      aria-pressed={productStyle === style.id}
                      onClick={() => {
                        styleRef.current = style.id;
                        setProductStyle(style.id);
                        send({ style: style.id });
                      }}
                    >
                      {style.name}
                    </Button>
                  ))}
                </div>
                {[
                  ['home', '搜索 / 收起'],
                  ['settings', '设置 / 形变'],
                  ['ai', 'AI / 形变'],
                ].map(([mode, label]) => (
                  <Button
                    key={mode}
                    variant="outline"
                    size="sm"
                    onClick={() => send({ mode })}
                  >
                    {label}
                  </Button>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    frame.current?.contentWindow?.location.reload();
                    setFeedback('大型组合已复原；可再次触发形变。');
                  }}
                >
                  复原组合与动效
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    clearTimeout(replayTimer.current);
                    send({ mode: 'home' });
                    replayTimer.current = setTimeout(
                      () => send({ mode: 'settings' }),
                      800,
                    );
                    setFeedback(
                      '回放搜索 → 设置；减少动态效果时沿用组件即时切换。',
                    );
                  }}
                >
                  回放搜索 → 设置
                </Button>
              </div>
              <p className="type-meta text-muted-foreground">
                当前实例视口 {viewportWidth}
                px。设置中可查看网站／分类编辑、书签拖放、欢迎语、壁纸与实时预览。AI
                输入「新建分类」查看计划和确认卡片；其他文字返回固定查询。
              </p>
              <iframe
                ref={frame}
                title="原尺寸岛屿体验"
                className="lab-product"
                src="/component-lab.html?specimen=product"
                sandbox="allow-scripts allow-same-origin allow-forms"
                onLoad={() => send({ theme, style: productStyle })}
              />
            </Sample>
          </Section>
          <Section id="actions" title="03 / 按钮与入口">
            <div className="lab-grid">
              <Sample
                title="按钮变体与状态"
                place="确认、取消、删除、次要入口"
                note="主界面实际使用 default / outline / ghost / destructive / link；secondary 标为库存变体。"
              >
                <div className="lab-row">
                  {(
                    [
                      'default',
                      'outline',
                      'ghost',
                      'destructive',
                      'secondary',
                      'link',
                    ] as const
                  ).map((variant) => (
                    <Button
                      key={variant}
                      variant={variant}
                      onClick={() => setFeedback(`已点击 ${variant} 按钮。`)}
                    >
                      {
                        {
                          default: '确认',
                          outline: '取消',
                          ghost: '更多',
                          destructive: '删除',
                          secondary: '库存：次要',
                          link: '说明链接',
                        }[variant]
                      }
                    </Button>
                  ))}
                  <Button disabled>不可用</Button>
                </div>
                <div className="lab-row">
                  <Button
                    size="sm"
                    onClick={() => setFeedback('已点击小按钮。')}
                  >
                    小按钮
                  </Button>
                  <Button onClick={() => setFeedback('已点击标准按钮。')}>
                    标准按钮
                  </Button>
                  {(['icon-sm', 'icon'] as const).map((size) => (
                    <Button
                      key={size}
                      size={size}
                      variant="ghost"
                      aria-label={`添加 ${size}`}
                      onClick={() => setFeedback(`已点击 ${size}。`)}
                    >
                      <Plus />
                    </Button>
                  ))}
                </div>
              </Sample>
              <Sample title="导航菜单与链接" place="左岛设置、AI 与网站行">
                <SidebarProvider className="lab-sidebar-provider">
                  <div className="w-full space-y-2">
                    <SidebarMenuButton
                      isActive
                      onClick={() => setFeedback('设置入口已选中。')}
                    >
                      <Settings2 />
                      <span>设置 · 当前项</span>
                    </SidebarMenuButton>
                    <SidebarMenuButton
                      onClick={() => setFeedback('AI 入口已点击。')}
                    >
                      <Sparkles />
                      <span>AI 助手</span>
                    </SidebarMenuButton>
                    <SidebarMenuButton asChild>
                      <a href="https://example.com">演示网站链接</a>
                    </SidebarMenuButton>
                  </div>
                </SidebarProvider>
              </Sample>
            </div>
          </Section>
          <Section id="forms" title="04 / 输入与表单">
            <div className="lab-grid">
              <Sample
                title="单行、多行与禁用输入"
                place="网站编辑、AI 对话与配置"
              >
                <div className="space-y-2">
                  <Label htmlFor="lab-name">网站名称</Label>
                  <Input id="lab-name" placeholder="输入一个名称" />
                  <p className="type-meta text-muted-foreground">
                    悬停、Tab 聚焦，比较边框与焦点环。
                  </p>
                  <Label htmlFor="lab-message">消息</Label>
                  <Textarea
                    id="lab-message"
                    placeholder="写一段想法，支持换行"
                  />
                  <Input
                    aria-label="禁用输入"
                    disabled
                    placeholder="当前不可编辑"
                  />
                </div>
              </Sample>
              <Sample
                title="实时校验与错误反馈"
                place="名称、欢迎语编辑"
                source="项目定制"
                note="使用 DraftField 和既有网址校验。输入不合法地址即可观察错误。"
              >
                <DraftField
                  id="lab-url"
                  label="演示网址"
                  value={draft}
                  onCommit={setDraft}
                  validate={(value) => {
                    try {
                      validateWebsiteUrl(value);
                      return { valid: true };
                    } catch (error) {
                      return { valid: false, error: (error as Error).message };
                    }
                  }}
                />
              </Sample>
              <Sample
                title="搜索输入组合"
                place="首页搜索岛"
                source="项目定制"
                note="真实 SearchBox；引擎、建议和本地检索可操作。提交仅显示拦截反馈。"
              >
                <SearchBox
                  active
                  onQueryChange={() => {}}
                  suggestionTransport="direct"
                  engineId={preferences.engine}
                  onlineSuggestions={false}
                  enabledEngineIds={preferences.enabledEngineIds}
                  onEngineChange={(engine) => updatePreferences({ engine })}
                />
              </Sample>
            </div>
          </Section>
          <Section id="choices" title="05 / 选择控件">
            <div className="lab-grid">
              <Sample title="开关与滑块" place="常规设置、壁纸遮罩与模糊">
                <div className="lab-row">
                  <Switch
                    id="lab-switch"
                    checked={checked}
                    onCheckedChange={setChecked}
                  />
                  <Label htmlFor="lab-switch">显示欢迎语</Label>
                  <Switch aria-label="禁用开关" disabled />
                </div>
                <Label htmlFor="lab-range">演示强度 · {slider[0]}%</Label>
                <Slider
                  id="lab-range"
                  thumbLabel="演示强度"
                  value={slider}
                  onValueChange={setSlider}
                  max={100}
                  step={1}
                />
                <Slider thumbLabel="禁用滑块" value={[35]} disabled />
              </Sample>
              <Sample
                title="文字分段单选"
                note="这里仅改变样本选择；全局换肤请使用页首按钮。"
                place="主题、导航宽度与搜索宽度"
                source="项目定制"
              >
                <ThemePicker
                  mode={preferences.themeMode}
                  palette={preferences.themePalette ?? 'default'}
                  onChange={(themeMode) => updatePreferences({ themeMode })}
                  onPaletteChange={(themePalette) =>
                    updatePreferences({ themePalette })
                  }
                />
                <LayoutPicker
                  layout={preferences.layout}
                  onChange={(patch) =>
                    updatePreferences({
                      layout: {
                        ...parseLayoutPreferences(preferences.layout),
                        ...patch,
                      },
                    })
                  }
                />
              </Sample>
              <Sample title="下拉选择" place="分类、书签文件夹、欢迎语顺序">
                <Label htmlFor="lab-select">目标分类</Label>
                <Select value={selected} onValueChange={setSelected}>
                  <SelectTrigger id="lab-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">日常</SelectItem>
                    <SelectItem value="design">设计参考</SelectItem>
                    <SelectItem value="disabled" disabled>
                      不可用分类
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Sample>
              <Sample
                title="背景与图片选中标识"
                place="主题与布局"
                source="项目定制"
                note="真实 BackgroundPicker。内置两张演示色块图，可查看图片选中标识、遮罩、模糊及删除确认。"
              >
                <BackgroundPicker
                  active
                  background={backgroundSettings(preferences)}
                  onChange={(patch) =>
                    updatePreferences((current) => ({
                      backgroundSettings: {
                        ...backgroundSettings(current),
                        ...(typeof patch === 'function'
                          ? patch(backgroundSettings(current))
                          : patch),
                      },
                    }))
                  }
                />
              </Sample>
            </div>
          </Section>
          <Section id="navigation" title="06 / 列表与导航">
            <div className="lab-grid">
              <Sample
                title="分类标签与排序"
                place="导航岛网站分区"
                source="项目定制"
                note="点击切换胶囊；拖动标签可排序。"
              >
                <Tabs value={category} onValueChange={setCategory}>
                  <CategoryTabs
                    categories={categories}
                    value={category}
                    onSelect={setCategory}
                    onReorder={(ids) => {
                      setCategories(
                        ids.map((id) =>
                          categories.find((item) => item.id === id)!,
                        ),
                      );
                      setFeedback('分类顺序已在本页改变。');
                    }}
                  />
                </Tabs>
              </Sample>
              <Sample
                title="网站、书签树与分区拖动条"
                place="导航岛管理预览"
                source="项目定制"
                note="展开文件夹、滚动长列表、拖动网站／书签中间分隔条。预览链接沿用正式只读规则。"
              >
                <BookmarkProvider source={source}>
                  <SidebarProvider className="lab-sidebar-provider">
                    <NavigationIslandPreview
                      category={category}
                      onCategory={setCategory}
                      onBookmarkFolder={() => {}}
                      activeArea="bookmarks"
                    />
                  </SidebarProvider>
                </BookmarkProvider>
              </Sample>
              <Sample
                title="设置二级标签与内容接替"
                place="网站与分类管理"
                source="项目定制"
              >
                <SettingsTabs
                  label="管理内容演示"
                  value={tab}
                  onChange={setTab}
                  tabs={[
                    {
                      id: 'sites',
                      label: '网站',
                      content: (
                        <p className="py-4 type-body">网站列表的内容区域</p>
                      ),
                    },
                    {
                      id: 'categories',
                      label: '分类',
                      content: (
                        <p className="py-4 type-body">分类列表的内容区域</p>
                      ),
                    },
                  ]}
                />
              </Sample>
              <Sample
                title="滚动区域与滚动条"
                place="设置内容、AI 消息、图标库"
              >
                <ScrollArea
                  className="h-44 border rounded-lg"
                  viewportProps={{ 'aria-label': '演示滚动列表' }}
                >
                  <div className="p-4 space-y-4">
                    {Array.from({ length: 18 }, (_, i) => (
                      <p key={i} className="type-body">
                        列表项目 {i + 1}
                      </p>
                    ))}
                  </div>
                </ScrollArea>
              </Sample>
            </div>
          </Section>
          <Section id="overlays" title="07 / 浮层与反馈">
            <div className="lab-grid">
              <Sample
                title="菜单、气泡与悬停提示"
                place="书签操作、图标选择、搜索提示"
                note="均使用真实 Portal；可用 Escape 关闭，再观察焦点返回。"
              >
                <div className="lab-row">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline">打开菜单</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem
                        onSelect={() => setFeedback('演示菜单：编辑。')}
                      >
                        编辑
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled>不可用操作</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => setFeedback('演示菜单：删除。')}
                      >
                        删除
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline">打开气泡</Button>
                    </PopoverTrigger>
                    <PopoverContent>
                      <Label htmlFor="lab-popover">气泡内输入</Label>
                      <Input id="lab-popover" placeholder="输入后按 Escape" />
                    </PopoverContent>
                  </Popover>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="悬停提示">
                        <Search />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>搜索提示 · 支持键盘焦点</TooltipContent>
                  </Tooltip>
                </div>
              </Sample>
              <Sample title="对话框与抽屉" place="编辑／删除确认、窄屏资源导航">
                <div className="lab-row">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="outline">打开对话框</Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>编辑演示名称</DialogTitle>
                        <DialogDescription>
                          使用真实焦点约束与关闭行为。此操作只更新演示反馈。
                        </DialogDescription>
                      </DialogHeader>
                      <Label htmlFor="lab-dialog">名称</Label>
                      <Input id="lab-dialog" defaultValue="演示网站" />
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">取消</Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button onClick={() => setFeedback('对话框已确认。')}>
                            保存演示
                          </Button>
                        </DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="outline">打开抽屉</Button>
                    </SheetTrigger>
                    <SheetContent side="left">
                      <SheetHeader>
                        <SheetTitle>资源导航</SheetTitle>
                        <SheetDescription>
                          真实 Sheet；正式场景见上方窄屏岛屿实例。
                        </SheetDescription>
                      </SheetHeader>
                      <div className="p-4">
                        <Input
                          aria-label="抽屉内输入"
                          placeholder="试试 Tab 与 Escape"
                        />
                      </div>
                    </SheetContent>
                  </Sheet>
                </div>
              </Sample>
              <Sample
                title="保存失败与重试"
                place="首页、设置、AI 保存反馈"
                source="项目定制"
                note="主动模拟内存存储配额不足，使用真实 store 与 PreferenceSaveNotice；重试可恢复。"
              >
                <Button variant="outline" onClick={failure}>
                  模拟保存失败
                </Button>
                <PreferenceSaveNotice />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSaveFailed(false);
                    setFeedback('可再次触发保存失败。');
                  }}
                >
                  重新准备演示
                </Button>
              </Sample>
              <Sample
                title="空状态与库存占位"
                place="书签为空；占位组件库存"
                note="Skeleton 当前只有未使用的 SidebarMenuSkeleton 引用，产品没有实际展示。点击切换库存占位与真实书签空状态。"
              >
                <Button
                  variant="outline"
                  onClick={() => setLoading((value) => !value)}
                >
                  {loading ? '显示空状态' : '显示库存占位'}
                </Button>
                {loading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                ) : (
                  <BookmarkProvider source={emptySource}>
                    <BookmarkStatus detailed />
                  </BookmarkProvider>
                )}
              </Sample>
              <Sample
                title="AI 消息与计划折叠"
                place="AI 岛计划详情"
                source="项目定制"
                note="此处展示共享内容组件；完整消息气泡、草案、确认、执行反馈在上方 AI 岛中操作。"
              >
                <AiMessageLines
                  lines={['这是固定演示消息，未连接真实模型。']}
                />
                <Button
                  variant="outline"
                  onClick={() => setCollapsed((value) => !value)}
                >
                  切换计划折叠形态
                </Button>
                <AiPlanDisclosure
                  key={String(collapsed)}
                  collapsed={collapsed}
                  summary={<p className="type-body">新建分类：灵感收集</p>}
                >
                  <AiMessageLines
                    fields
                    lines={[
                      '操作：新增分类',
                      '名称：灵感收集',
                      '影响：仅本页演示数据',
                    ]}
                  />
                </AiPlanDisclosure>
              </Sample>
            </div>
          </Section>
          <Section id="coverage" title="08 / 覆盖与限制">
            <div className="lab-specimen type-body space-y-3">
              <p>
                直接展示：基础视觉、按钮、输入与校验、开关、滑块、分段选择、背景选择、分类标签、二级标签、滚动区域、菜单、Select、Popover、Tooltip、Dialog、Sheet、保存失败、AI
                消息内容。
              </p>
              <p>
                通过完整岛屿展示：网站／分类管理、原生书签模拟树与拖放、欢迎语与身份设置、首页缩略预览、AI
                草案／计划／确认／历史、搜索建议与引擎列表。所有展示均使用项目源组件。
              </p>
              <p>
                库存而非当前产品可见：Avatar、Kbd、独立
                Toggle、Skeleton；未为它们制造产品使用位置。辅助层（布局比例、分组、Portal、Provider、输入组合包装）随组合体现。
              </p>
              <p>
                已知边界：AI
                为固定演示；权限拒绝、真实网络错误、完整多步计划和全部历史异常分支未逐项陈列。演示图片保存在隔离数据库中。真实
                IME、Zen 文字清晰度不在本轮验收范围。
              </p>
              <p>
                布局参数、字体、主题和动效继续以仓库现有规范为准。此页忠实显示现状，包括旧字号类和品牌变量偏差。移动导航沿用
                Sidebar 后仍保留默认 Sheet 动画，其减少动效适配偏差也保留记录。
              </p>
            </div>
          </Section>
        </main>
        <footer className="lab-footer type-meta text-muted-foreground">
          开发调试入口 · 不进入正式扩展 · 刷新恢复演示状态
        </footer>
      </div>
    </TooltipProvider>
  );
}
