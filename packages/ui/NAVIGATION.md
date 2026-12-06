# 导航岛状态与交互

当前统一动效参数以 [MOTION.md](MOTION.md) 为准；下文保留各阶段实现记录。

基准提交：73d1b74。保留固定悬浮岛、8px 边距、17rem 桌面宽度、Vampiro One 字标和 -4px 光学位移。复用 Sidebar、Tabs、Resizable、Collapsible、Sheet 与既有设置入口，未引入新依赖。

## 半屏展开

- 字标是带完整文字提示的静态 `span`，保留字体和颜色设置。网站、书签及跳过导航的链接沿用原有行为。
- 桌面首页可从品牌行展开或收起导航岛。展开宽度为 `clamp(28rem, 50vw, 56rem)`，左右两种位置均用同一插值宽度推动首页画布。临时状态不写入偏好，进入设置、进入 Pel 或缩至移动视口时自动收起。首页预览和设置／Pel 目标始终按保存的宽度预设排版。
- 展开时通过 `LayoutGroup` 共享标题与激活列表将分类栏标签平滑拉散到全分组看板，收起时收拢回标签条并立即显示对齐的选中胶囊。当前分组的网站列表持续呈现，其余列错峰显露。各列 `<section>` 自带列头 `<h2>` 与该列网站列表，可独立纵向滚动，横向滚动时列头与网站同步移动。纵向滚轮优先交给仍可沿该方向滚动的列，标题、空白区域和滚到列边界时由看板接管为横向滚动。水平原生手势及 12px 边缘渐隐与分类栏一致。
- 两个分区保留同一分割线和保存比例。书签顶层节点随可用宽度分列，子树保持在各自文件夹内，沿用原生链接、展开动效及状态提示。

## 分类与网站

- 移除「全部」派生视图。旧数据中的网站本来就各有具体分类，名称、URL、图标及归属均保留；没有需要拆分或删除的网站。
- 分类与网站增加稳定 ID 和 order 字段。导航按 categoryOrder 覆盖分类顺序、按 siteOrder[categoryId] 覆盖网站顺序；新网站未进入覆盖列表时按原 order 追加。兼容以原 URL 表达的网站排序引用，不按名称或访问次数排序。
- visibleCategories 先排序再过滤空分类，只影响显示，不修改源分类或偏好。未知／暂时隐藏的排序引用保留，旧 all 引用丢弃。所有分类为空时显示空状态，按钮打开已有设置入口；目前该入口仍是背景设置，网站管理需后续设置中心实现。
- 分类选中状态仅保留在组件内。重新加载／进入首页／打开新标签页时，选择排序后第一个非空分类；没有上次选中分类、独立默认分类或网站列表滚动位置字段。
- 切换后当前网站列表从顶部展示；书签树与 Resizable Group 不重新挂载。

## 分类标签交互

分类切换复用 Tabs／TabsContent 与原生 Web Animations API。单个共享胶囊在标签之间移动并调整宽度，坐标位于分类滚动容器内部；拖动时跟随当前选中标签，放下时先完成剩余排序位移再对齐。胶囊的尺寸动画位于零尺寸定位层内，避免触发分类栏尺寸观察、打断滚轮过渡。

内容参考 [Motion Smooth Tabs](https://motion.dev/examples/react-smooth-tabs) 的公开演示：先退出再进入，始终只有一个列表层，避免两层文字交叉淡化产生重影。按用户确认将位移调为 10px、内容进入时长调为 0.15s；本地采用 150ms 退出、150ms 进入与 4px 模糊，保持文字尺寸不变。使用原生 Web Animations API 独立实现，未复制 Motion+ 付费源码，也未引入新依赖；胶囊沿用共享定位层并调整为 300ms 过渡。

方向按最新可见分类排序计算。FavoritePanels 固定占据原分区并裁剪动画溢出；退出层 inert 且 aria-hidden，完成退出才挂载最新请求的分类。连续切换只保留最后一个目标，反向切回当前可见分类时从当前位移、透明度和模糊状态恢复，不重新播放完整入场；动画结束后移除滤镜与变换。首次挂载不播放入场动画，减少动态效果模式直接切换，运行中开启也立即结束动画。

CategoryTabs 在现有胶囊 TabsTrigger 上使用指针事件排序：移动不足 8px 仍是点击；拖动中保留原分类选中状态，松开后保存新顺序。标签本身跟随指针，其他标签以 120ms 位移反馈；减少动态效果模式关闭位移动画。没有常驻手柄、箭头或编辑按钮。

靠近横向视口两端时自动滚动；拖动期间滚轮不与自动滚动竞争。普通浏览时，纵向鼠标滚轮转换为横向位移，累计目标位置后使用 requestAnimationFrame 和时间相关的指数减速平滑接近，不逐次重启动画、不吸附标签、不回弹。触控板原生横向滚动保留，不额外附加惯性；无横向溢出时放行页面滚轮。拖动按下、键盘操作、焦点变化、原生横向手势和外部滚动均会停止未完成的滚轮过渡；尺寸或内容变化时也停止。减少动态效果模式直接移动到目标位置，运行中开启该模式时立即结束过渡。选中变化后自动将标签完整移入可视范围。保留 Radix 的方向键、Home／End 和 Enter／空格交互。

## 分区和滚动

分类栏位于网站分区顶部（`ResizablePanel` 内部），与展开态看板列头统一 32px（`h-8`）高度及顶部间距，确保展开／收起前后首列网站与中间分割线纵向位置严格对齐；60%／40% 分配网站分区与书签分区，品牌和固定设置按钮不参与计算；保留网站 120px、书签 140px 的最小高度。管理页的导航岛预览是独立分区组，按同一 `favoritesPercent` 初始化，挂载后的保存值变化也经 `setLayout` 同步；首页分区规则不变。采用库提供的 onLayoutChanged 和 isUserInteraction，只在用户完成鼠标／键盘调整后保存 requestedLayout；临时尺寸约束和初次挂载不覆盖用户比例。极端请求限制在 1%–99%，实际显示仍受像素最小高度约束。

待复核：真实首页在另一标签调整分区后，已打开首页的实际几何是否即时跟随。此项与本轮已验证的管理预览同步分开记录，暂不扩展修改首页的分区状态机。

useScrollEdges 观察真实 scrollTop／scrollLeft、scrollHeight／scrollWidth、clientHeight／clientWidth，更新 data-before／data-after。ResizeObserver 监听视口和子内容，MutationObserver 处理内容节点变化；字体、文件夹和窗口尺寸变化都会重新计算。CSS mask-image 仅施加在网站列表、书签滚动区和分类栏上，12px 轻微渐隐随真实溢出状态切换；无溢出时 mask 为 none。

分类栏在靠近左右端点的最后 12px 内，按实际剩余距离连续减弱对应边缘的遮罩强度；到端点时完全不遮罩。无需额外时间动画，不与滚轮减速、原生横向手势或减少动态效果模式叠加。

Firefox 使用 scrollbar-width: none，Chromium 同时隐藏 ::-webkit-scrollbar。网站和书签区保留原生纵向滚轮／触控板／键盘滚动；仅分类栏的纵向滚轮到横向位移转换增加短暂减速过渡。没有遮挡点击的浮层或额外滚动按钮。

## 书签与链接

文件夹仍由整行 SidebarMenuButton + CollapsibleTrigger 展开，图标、标题和留白均属于同一按钮。子书签链接位于兄弟的 CollapsibleContent 内，不会触发文件夹按钮。

书签动画参考 [SmoothUI File Tree](https://smoothui.dev/docs/components/file-tree) 的高度展开方式；当前参数按 MOTION.md 为 400ms、cubic-bezier(0.45, 0, 0.55, 1)。在既有 Radix Collapsible 外壳内使用 0fr／1fr 网格高度过渡，内部 min-height: 0 与 overflow: hidden 逐渐裁剪子树，后续文件夹随真实布局高度移动。过渡放在内部网格上，避免 Radix 为尺寸测量临时禁用外壳 transition 影响连续反向操作。未添加 opacity、缩放、模糊、逐条入场或新的动画依赖；箭头采用同一时长与曲线，不保留参考中轻微的弹簧回弹。

CollapsibleContent 使用 forceMount 保留嵌套状态，折叠时 aria-hidden + inert 排除不可见内容的辅助技术访问与 Tab 焦点。关闭后实际高度为零；空文件夹也不产生额外内边距。初始展开值直接来自已有偏好，不额外设置初始动画。prefers-reduced-motion 同时关闭高度和箭头过渡，运行中启用也立即到达最终状态。图标、行高、缩进、链接与引导线继续复用 Sidebar 组件；箭头直接绑定自己的文件夹状态，避免嵌套祖先样式串扰。

BookmarkFolder 新增可选 children，原有单层数据原样兼容；递归组件复用同一个 openFolderIds 集合，父级关闭不删除子级 ID。嵌套书签在核心检索入口中展开遍历，沿用原有匹配、排序、去重与链接身份，不改搜索岛。实际默认书签未新增或重排；多层样例仅由 tests/bookmark-fixture.ts 注入隔离测试与录屏上下文。滚动渐隐继续由原来的 ResizeObserver 观察整个书签内容区高度，每个过渡帧按实际溢出更新，无新增遮罩动画。

运动参数与结构参考来源：https://github.com/educlopez/smoothui/blob/main/packages/smoothui/components/file-tree/index.tsx 。许可证见 src/components/SmoothUI-LICENSE（MIT，Copyright (c) 2024 Eduardo Calvo）。

展开状态按稳定文件夹 ID 保存，同名文件夹互不影响，未知／已移除 ID 在渲染时忽略；移动但 ID 未变的文件夹仍恢复状态。显式空数组表示全部折叠，不回退到默认工作空间。同步读偏好避免第一次渲染先展开再收起。

网站和书签沿用真实 a href，普通点击／Enter 当前页，Ctrl/Cmd／中键沿用浏览器新标签页行为，右键不取消原生默认操作；链接目标始终是原始 URL。

## 持久化

导航状态仍在同一偏好记录的 navigation 内；当前存储键为 oripel:preferences:v2（首次迁移 v1 并保留原文备份）：

```ts
{
  categoryOrder: string[];
  siteOrder: Record<string, string[]>;
  favoritesPercent: number | null; // null 使用 60/40
  openFolderIds: string[];
}
```

usePreferences 通过 useSyncExternalStore 让页面和导航订阅同一记录，更新时合并当前值，监听其他标签页的 storage 事件。背景、引擎和原有偏好字段保持兼容；存储受限时退回当前页内存。没有新增 localStorage 键、Dexie 表或并行配置体系。

依据：[React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore)、[MDN scrollbar-width](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-width)。Resizable 回调语义以仓库实际安装的 4.14.5 类型定义为准。

## 验证和文件

navigation.spec.ts 验证分类与空状态、持久化、拖动阈值和边缘滚动、四向渐隐、分区比例、独立滚动、同名文件夹、共享偏好和原生链接。完整回归使用 Chromium；导航专项另外在真实 Playwright Firefox 中运行：

```sh
pnpm test:e2e --workers=1
pnpm exec playwright test --config tests/configs/playwright.navigation.config.ts
```

Firefox 测试浏览器和所需 GTK 等运行库已安装在开发 VM。bookmark-tree.spec.ts 另覆盖多层高度过渡、反向衔接、初始恢复、原生嵌套链接、动态高度、逐帧溢出及减少动态效果；同样在 Chromium 与 Firefox 运行。

导航的 Firefox 验证不代表 Zen 系统输入法或 Firefox 扩展授权／跨域请求已经实机验收。

溢出场景通过 navigation-fixture.ts 在独立测试上下文中替换示例数据；不会向实际收藏或偏好写入测试网站。默认截图使用原有网站数据，溢出截图明确使用测试样例。

导航相关文件：

- packages/core/src/navigation.ts、packages/core/src/preferences.ts
- packages/ui/src/components/resource-sidebar.tsx、packages/ui/src/components/category-tabs.tsx、packages/ui/src/components/bookmark-folder.tsx
- packages/ui/src/components/SmoothUI-LICENSE
- packages/ui/src/hooks/use-scroll-edges.ts、packages/ui/src/lib/use-preferences.ts、packages/ui/src/styles.css
- tests/navigation.spec.ts、tests/navigation-fixture.ts、tests/start-page.spec.ts、tests/bookmark-tree.spec.ts、tests/bookmark-fixture.ts
- tests/configs/playwright.navigation.config.ts、tsconfig.tooling.json
- README.md、packages/ui/COMPONENTS.md、packages/ui/SEARCH.md、本文档

分类／网站新增编辑删除、网站手动排序管理界面、空分类管理、内容自适应分区设置仍属于未来设置中心。当前导航岛仅提供分类排序与快速访问，不提供网站编辑菜单。

## 书签名称与深层缩进

文件夹名称使用单行省略，名称自身可收缩，文件夹图标及展开箭头保持固定尺寸。行高仍为 32px，悬停原生提示和可访问名称保留完整标题，不通过换行或缩小字号容纳长名称。

首页导航岛、内容管理右侧导航岛预览及外观首页预览复用同一规则：保留前两次现有层级缩进，从第四层节点起不再新增左右留白、重复引导线或横向偏移，避免紧凑导航中的深层内容持续变窄。真实父子结构、展开状态和 400ms 动画不变。左侧书签管理树继续沿用自身的缩进策略，不套用导航岛的截止层级；不修改共享 Sidebar 的全局样式。

定向验证见 `tests/bookmark-labels.spec.ts`，通过 `tests/configs/playwright.bookmark-labels.config.ts` 在独立 loopback 服务及全新浏览器上下文中检查三档宽度、两类预览、深层节点和键盘展开；不操作真实书签。

## 浏览器原生书签：只读接入

首页、外观首页预览、网站管理导航岛预览和搜索共用 `BookmarkProvider` 的一份内存快照。扩展入口通过 WXT `browser` 注入原生适配器；普通 Web/PWA 显示「仅在扩展中可用」，不请求权限、不回退为示例。`BOOKMARK_FOLDERS` 仅保留为旧测试夹具，测试通过明确标注 Mock 的源注入，不是扩展的失败兜底。

扩展声明可选 `bookmarks` 权限，只有用户点击「授权读取书签」才同步调用 `permissions.request`，之前不读取树。浏览器的权限提示可能表述为「读取和更改书签」，这是 API 权限粒度；接入阶段使用 getTree 与事件；现已增加设置页 CRUD，安全规则见 [CONTENT-MANAGEMENT.md](CONTENT-MANAGEMENT.md#原生书签管理)，支持按钮／键盘排序和左侧管理树拖放／跨文件夹移动。授权被撤销立即清空快照和搜索结果；读取失败显示错误与重试，已有真实快照可保留为上次读取结果，不伪装成最新数据或示例。

`packages/core/src/bookmarks.ts` 保留浏览器 ID、parentId、index、受保护节点信息，并用单一 children 数组表达链接／文件夹／分隔线混排。只省略 getTree 的不可见技术根，浏览器提供的系统根与原始树完整保留；Firefox 展示顺序为工具栏、菜单、其他、移动设备，空移动设备根不在导航树显示，有内容时恢复。默认添加位置优先选择其他书签，不再取 API 的第一个可写根。相同 URL 的节点在树中互相独立；搜索继续遵循现有展示去重规则，但原生结果身份使用 ID。特殊 URL 保持原文；javascript／vbscript／data 书签和 Firefox 内部 place 查询仅展示为不可点击文字，不进入可执行搜索结果，不执行书签脚本。

创建、重命名、删除、移动、同级重排和导入完成事件会触发合并读取；读取中再发生修改时丢弃过期结果、补读最新树，撤权和卸载后的异步响应不能恢复旧数据。没有常驻轮询或书签内容数据库，不调用 storage.sync，不实现跨浏览器同步。

展开状态仍写入 v2 的 openFolderIds，原生键为 `native:<profile-scope>:<native-id>`。后台只在 storage.local 保存一个随机配置标识，并串行处理首次初始化；增加的必需 storage 权限仅用于该标识。它不随 v2 导出到其他配置，不保存书签标题或 URL；重新安装扩展可能重建标识、重新选择展开状态，原生书签不变。旧的展开键保持原文，无匹配的历史键自然忽略。

复用现有 BookmarkFolderItem／Sidebar／Collapsible，400ms 高度与箭头过渡、原生链接、独立滚动和渐隐不变。内容更新不重挂载首页或预览。设置中心「书签」在既有状态提示基础上提供原生 CRUD 与导航岛预览；同级排序与跨文件夹移动已开放，拖拽仅限左侧管理树；导航岛及右侧预览不加入编辑拖拽。

`tests/native-bookmarks.spec.ts` 定向覆盖转换、重复 URL、混排、特殊 URL、150 层数据、权限门控／撤销、事件合并、旧请求隔离及 Web 无权限环境。已有树动效测试通过显式 Mock 继续验证渲染；实际扩展验证必须另外使用隔离浏览器配置、可选权限和真实书签管理器，不能用 Mock 结果代替。

## 底部主岛模式入口

导航岛底部保留原分隔线，固定显示设置／AI／搜索三个等宽纯图标按钮；正式入口的悬停及键盘聚焦提示复用 Tooltip，保留无障碍名称。`NavigationModeSwitch` 共用于真实侧栏（含窄屏抽屉）、首页预览和管理导航岛预览；预览使用非交互展示元素，显示搜索态，不调用模式切换或业务操作。

正式入口全部调用 `StartPage.requestMode`，选中态从当前逻辑模式派生；重复选择不退出，组合输入延迟切换及 AI 原生／多步写入期间的离开保护继续生效。底部不再改成「返回首页」，其他关闭、返回和快捷操作保留。未发送的 AI 输入草稿在模式往返时保留；已有请求取消、待确认计划失效及历史归档语义不变。模式不持久化，新标签页仍进入搜索。

底部位于 `SidebarContent` 的动画层之外，不参与导航内容的透明度、位移和模糊。主岛与导航内部继续沿用 [MOTION.md](MOTION.md) 时序，不增加动画或状态机。按钮复用 `SidebarMenuButton` 的排版、图标、主题与焦点环，仅压缩局部横向留白以适配最小导航宽度，未增加岛体最小宽度。浅色主题仅此组三按钮的选中背景复用 `--sidebar-border`、选中图标复用 `--sidebar-accent-foreground`，悬停弱于选中；深色及未选中图标维持原样，预览继承同一规则。

`tests/configs/playwright.navigation-modes.config.ts` 提供独立 loopback、单 worker 的定向验证入口；`tests/navigation-modes.spec.ts` 覆盖六个方向、重复选择、键盘、稳定底部、紧凑宽度与抽屉、两类预览、草稿及 reduced-motion。既有 AI 岛测试覆盖选区恢复、连续反向和模拟 IME；原生写入离开保护由 `tests/ai-bookmarks.spec.ts` 的对应定向用例验证。模拟 IME 不代表真实中文输入法验收。
