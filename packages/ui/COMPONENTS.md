# 组件复用与布局检查

当前统一动效参数以 [MOTION.md](MOTION.md) 为准。以下单选控件章节是后续开发与代码审查的长期约束，其后的阶段章节保留历史实现记录。

## 单选控件交互状态

### 设计目标与适用范围

单选控件应清楚区分「可以交互」「当前选择」和「键盘焦点」，保持 FFF Start 安静、简洁、克制的风格。本规范适用于主题、布局模式、壁纸、纯色及其他单选类设置，作为后续开发与代码审查的依据。

卡片式单选、缩略图单选和分段选择器可以采用不同的排版、尺寸及选中标识位置，不要求外观完全相同。已有组件在相关功能开发或维护时逐步对照本规范，不要求批量改造。

### 状态定义

| 状态             | 设计目的与约束                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default          | 默认未选中，使用中性背景和普通边框，保持低视觉重量。                                                                                               |
| Hover            | 提示可交互，背景仅轻微变化，强调弱于 Selected，不得看起来已经选中。                                                                                |
| Selected         | 表示实际生效的选择，可适度增强背景与边框，并提供明确、克制的选中标识；不能仅依赖颜色。界面中的生效状态不等于持久化成功，保存失败仍须保留统一反馈。 |
| Selected + Hover | Selected 始终是主要状态，Hover 不得覆盖或削弱它；不能让悬停项与实际选中项看起来同时被选中。                                                        |
| Focus-visible    | 独立于 Hover 和 Selected，提供清晰的键盘焦点提示；焦点不代表选中，也不能为了视觉收敛而削弱键盘可访问性。                                           |

### 深浅色一致性

统一交互语义和视觉层级，不强制两种主题使用相同的 HEX、透明度或亮度差值。深浅色都应呈现 Default → Hover → Selected 的强调层级，其中 Hover 弱于 Selected。

层级应综合背景、边框与选中标识判断，不能机械比较单个 CSS 属性。必须考虑实际底色的明度差异，不能套用同一组 alpha 数值就假定观感一致；文字可读性始终需要保留。

### 选中标识与品牌色

FFF Start 正式品牌色为 `#C94E4E`、`#863030`、`#461B1B`。普通单选控件默认采用中性色，不要求每个选中项使用品牌红。品牌色是产品层面的强调资源，应按具体场景克制使用；禁止为强化 Selected 而叠加红色背景、红色边框、红色文字与红色图标。

文字型互斥选项复用 ToggleGroup 单选与 `.appearance-segments`：选中块、边界和可访问单选状态共同表达选择，不放对勾、图标或隐藏占位。当前主题、导航宽度、搜索宽度、背景模式四组共用 40px 高的样式，三选一与二选一均自动等分并占满同一列。

壁纸卡片保留图片叠加式圆形选中标识，优先复用 [SelectionCheck](src/components/selection-check.tsx)，不为类似图片场景反复创建独立 Check 实现。

统一的是选中语义与基础组件，不是对勾尺寸、位置和背景。视觉标识应配合控件原有的可访问选中语义，不能用装饰图标替代状态表达。

选中项不能成为突兀的大块灰色卡片，Hover 不能比 Selected 更突出。不通过增加阴影、发光、渐变或额外动画弥补状态层级问题，也不为了视觉统一牺牲文字可读性。

### CSS 实现与审查约束

- 使用明确的语义状态样式，使 Default、Hover、Selected 和 Selected + Hover 的优先级清晰；Focus-visible 保持独立且可辨识。
- 优先复用组件已有的选中语义，例如 Radix ToggleGroup 的 `data-state='on'` 及其可访问状态，不增加重复且可能失同步的状态属性。
- 检查 Tailwind／shadcn 默认 `hover:bg-accent` 与局部 Selected 样式的组合，明确处理未选中 Hover 和 Selected + Hover，避免覆盖实际选择。
- 在合适的组件作用域内表达完整状态规则，不通过不断追加高优先级 CSS 覆盖修补层级。
- 深浅色分别检查最终计算颜色及实际底色上的组合效果，同时检查键盘焦点和选中标识；不能只检查变量或透明度数值。
- 动效沿用 [MOTION.md](MOTION.md)，主题作用域沿用 [THEMING.md](THEMING.md)，不为状态强调另建动画机制。

### 当前参考实现

- [theme-picker.tsx](src/components/theme-picker.tsx)、[layout-picker.tsx](src/components/layout-picker.tsx)：文字分段的单选语义、有效值校验及严格居中；主题分段各自保留 Circle Reveal 定位标识。
- [selection-check.tsx](src/components/selection-check.tsx)：共用选中图标；[background-picker.tsx](src/components/background-picker.tsx) 展示壁纸卡片及二选一背景模式用法。
- [styles.css](src/styles.css)：`.appearance-segments` 的等分尺寸、深浅色 Hover／Selected／Focus-visible 规则，仅作用于明确采用该类的控件。

外观文字分段共用上述样式，不为每个设置复制 CSS。其他类型的单选控件不必照搬；局部 Hover、Selected 百分比不是全站固定标准，新增控件应按实际主题、底色和内容验证上述层级。

默认背景为墨黑纯色，不提供内置壁纸。背景分段可浏览上传空状态而不改变实际纯色，上传后自动应用；删除当前壁纸恢复记住的纯色。具体兼容与资源规则见 [BACKGROUNDS.md](BACKGROUNDS.md)。

### 壁纸效果控件

「外观 → 背景 → 壁纸」中的遮罩强度和模糊程度不是单选控件，使用项目 shadcn/ui 官方 `Slider`、`Label` 和 ghost `Button`：不自定义轨道、Thumb、Hover 或 Focus-visible 样式，不新增卡片或装饰。遮罩范围 0–80%、默认 50%，模糊范围 0–20px、默认 0；「恢复原图」设置为 0%／0px。效果只对实际生效的有效壁纸显示，纯色背景不受影响，效果值不改变壁纸选择或图片存储。

## 滚动区域与滚动条

后续新增需要显示滚动条的应用内滚动区域，默认复用 [ScrollArea / ScrollBar](src/components/scroll-area.tsx)。组件通过现有 shadcn CLI 引入，基于已有 `radix-ui`；来源为 [shadcn Scroll Area](https://ui.shadcn.com/docs/components/radix/scroll-area)，许可沿用仓库的 SHADCN-LICENSE，不新增依赖或滚轮惯性系统。

- **统一外观**：透明轨道、无箭头、6px 圆角中性滑块（10px 交互区域减去两侧各 2px 内边距）。普通、悬停、拖动色集中在 `styles.css` 的 `--scrollbar-*` 语义变量中，跟随深浅主题；不加分割线、阴影、发光或额外动画。高对比度模式使用系统色。
- **显示规则**：默认 `type="auto"`，只有真实溢出时显示；不要求悬停才发现滚动条。轨道与视口四周保留 8px 间距，横向轨道使用相同规则。
- **布局规则**：使用有界高度与 `min-height: 0`；Root 负责裁剪，Viewport 是唯一滚动容器，不在内外再叠加 `overflow: auto`。滑块覆盖在视口边缘，内容应在滚动条一侧预留至少 18px（轨道 10px＋边距 8px），出现或消失时不得挤动内容、遮挡按钮或改变岛屿边界。
- **原生交互**：保留滚轮、触控板、触屏、键盘及拖动滑块行为，不用 transform 或自定义惯性模拟内容滚动。Viewport 默认可聚焦，必要时提供区域名称；焦点提示不能为了视觉简化而移除。
- **引用方式**：Root 的 `className` 用于布局约束；通过 `viewportProps` 将内容 padding、可访问名称、scroll 事件或 ref 传给实际 Viewport，不把 Root 当作 `scrollTop` 的读写目标。默认已有纵向 ScrollBar；横向时复用 ScrollBar 的 orientation 能力，不创建独立皮肤。
- **代码审查**：新滚动区域检查溢出／不溢出、两种主题、键盘与拖动，以及滚动条显示时的内容边界。禁止通过全局通配符隐藏或替换所有原生滚动条。

当前外观设置左列已接入。首页分类、网站列表和书签树继续保留 `nav-scroll` 隐藏滚动条与边缘渐隐方案；这属于明确例外，不因统一规范而改动。搜索建议依赖 cmdk 高度测量和键盘滚入视野，现有原生定制方案暂时保留。网站管理拖拽列表及其他历史容器在相关功能维护时按实际测量、焦点和拖拽需求适配，不进行全站盲目包裹；原生回退应继续保持可滚动，不能只隐藏滑块。

## 历史实现记录

组件实验已快进合并到 `main`（`8f15607`）；本轮继续在 `main` 增量完善搜索岛。历史检查结论保留在下文。
Web 与 WXT 仍共用 `StartPage`、主题和核心逻辑。

## 初轮检查结论（2a1986b）

已检查两个应用入口、共享页面组合、全部组件文件、主题变量、模拟数据、偏好与搜索逻辑，并在浏览器中对照 2560×1440 页面和移动端抽屉。
已有组件与功能的对应关系合适；主要偏差来自应用层组合：

- 默认 Sidebar 贴边、占据页面宽度，壁纸只覆盖右侧；中央区域相对剩余画布居中。
- 顶部有多余的「常用网站」标题，缺少分类标签；网站与书签共用滚动容器。
- InputGroup 本来就只有一层描边，但默认 36px 高，更接近普通表单控件；欢迎语字重较重。
- 外观入口独立放在右下角，侧栏底部显示模式切换，与当前底部设置入口的目标不同。

## 本轮组合与定制

| 页面功能         | 实际复用组件                              | 调整                                                                |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| 固定悬浮导航岛   | Sidebar 的 floating 变体、SidebarMenu     | 使用内置 8px 留边、圆角和边框；保留布局占位，中央区域在剩余画布居中 |
| 手机导航         | Sidebar 内置 Sheet、SidebarTrigger        | 保留焦点约束、关闭后返回焦点及断点处理                              |
| 常用网站分类     | Tabs / List / Trigger / Content           | 官方默认变体定制为圆角标签，沿用已有分类与键盘切换逻辑              |
| 两个独立滚动区域 | ResizablePanelGroup / Panel / Handle      | 默认网站 60%／书签 40%；拖动或方向键调节高度，每个区域用原生滚动    |
| 书签文件夹       | Collapsible、SidebarMenuSub               | 保留独立展开状态与真实链接                                          |
| 单层搜索岛       | InputGroup / Input / Button               | 宽 540px、输入区高 60px；与 Command 组合成一个向下展开的实体容器    |
| 搜索引擎         | Command / Group / Item、InputGroupButton  | 引擎列表复用同一展开容器，保留焦点返回、真实搜索与网址跳转          |
| 底部设置入口     | SidebarFooter、SidebarMenuButton、Popover | 只打开原有背景选项，未开发完整设置中心                              |
| 背景选项         | ToggleGroup / Item、AspectRatio、Button   | 保留本地图片、纯色和原有偏好保存                                    |
| 分隔线与辅助入口 | Separator、Button                         | 修正底部分隔线因宽度与外边距叠加而越界的问题                        |

布局由应用层组合：壁纸保持全屏；导航岛复用 Sidebar 自带的桌面占位，欢迎语与搜索岛在剩余画布中水平居中；移动端抽屉不占位。
这些规则集中在 `styles.css`，沿用 shadcn 的语义色与圆角变量，补充导航宽度、搜索宽高和阴影变量；没有重写菜单、弹层、抽屉或分隔条的交互。

欢迎语暂定「欢迎回来。」。导航字标 15px、主列表与书签条目 14px、分类与分区标签 13px，保留原有行高与整体密度；书签子项通过较低对比度与文件夹区分。
`Ctrl/Cmd + K` 聚焦功能保留，只移除界面上的提示。

保留旧 `sidebarMode` 偏好字段以兼容现有存储，但本轮界面不读取或修改它，桌面侧栏固定展开。
分类、文件夹与分区高度只在当前页面内维护，不增加持久化系统。

## 预览区标题与说明

首页预览和导航岛预览共用 `.preview-title`／`.preview-description`：标题统一为 h2、正常文字色、小字号及标题字重；下方说明统一为辅助文字色、小字号及说明字重，居中并允许窄屏换行。标题到画面、画面到说明各留 12px，标题和说明不参与导航岛剩余高度伸缩。区域和首页预览图像通过唯一 ID 关联标题及说明。

| 位置       | 标题       | 下方说明                                |
| ---------- | ---------- | --------------------------------------- |
| 外观       | 首页预览   | 外观实时同步 · 不可操作                 |
| 网站与分类 | 导航岛预览 | 可切换分类 · 其他入口仅展示             |
| 书签       | 导航岛预览 | 可切换分类、展开文件夹 · 其他入口仅展示 |

说明按现有交互能力呈现，不另建预览模式状态。首页保持 16:9 只读画布，导航岛保持实际宽度及有限交互；两者不统一尺寸或重挂载。浏览器书签提示中的「Web 版」指运行环境，避免与设置页的预览区域混称。

## 内容管理导航岛预览

网站 Logo 统一通过 `WebsiteIcon` 呈现：默认 Lucide、单色品牌 SVG 与上传 PNG 共用现有尺寸槽位；数据选择在网站编辑表单内，详情见 [CONTENT-MANAGEMENT.md](CONTENT-MANAGEMENT.md#网站图标)。图标候选复用中性选中状态、可见对勾和独立焦点，不给网站行增加底板或额外动画。

「网站与分类」复用 `SettingsTabs` 的固定侧栏，左侧 35% 管理、右侧 65% 预览；窄窗口上下排列。两个管理面板分别使用共享 `ScrollArea`，分类与网站排序的 `layoutScroll` 挂在实际 Viewport 上，不再嵌套列表滚动条。分类管理左侧提供手柄及键盘排序，右侧预览同步保存后的顺序。

`resource-sidebar.tsx` 的 `NavigationIslandPreview` 使用首页同一 `ResourceNavigation`，以普通文档流外框承载，不复制导航岛 JSX，也不嵌套首页应用。实际宽度继承 `--navigation-width` 并扣除既有两侧外边距；预览不横向拉伸，面板 ID 与首页隔离。

内部 `previewMode` 允许分类选择、原生内部滚动和局部分区调整；分类选择与左侧网站管理共用一个临时分类 ID，右侧选择会进入网站管理。所有内容直接来自统一偏好，不保存预览副本。为检查新建分类，管理预览也显示空分类；首页仍隐藏空分类。

默认管理预览不写入分类排序、分区比例或书签展开偏好。网站、书签、字标及底部设置呈现为无导航目标的展示元素，不触发外部链接或再次进入设置。书签按当前保存的展开状态展示；管理预览不提供书签编辑。书签管理页面可选传入 `onBookmarkFolder`，复用同一文件夹展开交互与 v2 展开状态并联动左侧添加位置，链接仍安全禁用。管理树通过 `renderActions` 添加按钮，按钮与文件夹触发器为兄弟元素，不能嵌套交互控件。书签行使用现有 Button 的 icon-sm 上／下按钮及 DropdownMenu（移动到、编辑、删除）；排序按钮支持 ↑／↓，操作期间禁用写入口并保持同一节点的键盘焦点。管理树可选 `renderRow` 仅装饰行头，交由 `BookmarkDragTree` 的 dnd kit 手柄、投放区及浮层处理拖放，不复制真实树 JSX；首页与预览不传此插槽。真实首页的原生链接与交互保持不变。

## 官方来源

组件通过项目固定的 shadcn CLI 4.21.5 生成，使用 `new-york`、Neutral 配置：

```sh
# 原实验：17 个组件和 use-mobile hook
pnpm --filter @fff/ui ui add sidebar input-group collapsible dropdown-menu popover toggle-group avatar aspect-ratio kbd --yes
# 前轮追加：Tabs 与 Resizable，共 19 个组件文件
pnpm --filter @fff/ui ui add tabs resizable --yes
# 搜索交互：Command 和其依赖 Dialog，共 21 个组件文件
pnpm --filter @fff/ui ui add command --yes
```

来源：<https://ui.shadcn.com/r/styles/new-york-v4/tabs.json>、<https://ui.shadcn.com/r/styles/new-york-v4/resizable.json>，其余同一官方 registry。
Resizable 使用 `react-resizable-panels` 4.14.5；其他组件继续使用既有 `radix-ui`。
许可原文见 `SHADCN-LICENSE`，来源为 <https://github.com/shadcn-ui/ui/blob/main/LICENSE.md>。

既有 Sidebar 的移动端标签、焦点返回、断点关闭抽屉与 Skeleton purity 适配保留。旧悬停布局适配未用于本轮固定侧栏。
CLI 源码仅按项目格式化；Fast Refresh 精确允许官方的 variants 与 `useSidebar` 导出。

## 搜索岛交互原型

- `InputGroup` 保留外观与唯一外边框，顶部输入行固定，只有下方 `CommandList` 改变高度并滚动。
- 结果按在线搜索建议（模拟）、常用网站、书签排序；空分组隐藏。本地匹配和模拟建议集中在 `@fff/core/search`，复用现有网站与书签数据。
- 继续使用现有 InputGroupInput，并补全 combobox 的 ARIA 关系。Command 使用 `shouldFilter={false}` 与 `CommandGroup forceMount`：由核心模块筛选结果，避免组件自动首选；方向键选择和自动滚入视野仍由 cmdk 负责。
- `asChild` 组合为列表和结果设置稳定 ID。列表使用无额外 DOM 的组件子节点，以兼容当前 cmdk 的 list sizer 组合方式。
- 默认聚焦不展开；编辑非空文字才展开。没有选中项时回车执行原搜索或网址跳转；选中后执行对应结果。Esc 保留输入，编辑或方向键可再次展开。
- 使用 cmdk 1.1.1 的 `--cmdk-list-height` 做 180ms 高度过渡，无缩放、弹簧和首次加载动画，不增加 Motion。结果区上限为 24rem，并随小屏剩余高度缩小；减少动态效果偏好下关闭过渡。
- 收起时保留上一组内容完成过渡，立即用 `aria-hidden` 与 `inert` 排除隐藏结果的交互。输入和结果始终属于同一实体。

以上为初版原型记录；本轮第二阶段已替换模拟建议，真实请求与边界见 SEARCH.md。Dialog 为 CLI 生成的 CommandDialog 依赖，首页使用行内 Command，不打开弹窗。

## 留待后续

网站图标仍为原有 Lucide 占位，不是网站专属图标资产；完整设置中心与图库保持待定。

## 精细化第一阶段

- 搜索建议与引擎选择共用既有 `CommandList`，互斥展示；保持同一实体边框、540px 宽度与原有 180ms 高度过渡。
- 引擎列表复用 Command 的方向键选择、滚入视野与 pointer 选择；启用及排序由偏好中的 `enabledEngineIds` 管理，界面暂不提供管理入口。引擎图标现统一使用 Simple Icons 的本地单色 SVG，来源与 CC0 许可见 assets/ATTRIBUTION.md。
- 选中引擎后保留输入并恢复建议，空输入则收起；列表退出后输入保留焦点，外部点击关闭且不抢回焦点。
- 输入焦点只轻微改变原边框颜色；保留按钮的键盘焦点提示，未处理 Dark Reader 干预。
- 欢迎语留在原位置，仅根据非空输入切换透明度，没有初始入场动画。
- 字标改为本地 Vampiro One Regular 的 Start、颜色 #A93F3F；字体及原始 OFL 许可在 assets/fonts，品牌行高保持不变。

## 精细化第二阶段

- 在线请求由 `use-online-suggestions` 管理，结果进入同一 Command 分组，不新增浮动面板或加载装饰。响应插入时使用稳定 item ID 保持选择并滚入视野。
- 核心模块只做名称／URL 匹配、排序与展示层去重，不匹配文件夹名；底层收藏不变。
- 失焦和岛外点击收起且保留输入，重新聚焦／点击输入框恢复；输入焦点、面板模式、内容与展开状态分别维护。
- 取消、地址过滤、三引擎接口、Web 同源转接与扩展权限详见 SEARCH.md。原有高度过渡和细滚动条保持。

## 搜索操作与图标统一

- CommandItem 结果通过 asChild 使用真实 `a href`；点击沿用浏览器默认行为，不再绑定导航 onSelect，避免重复跳转。输入框 Enter 仍执行主动选择；聚焦到链接本身后 Enter 交给原生链接。
- 表单提交只处理原输入；清空按钮复用 InputGroupButton 与 Lucide X，始终预留位置，避免输入宽度跳动。
- 顶部引擎入口复用 Tooltip、InputGroupButton；顶部及列表共用 SearchEngineIcon，使用 Simple Icons 11.15.0 的原始 path 与 currentColor。无新增运行依赖。
- 首页画布通过 data-type-to-search 与显式 data-search-background 区域启用鼠标点击后保留原生输入焦点；只收起面板，不等待键盘事件补字符。其他控件、弹层、修饰键鼠标操作和触屏保留默认行为。组合输入的按键在到达 cmdk 前停止传播，不取消输入法默认动作。
- 移除 SidebarProvider 的 Ctrl/Cmd+B 全局监听，不引入折叠行为。测量、高度过渡、在线建议请求及本地算法沿用原实现。

## 导航岛状态完善

Tabs／TabsTrigger 继续提供分类外观及键盘交互；CategoryTabs 补充指针排序和边缘自动滚动，没有拖拽库依赖。Resizable 保留像素最小高度，仅保存用户操作后的比例。Collapsible 文件夹整行按钮结构与树形引导线保留，按 ID 恢复展开状态。useScrollEdges 与导航局部 mask 隐藏原生滚动条并表达溢出，不改搜索结果滚动条。详见 NAVIGATION.md。

## 设置中心第一阶段

底部设置入口改为首页／设置切换，不再打开原来的背景 Popover。设置导航复用 SidebarGroup、SidebarMenu、SidebarMenuButton；外观子页使用 Tabs；移动端沿用 Sidebar 的 Sheet、SidebarTrigger；原背景选择的 ToggleGroup、AspectRatio 与偏好保存保持可用，入口移到「外观 → 壁纸」。

参考 Motion 的 [Modal: Shared Layout](https://motion.dev/examples/react-modal-shared-layout) 公开演示的连续形态变化。新增固定版本 `motion@14.3.0`，仅使用 `motion/mini`。这里没有复制付费示例源码，也没有将首页和设置做成两个分别淡入的外框：`PrimaryIsland` 始终保留同一个外壳，测量首页锚点和设置目标区域，用现有 600ms 与结构曲线过渡实际位置及宽高，避免缩放搜索文字或卸载原生输入框。中断时从当前几何继续；窗口大小变化时重新对齐，减少动态效果偏好下立即到达目标。外壳几何测量与局部布局 CSS 属于本应用独有的组合需求。

首页导航和 SearchBox 保持挂载；隐藏内容立即设为 inert。设置期间只暂停首页搜索激活与快捷键，返回并完成转场后恢复原输入焦点及文本。组合输入期间请求切换会延后到 compositionend，测试只验证事件与 DOM 保留，不能代替 Zen 中真实输入法验证。分类、网站、书签动画及原有算法未改动；移动抽屉临时选中分类提升到 ResourceLayout 保存，避免抽屉关闭时丢失。

左岛内容以整体 18px 位移切换；设置栏目仅执行内部 140ms 淡入淡出，外壳不动。首次加载不执行设置转场。壁纸在设置状态轻微压暗至 94%，无模糊或模态遮罩。主题、布局、真实首页预览、内容管理、常规设置仍是预留结构，不新增管理业务与持久化字段。

## 设置中心第二阶段

二级导航统一移动到右岛标题下，外观包含主题／布局／壁纸，网站与分类包含分类管理／网站管理。复用 Tabs 并组合移动胶囊与轻微内容过渡；没有增加右侧纵向导航。网站与分类管理已实现，数据兼容、组件来源与功能范围见 CONTENT-MANAGEMENT.md。新增官方 Select，其他表单及确认界面复用已有 Dialog、Input、Button；管理和 Motion Reorder 按需加载。第一阶段双岛几何与动画不变。

## AI 管理岛容器

搜索、设置和 AI 共用 `PrimaryIsland`，单一模式为 home／settings／ai，三个内容层持续挂载，不分别创建窗口或独立外框。AI 在导航右侧主区域居中，宽度上限 42rem，高度上限 48rem／85dvh，并保留视口边距；设置原有铺满右侧的几何不变。页头与输入区保留，正文复用 ScrollArea 及长网址换行约束。AI 使用普通 region，不使用 Dialog、遮罩或焦点圈定；窄屏资源导航抽屉仍只负责导航。

所有切换走统一入口，组合输入延后、快速切换最后目标生效、隐藏层 inert；完成转场后才激活目标及恢复焦点。关闭 AI 复用原有清理，返回搜索；原生书签执行期间，返回与设置切换均不能绕过退出保护。内部采用简洁标题栏、ScrollArea 消息流和固定 InputGroupTextarea；操作预览嵌入助手消息，确认后就地更新且终态不能重复执行。API 配置通过标题栏切换岛内局部视图，保存后返回对话，配置不进入消息。本地历史独立持久化，关闭后归档只读；活跃会话仅在需要指代或补充时发送限长类型／待补充意图摘要，不上传历史消息流。消息区近底部 48px 内跟随，上翻后保持位置并提供「查看最新」；输入框约两行起步且限制高度，原生输入滚动不另造皮肤。详见 [AI.md](AI.md)，动效以 [MOTION.md](MOTION.md) 为准。

## AI 多步骤预览卡片

沿用 AI 消息流和现有轻边框卡片，内部有序列出 2–5 步及依赖，长网址继续完整换行，正文仍只在 ScrollArea 内滚动。多步骤结果在执行前显示「尚未执行」、整体确认及取消，与原有单步计划 kind 和执行入口分离。执行期间逐项显示状态与时间，失败立即停止并保留实际结果；完成后移除执行按钮。历史恢复仅显示摘要，不恢复任何执行能力；不新增动效或独立窗口。具体边界见 [AI.md](AI.md)。

## 只读 Plan 草案

沿用 AI 消息流的轻边框卡片、语义色和 ScrollArea。普通讨论不显示操作确认区域；草案显示版本、当前／历史状态、只读标识、步骤与缺失信息。新草案永不显示执行按钮。头部紧凑模式入口保留旧操作方式，不调整 PrimaryIsland 的定位或形变，不新增动效。
