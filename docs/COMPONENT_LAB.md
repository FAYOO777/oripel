# 组件拆解台

仅用于共同查看 FFF Start 当前视觉与交互，不是产品设置页或新皮肤。入口与演示资源只在 `apps/web` 的独立 Vite 配置中使用，没有扩展菜单。

## 启动与体验

在 `/root/fff-start` 运行：

```sh
pnpm --filter @fff/web dev:lab
```

访问 <http://127.0.0.1:5187/component-lab.html>（服务根地址也会跳转到此隔离入口）。服务仅监听 Forge 本机 loopback；从已有 `forge` SSH 别名的电脑访问：

```sh
ssh -N -L 5187:127.0.0.1:5187 forge
```

然后在本机打开同一地址。没有别名时用 `root@10.200.10.42` 替代 `forge`。若本地端口占用，可将左侧端口改为 `15187`，访问 `http://127.0.0.1:15187/component-lab.html`。不需要修改防火墙或网络配置。

页首提供全局深浅色和实际可用宽度切换。分类锚点定位平铺样本。大型岛屿是 iframe 中的真实 `StartPage`，没有缩放；其视口随展示宽度变化。用“搜索／设置／AI”切换现有状态，“回放搜索 → 设置”触发一次动效，“复原组合与动效”刷新该实例。内部设置页仍有原本的缩略首页预览，带有原组件的说明，与此处原尺寸实例区分。

- 输入任意文字体验搜索；Enter、结果点击、网站链接只显示拦截反馈。
- AI 输入“新建分类”，固定回复生成“灵感收集”草案，沿用正式确认流程；其他文字返回固定查询。执行只改变内存演示数据。回复加入短暂本地等待，方便观察处理中状态并取消。
- 在设置中进入网站／分类和书签，可添加、编辑、拖放、删除演示记录。
- 图片选择预置两张本地生成的色块图；也可上传演示图片。保存失败样本通过真实偏好 store 的内存写入故障触发，点击“重试保存”恢复。
- Tab、方向键、Enter、Escape、悬停和焦点均沿用实际组件。动效按操作触发，并沿用 reduced-motion 行为。

正常 `pnpm dev` 不是拆解台启动方式；缺少专用构建标识时 bootstrap 直接拒绝挂载，防止绕过隔离。

## 覆盖清单

盘点以 `StartPage` 的静态引用（含 lazy import 与 `@fff/ui` 别名）为起点，再检查导出是否实际被调用；仅模块可达不等于界面可见。此次完整引用图保存在本轮 `.output/component-lab-20261110/inventory.json`。页面按视觉单元组织，以下是源码与样本的对应关系。

| 视觉单元                                   | 页面位置与展示方式                   | 来源／组成                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 字体、颜色、图标、圆角、边框、阴影、分割线 | 基础视觉，直接并排                   | 共用 CSS 角色和主题变量、Lucide、Separator；字号／品牌偏差保留                                                                                               |
| 按钮、图标按钮、链接、导航入口             | 按钮与入口，直接                     | Button 的 default / outline / ghost / destructive / link，实际使用 default / sm / icon / icon-sm；SidebarMenuButton                                          |
| 单行、多行、辅助文字、错误校验             | 输入与表单，直接                     | Input、Textarea、Label、DraftField 与现有网址校验；AI 中复用 InputGroupTextarea                                                                              |
| 搜索行、引擎选择、建议列表、本地检索       | 输入与表单直接＋岛屿组合             | SearchBox、SearchSurface、SearchInputRow、SearchEngineButton、SearchSubmitButton、SearchEngineIcon、InputGroup、Command                                      |
| 开关、滑块、文字分段、下拉                 | 选择控件，直接                       | Switch、Slider、ThemePicker、LayoutPicker、ToggleGroup、Select；不额外制造 RadioGroup                                                                        |
| 背景模式、色块、图片选择与选中标识         | 选择控件，真实 BackgroundPicker      | AspectRatio、SelectionCheck、ToggleGroup、Input、Slider、Dialog；演示图库在独立数据库                                                                        |
| 网站图标与图标库                           | 基础视觉，直接                       | WebsiteLogoPicker、WebsiteIcon、Popover、Tabs、ScrollArea、SelectionCheck                                                                                    |
| 分类胶囊、拖动排序、二级标签与内容接替     | 列表与导航，直接                     | CategoryTabs、CategoryTab、Tabs；SettingsTabs                                                                                                                |
| 网站行、书签折叠树、分区条                 | 列表与导航，足够高度的原尺寸导航预览 | NavigationIslandPreview、ResourceNavigation、WebsiteMenu、BrandWordmark、BookmarkTreeItems、BookmarkStatus、Collapsible、Resizable；书签可展开，预览链接只读 |
| 四个岛、导航交接、主岛形变                 | 岛与容器，完整原尺寸实例             | StartPage、PrimaryIsland、ResourceLayout、Sidebar、HomeCanvas、HomeGreeting、SearchBox、SettingsContent、AiAssistant                                         |
| 网站／分类管理与编辑弹窗                   | 完整实例 → 设置 → 网站与分类         | WebsiteManagement、SettingsTabs、WebsiteLogoPicker、Dialog、Select；演示偏好内存保存                                                                         |
| 书签管理树、菜单、移动／删除与拖放         | 完整实例 → 设置 → 书签               | BookmarkManagement、BookmarkDragTree、BookmarkTreeItems、DropdownMenu、Dialog、Select；模拟 BookmarkSource.writer                                            |
| 身份、欢迎语与实时预览                     | 完整实例 → 设置相应栏目              | IdentityPicker、GreetingPicker、DraftField、HomePreview；缩略预览沿用产品自身说明                                                                            |
| 数据管理                                   | 完整实例 → 设置 → 常规               | DataManagement；只接触演示数据，备份导入／导出／合并的完整异常矩阵本轮未验收                                                                                 |
| 菜单、气泡、提示、对话框、抽屉             | 浮层与反馈，直接＋组合               | 真实 DropdownMenu、Popover、Tooltip、Dialog、Sheet，保留 Portal、焦点与 Escape                                                                               |
| 保存失败、书签空状态、库存占位             | 浮层与反馈，操作触发                 | PreferenceSaveNotice＋真实 store；BookmarkStatus 的真实书签空状态；Skeleton 明确标为库存                                                                     |
| AI 消息、计划字段与折叠                    | 浮层与反馈，直接                     | AiMessageLines、AiPlanDisclosure、Collapsible                                                                                                                |
| AI 气泡、草案、计划确认、执行、历史、配置  | 完整实例 → AI                        | 真实 AiAssistant＋固定服务＋内存历史仓库；不发送模型请求，也不存储输入的 Key                                                                                 |

库存与辅助不混同：

- Avatar、Kbd 没有来自产品入口的引用，不列为产品可见样本。
- 独立 Toggle 未被渲染，ToggleGroup 只复用它的 variant 函数；随分段选择展示，不制造独立样本。
- Skeleton 模块由 Sidebar 导入，但仅在未被调用的 SidebarMenuSkeleton 中渲染。可主动查看库存占位，不声称产品已有加载骨架。
- Button secondary 和 xs / lg / icon-xs / icon-lg 没有当前产品调用；secondary 单独标为库存，其余不强造产品场景。link 实际用于 AI 配置说明入口。
- AspectRatio、Provider、布局分组、输入包装、Portal、分组标签、隐藏描述等没有独立的视觉单元，通过上述组合体现，不列空样本。

## 隔离与正式构建

`bootstrap.ts` 在动态加载任何产品模块之前，用新 Map 替换当前文档的 localStorage / sessionStorage，不读取原生 getter。每个文档各有一份演示状态，刷新重置。书签通过已有 Provider 注入；内存来源采用 `kind: extension` 的能力契约以启用正式写入入口，所有方法均为内存模拟，不接触浏览器 API；AI 通过已有 service / history 参数注入。

专用 Vite 插件只在拆解台中将 SearchBox 的两处导航改成演示事件，将共享数据库名改为每个文档独有的 `fff-start-component-lab-<UUID>`。bootstrap 拒绝打开其他数据库。原组件源码及业务规则没有复制或拆分。数据库只存演示图像，pagehide 尝试删除；浏览器崩溃或数据库连接未及时关闭可能留下带上述前缀的演示库，绝不清理真实 `fff-start` 库。

捕获链接点击／中键点击并禁用链接的外部上下文菜单，禁用 window.open，fetch 拒绝外部 origin，开发响应 CSP 额外限制图片、连接和表单目标；不启用建议转发、PWA 注册或主题预读插件。搜索导航转换有源代码形态检查，源组件变化时应更新隔离规则和测试。

正常 Web 与扩展配置不导入本入口。共享 CSS 的 `@source not` 排除演示 JSX，避免调试专属工具类进入正式产物；专用配置仅在拆解台中移除该排除。扩展无新增菜单、权限或演示数据。

## 验证与扩展样本

在启动拆解台和独立普通预览（`pnpm --filter @fff/web dev --host 127.0.0.1 --port 5188`）后，分批单 worker 运行：

```sh
pnpm exec playwright test --config playwright.lab.config.ts --project chromium
pnpm exec playwright test --config playwright.lab.config.ts --project firefox
```

测试覆盖代表性输入、选择、真实弹层 Portal／焦点／Escape、保存失败与重试、拖动分类／分区、书签展开与单条编辑、AI 确认、深浅主题、实际窄宽度、reduced-motion、原生 Storage 哨兵未变、外部请求拦截与正式首页入口。实际运行结果和失败记录以本轮证据报告为准，不能将此测试意图当作通过证明。

添加样本：在 `src/component-lab/page.tsx` 选择现有分类，使用 `Sample` 说明中文名、实际位置及来源，直接导入真实组件；依赖状态时先使用已有注入通道。新状态应有可操作触发方式，同时更新本表及页面覆盖说明。若新增服务、存储或导航路径，先扩充隔离和代表性测试。不要把演示入口导出到 `@fff/ui` 的产品入口。

字体、主题、动效、滚动区域继续引用 [TYPOGRAPHY](../packages/ui/TYPOGRAPHY.md)、[THEMING](../packages/ui/THEMING.md)、[MOTION](../packages/ui/MOTION.md)、[COMPONENTS](../packages/ui/COMPONENTS.md)，不维护第二套参数。现状包括旧字号类、规范品牌色与 `--brand` 的差异；另实测移动导航的 Sidebar 将 SheetContent 的 `data-slot` 覆写为 `sidebar`，绕开了现有按 `sheet-content` 匹配的时长和 reduced-motion 规则：移动导航仍有默认进入动画，而直接 Sheet 样本正确响应减少动效。本任务记录这个既有偏差，不修改产品组件。

首版未固定陈列所有懒加载文字／读取中间态；AI 的处理中状态可通过发送请求稳定观察并取消。未逐项陈列真实权限拒绝、网络失败、所有多步骤计划、历史异常／跨标签冲突与备份异常。未替代真实 IME、Zen/Nightly、真实扩展书签／AI 和用户体验验收。

分类方式参考 [shadcn 组件目录](https://ui.shadcn.com/docs/components)，弹层键盘与焦点约束参照 [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog)。未复制外部实现或引入新运行库，仅声明 Web 对工作区已有 core 与 Lucide 的直接引用。
