# 组件拆解台

用于共同查看 Oripel 当前视觉与交互，以及探索视觉候选。候选仍待用户体验，不是正式皮肤或产品设置；实验参数不构成全项目设计规范。入口与演示资源只在 `apps/web` 的独立 Vite 配置中使用，没有扩展菜单。

## Untitled UI 按钮参考（2026-11-12）

直接入口：[Untitled UI 按钮参考](http://127.0.0.1:5187/component-lab.html#untitled-button-reference)。页面第一组独立对照使用同一个正式 Button 的 `outline / sm`，文案均为「上传图标」，保持项目的 500 字重、82×32px、8px 圆角、内边距、底色和文字色；两者共用禁用开关，点击仅更新局部内存反馈。已有按钮厚度对照和风格实验保持原样。首载等待产品实例就绪后仍尊重合法区域锚点，不再把直接入口滚回页首。

依据保存的 [按钮源码](https://github.com/untitleduico/react/blob/main/components/base/buttons/button.tsx) 与 [主题源码](https://github.com/untitleduico/react/blob/main/styles/theme.css) 适配 Secondary：主题色 1px 内轮廓绘制在 `inset 0 0 0 1px rgb(0 0 0 / 18%)` 之前，其后是底部 `inset 0 -2px 0 rgb(0 0 0 / 5%)`，再加 `0 1px 2px rgb(0 0 0 / 5%)` 外阴影。轮廓按上游 `ring-primary → border-primary → neutral-300/700` 使用浅色 `#d4d4d4`／深色 `#404040`，黑色阴影数值不随主题加强。

适配保留共享 Button 的1px实体边框占位但将其透明化；静态、不可交互的伪元素跨到原边框盒绘制三层内轮廓／阴影，避免改变尺寸、内边距或形成额外实体边框。外阴影只写入 Tailwind 普通 `--tw-shadow` 层，不修改独立焦点环。没有迁移上游的字体、600字重、配色、React Aria、Primary 专用渐隐亮边或100ms时序；`bg-primary` 在上游表示表面色，不能映射成本项目的主按钮色。悬停和按住沿用共享行为，不新增凹陷、位移、缩放；禁用保留共享交互及透明度，参考边缘仍在。reduced-motion 取消参考按钮的共享短过渡。

来源为 `.output/untitled-button-study-20261111/` 的研究及快照，不宣称固定了上游提交。按钮 SHA-256：`9125b94dd75d4043e08140233f536a116909b8f589322a69fdd799c34ee912f0`；主题 SHA-256：`52241a7d0d28f7022b59f11006d5f4b6b38e8173ef1ef2d81fb62cde520e344c`。实质性样式片段版权为 Copyright (c) 2025 Untitled UI，[MIT 许可全文](../apps/web/src/component-lab/untitled-ui.LICENSE) 随实验保留，CSS 含对应来源与版权说明；专用拆解台构建另输出完整 `untitled-ui.LICENSE.txt`，避免压缩器去掉注释后丢失许可。只引用开源仓库内容，不涉及付费资源。

这是边缘与阴影的局部参考，尚未采纳为正式规范，不是官网完整按钮复刻。样式仅匹配 `#untitled-button-reference .lab-untitled-trial`，沿用既有 bootstrap 和构建排除机制，不进入正式 Web／扩展入口。本轮截图与定向验证记录保存在 `.output/untitled-button-experiment-20261112/`，官网既有测量来自前述研究记录，不计为本轮浏览器自测。

## 按钮厚度对照（2026-11-11）

页面的「按钮厚度对照」（`#button-depth`）独立比较两个「上传图标」。基线直接使用正式共享 Button 的 `outline / sm`，与名称与图标设置中的现有上传入口一致，不带图标。试验仍用同一个 Button，只通过该样本专属 CSS 调整边缘明暗、极轻下沿阴影及按压反馈；没有改底色、文字、尺寸、圆角或共享焦点圈。禁用开关同时作用于两者，点击只更新本地计数。

参考 Craft 的近表面细边缘，默认只保留很轻的浮起感，悬停略加强、按下改为内阴影，无位移或缩放。深浅主题分别处理边缘亮暗；候选只覆盖 Tailwind 的普通阴影层，保留键盘焦点层，reduced-motion 下取消该样本过渡。既有大范围候选完整保留，不用作本次基线。这是局部体验实验，尚未采纳为正式规范。

## Oripel 风格实验（2026-11-11）

入口顶部的「风格实验」保留当前基线，并排展示 A「棱面」与 B「软屿」。三列使用同一个样本组件、相同尺寸与演示状态，普通文字继续使用 Geist／Noto Sans SC 的既有文字角色；导航字标用 Vampiro One 英文 Oripel，未引入字体或品牌资产。原有组件盘点及当前样本全部保留。

设计取舍：

| 候选     | 核心设计                                                                                                                      | 深色基础色                                                                       | 浅色基础色                                                                       | 代价与适用性                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A · 棱面 | 石墨表面、细亮边、14px 岛体与 7px 控件轮廓；输入和 Select 嵌入表面；列表选中用侧边标记与背景，分段用下边缘和勾选              | 画布 `#1c1e22`、面板 `#292b30`、文字 `#f0eef0`、主操作 `#e3a19e`、选中 `#4b3b43` | 画布 `#e9eaec`、面板 `#f6f6f7`、文字 `#27282d`、主操作 `#913b40`、选中 `#e9d8db` | 信息密集、工具感清楚；融入式输入的边界较弱，需要标签与焦点提示共同支撑                     |
| B · 软屿 | 蓝灰／瓷白表面、24px 岛体与 12px 控件；浮层 20px 外轮廓包裹 12px 内选项；双层内缘、轻微底边与按压阴影；列表选中完整描边和勾选 | 画布 `#1b2532`、面板 `#303f51`、文字 `#ecf1f8`、主操作 `#e6a8b3`、选中 `#465c7b` | 画布 `#e5eaf0`、面板 `#f5f8fb`、文字 `#28313d`、主操作 `#8d3d50`、选中 `#d6e2f2` | 更有个人辨识度，按钮与岛体有轻微触感；大型设置面板的厚度更明显，需通过实际使用判断是否过重 |

这些是自主设计的试验值，未按参考图猜测像素或宣称复刻。A 借鉴 [Raycast 主题的表面分层](https://manual.raycast.com/themes)及[设置面板](https://manual.raycast.com/settings)；B 借鉴 [Craft 侧栏和菜单的内外轮廓](https://www.craft.do/blog/craft-update-3-4-2)及[颜色面板](https://www.craft.do/blog/craft-update-3-6-0)。本地官方截图与来源保留在 `.output/raycast-craft-study-20261111/` 和 `.output/design-references-20261110/`。没有采用外部代码、资产或依赖。

本轮设计判断更推荐 B：轮廓、选中、按钮和浮层形成了更容易记住的共同特征，细小厚度带来活泼感，仍沿用安静的文字与布局。A 作为更克制、更偏效率的对照保留。选择哪套以及是否进入正式产品仍待用户体验决定。

操作方式：

- 页首统一切换深浅主题和可用宽度；「复原全部演示」重新加载隔离页面。小样和大型组合也各有局部复原按钮。
- 三列中的名称、网址、搜索外观输入、分类、开关、列表选中和操作反馈同步；浮层独立操作。「展开浮层对照」同时显示同内容的真实 Popover，方便看边缘与内部留白。窄空间按列堆叠，不缩放组件；iframe 高度按内容测量并统一，无额外内层页面滚动条。
- 小样的搜索行复用 SearchSurface／SearchInputRow／InputGroup，提交仅给出拦截反馈；固定三行用于比较网站、书签与搜索结果的视觉关系，不在小样另写检索规则。下方真实产品提供完整检索、引擎选择、树展开与管理操作。
- 「岛与容器」的当前／A／B 切换作用于同一个真实 StartPage 的文档属性，不刷新或重挂载。输入、选择、书签展开和设置栏目得以保留，视口不变，也不新增候选切换转场。原有搜索／设置／AI 结构形变仍走正式逻辑。

隔离方式：继续使用同一个 `component-lab.html`、bootstrap 与 Vite 演示服务。三个小样各有独立文档，候选 CSS 仅匹配根节点 `data-lab-style="facet|soft"`，变量和样式自然覆盖该文档 body 下的 Radix Portal；当前基线及拆解台外壳不匹配。完整产品仅变更自己的根属性，共享组件源码没有改动。每个文档依然先安装内存存储、数据库命名和网络／导航边界，不读取真实数据；样本状态消息仅接受同源、已登记 iframe，并校验字段。

已覆盖搜索与三类岛体、主要／次要／ghost／图标／危险／禁用按钮、普通和搜索输入与错误、分段／开关／Select、三类列表、菜单／Popover／Tooltip／Dialog；键盘焦点、Escape 与返回焦点沿用 Radix；组合输入将焦点统一放在外框，避免内部 textarea 重复描边。候选 reduced-motion 下移除局部浮层动效；短反馈仅响应操作，不循环。设计使用实色表面，复杂背景下也不依赖透明混色保证可读性。

限制：不是组件全状态矩阵或全产品换肤完成度承诺；历史内部结构、缩略预览、移动抽屉与辅助控件仍按产品本身组织。基线忠实保留，包括已有可读性／reduced-motion 偏差。真实 IME、Zen／Nightly 文字输出、真实扩展内视觉与 KubuntuStation 安装未由自动化代替。本轮证据位于 `.output/oripel-style-20261111/`，正式扩展包不提供这些候选。

## 启动与体验

在 `/root/fff-start` 运行：

```sh
pnpm --filter @oripel/web dev:lab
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

盘点以 `StartPage` 的静态引用（含 lazy import 与 `@oripel/ui` 别名）为起点，再检查导出是否实际被调用；仅模块可达不等于界面可见。此次完整引用图保存在本轮 `.output/component-lab-20261110/inventory.json`。页面按视觉单元组织，以下是源码与样本的对应关系。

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
- Button secondary 和 xs / lg / icon-xs / icon-lg 没有当前产品调用；secondary 单独标为库存，其余不强造产品场景。link 实际用于 AI 岛的「前往 AI 设置」入口。
- AspectRatio、Provider、布局分组、输入包装、Portal、分组标签、隐藏描述等没有独立的视觉单元，通过上述组合体现，不列空样本。

## 隔离与正式构建

`bootstrap.ts` 在动态加载任何产品模块之前，用新 Map 替换当前文档的 localStorage / sessionStorage，不读取原生 getter。每个文档各有一份演示状态，刷新重置。书签通过已有 Provider 注入；内存来源采用 `kind: extension` 的能力契约以启用正式写入入口，所有方法均为内存模拟，不接触浏览器 API；AI 通过已有 service / history 参数注入。

专用 Vite 插件只在拆解台中将 SearchBox 的两处导航改成演示事件，将共享数据库名改为每个文档独有的 `oripel-component-lab-<UUID>`。bootstrap 拒绝打开其他数据库。原组件源码及业务规则没有复制或拆分。数据库只存演示图像，pagehide 尝试删除；浏览器崩溃或数据库连接未及时关闭可能留下带上述前缀的演示库，绝不清理真实 `oripel` 库。

捕获链接点击／中键点击并禁用链接的外部上下文菜单，禁用 window.open，fetch 拒绝外部 origin，开发响应 CSP 额外限制图片、连接和表单目标；不启用建议转发、PWA 注册或主题预读插件。搜索导航转换有源代码形态检查，源组件变化时应更新隔离规则和测试。

正常 Web 与扩展配置不导入本入口。共享 CSS 的 `@source not` 排除演示 JSX，避免调试专属工具类进入正式产物；专用配置仅在拆解台中移除该排除。扩展无新增菜单、权限或演示数据。

## 验证与扩展样本

在启动拆解台和独立普通预览（`pnpm --filter @oripel/web dev --host 127.0.0.1 --port 5188`）后，分批单 worker 运行：

```sh
pnpm exec playwright test --config tests/configs/playwright.lab.config.ts --project chromium
pnpm exec playwright test --config tests/configs/playwright.lab.config.ts --project firefox
```

测试覆盖代表性输入、选择、真实弹层 Portal／焦点／Escape、保存失败与重试、拖动分类／分区、书签展开与单条编辑、AI 确认、深浅主题、实际窄宽度、reduced-motion、原生 Storage 哨兵未变、外部请求拦截与正式首页入口。实际运行结果和失败记录以本轮证据报告为准，不能将此测试意图当作通过证明。

添加样本：在 `src/component-lab/page.tsx` 选择现有分类，使用 `Sample` 说明中文名、实际位置及来源，直接导入真实组件；依赖状态时先使用已有注入通道。新状态应有可操作触发方式，同时更新本表及页面覆盖说明。若新增服务、存储或导航路径，先扩充隔离和代表性测试。不要把演示入口导出到 `@oripel/ui` 的产品入口。

字体、主题、动效、滚动区域继续引用 [TYPOGRAPHY](../packages/ui/TYPOGRAPHY.md)、[THEMING](../packages/ui/THEMING.md)、[MOTION](../packages/ui/MOTION.md)、[COMPONENTS](../packages/ui/COMPONENTS.md)，不维护第二套参数。现状包括旧字号类、规范品牌色与 `--brand` 的差异；另实测移动导航的 Sidebar 将 SheetContent 的 `data-slot` 覆写为 `sidebar`，绕开了现有按 `sheet-content` 匹配的时长和 reduced-motion 规则：移动导航仍有默认进入动画，而直接 Sheet 样本正确响应减少动效。本任务记录这个既有偏差，不修改产品组件。

首版未固定陈列所有懒加载文字／读取中间态；AI 的处理中状态可通过发送请求稳定观察并取消。未逐项陈列真实权限拒绝、网络失败、所有多步骤计划、历史异常／跨标签冲突与备份异常。未替代真实 IME、Zen/Nightly、真实扩展书签／AI 和用户体验验收。

分类方式参考 [shadcn 组件目录](https://ui.shadcn.com/docs/components)，弹层键盘与焦点约束参照 [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog)。未复制外部实现或引入新运行库，仅声明 Web 对工作区已有 core 与 Lucide 的直接引用。
