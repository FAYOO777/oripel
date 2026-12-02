# 主题系统：第一阶段

正式产品为 Firefox／Zen 与 Chrome／Chromium 新标签页扩展，Web 仅作 Vite 开发预览及自动化测试。下文保留的 PWA 启动、缓存说明与用例属于历史实现，不再安排 PWA 发布或安装验收；当前范围见 [开发路线](../../docs/ROADMAP.md)。

支持 `dark / light / system`，默认 `dark`。缺失或无效的模式也回退深色；旧用户不会因系统是浅色而自动换肤。现有字标 `--brand`（默认黑白主题跟随 `--foreground`）、字体、几何尺寸、壁纸选择与动画参数不变。

## 数据与应用范围

- `Preferences.themeMode` 是现有 `oripel:preferences:v2` 中的一个顶层字段，继续使用 `schemaVersion: 2`。不另设主题存储键，不修改 v1 备份或迁移算法。
- 通过现有 `usePreferences` 保存；保存失败仍应用本页内存选择，并由共用未保存提示告知用户，恢复写入后可重试。
- 跨标签页沿用现有 storage 同步，系统配色改变只改变解析后的外观，不将 `system` 改写为 `dark / light`。
- 系统跟随的是浏览器提供的 `(prefers-color-scheme: dark)`，浏览器自身的配色覆盖也会影响该值。

`packages/core/src/theme.ts` 维护模式解析及启动环境；`src/lib/theme.ts` 的 `applyDocumentTheme` 是启动和运行期共用的 DOM 应用函数。`StartPage` 只挂载一份 `useTheme`，使用 layout effect 在绘制前同步主题，跟随系统时注册、清理 MediaQueryList 监听器。

主题统一设置在 `document.documentElement`：`.dark` 驱动 Tailwind dark 变体，`data-theme` 标识解析结果，`data-theme-mode` 标识用户选择，`color-scheme` 同步原生控件。`color-scheme` 与 `theme-color` 元数据由同一函数维护，避免静态深色元数据覆盖浅色选择。

## 首次加载与 CSP

Web/PWA 和 WXT 使用同一个 `tooling/theme-bootstrap.ts` 插件，生成内容指纹命名的 `theme-init-*.js`。这是位于 head 前部、无 async/defer 的外部经典脚本，先读 v2，只有 v2 不存在时才读 v1；JSON、存储异常或无效模式按深色降级。启动脚本只读取偏好，不写入、迁移或删除数据。随后现有偏好 store 负责原有的校验、迁移与数据保护。

经典脚本在 React 模块执行前设置根节点主题及初始背景，避免已保存浅色时先渲染深色首页。脚本与运行期复用相同的解析和 DOM 函数；序列化的函数必须自包含，不可悄悄加入运行时 import、外部闭包或网络请求。对应阻断主模块的浏览器用例可检查这个约束。

脚本单独生成是为了兼容 Firefox MV3 的自身资源 CSP；没有内联脚本、eval 或新增扩展权限。根目录 Vite 开发依赖复用工作区已有的同版本 catalog，仅用于共享插件的类型与构建工具声明，不增加运行时主题库。

保留的 Web Workbox 预缓存包含这个带指纹的 JS；离线刷新依然能读取已保存模式。历史安装态 PWA 的操作系统启动画面仍由静态 manifest 的深色 `background_color / theme_color` 决定，不能由浏览器内的每个用户偏好重写；这与文档内部的错误主题闪屏是不同层次。iPhone PWA 启动画面不再作为正式验收事项，共享主题启动插件继续保留。

## 配色与预览

Oripel 默认使用墨黑纯色背景，不提供内置壁纸；用户可自行上传和管理个人壁纸。背景选择与深浅主题独立，升级保留个人图片与记住的纯色。

`src/styles.css` 保留原有深色数值，浅色使用同一组 shadcn 语义变量：background、foreground、card、popover、input、border、muted、accent、sidebar 等。新增控件优先使用这些变量，不在组件里分支硬编码深浅颜色。Portal 挂到 body 时也继承 html 的主题，无需复制一份类名或偏好状态。

默认黑白主题下 `--brand` 跟随 `--foreground`（浅色深黑、深色纯白），其余彩色主题使用各自的 `--brand`。`--canvas-foreground` 表示画布欢迎语前景：壁纸按文字所在区域的实际背景自动选择黑／白字及对应阴影，纯色由画布依据背景亮度选择黑／白；它不是设置面板的 foreground。背景管理与存储边界见 [BACKGROUNDS.md](BACKGROUNDS.md)。主题切换不改变用户壁纸与画布预设，不能为了浅色模式擅自替换背景。

实时预览继续复用首页呈现，直接继承文档主题，不嵌套另一个应用或主题 store。更改模式仅更新配色，不重挂载预览、重置分类／书签／引擎，不重新发起在线建议或导航请求，不改 1600×900 画布、16:9 缩放与 35%／65% 分栏。

壁纸遮罩强度与模糊是背景偏好：遮罩范围 0–80%、默认 50%，模糊范围 0–20px、默认 0；遮罩颜色使用集中维护的 `--wallpaper-overlay-rgb`：深色为黑色压暗，浅色为白色提亮；欢迎语按局部合成背景亮度选择黑／白文字，阴影使用 `--greeting-dark-text-shadow`／`--greeting-light-text-shadow`；`--wallpaper-foreground`、`--wallpaper-text-shadow` 仅作首次采样失败或无场景时的主题兜底。主题（含跟随系统）只改变遮罩颜色，文字重新判断对比度；沿用已有 Circle Reveal，不增加颜色补间。强度与模糊只作用于壁纸层，纯色背景和前景 UI 不受影响。调整效果只更新背景图层样式，不触发背景交叉过渡，也不改变实时预览的几何。

## UI 字体与字重

字体家族、文字角色、字号、行高、字重及复用规则统一见 [字体与排版规范](TYPOGRAPHY.md)。该文档是排版约定的唯一来源；本页负责主题与配色，不重复维护排版参数。

**当前实现状态**：排版 v1 第一轮已建立共享文字角色，body 默认 400；基础操作组件显式为 500、弹层标题为 600，输入与占位文字使用 input 角色。Geist／Noto Sans SC、本地变量字重、font-synthesis 与 Start 字标保持。部分设置、管理、预览和 AI 页面仍使用旧字号／行高；设置与 AI 内保留有限标题字重兼容，具体范围及未完成项统一见 [第一轮落地记录](TYPOGRAPHY.md#第一轮落地记录2026-11-07)。自动化验证不等同全站符合或实机验收。字体来源与许可继续见 [资源来源](src/assets/ATTRIBUTION.md)。

## 控件与动效

「个性化」分组提供并列「主题与布局」「名称与图标」「欢迎语」入口。主题与布局保留主题、布局宽度、背景／壁纸的连续单列；欢迎语页复用 GreetingPicker，集中提供显隐、每日／自定义文案、昵称、时段问候、生日与元旦，不新增二级 Tabs。三页均仅控件列滚动，右侧共用同一个稳定的 HomePreview 实例，保持顶部对齐的 16:9 画布，宽屏分栏使用 [组件规范](COMPONENTS.md#设置宽屏空间分配2026-11-17) 中的用途参数；窄窗口沿用预览在上、控件独立滚动的布局。主题、两组布局宽度与背景模式复用 shadcn ToggleGroup 单选及 `.appearance-segments`：统一 40px 高、占满同一内容宽度，按选项数量等分，只有文字且不保留图标占位。重复点击不允许清空选择。

单选控件的状态层级、深浅色一致性、品牌色及 SelectionCheck 使用规则统一见 [COMPONENTS.md「单选控件交互状态」](COMPONENTS.md#单选控件交互状态)。主题选择器是参考实现，其局部颜色参数不作为其他控件的固定标准。

两组预览各自位于其控制面板之外，管理组的共享与区域强调规则见 [COMPONENTS.md](COMPONENTS.md#内容管理导航岛预览)。同组稳定、跨组及搜索／数据页边界交接的共同合同见 [MOTION.md](MOTION.md#同级内容接替的统一实现)。首页共享预览以共享网格轨道对齐标题行及内容区，不搬移 DOM、不复制预览或偏好 store。个性化三页互切只交接标题和控件，预览的 DOM、分类／书签及内部滚动、背景呈现保持。跨出个性化时，预览跟随当前面板淡出；返回个性化时跟随目标面板淡入，复用面板动画的时长、曲线和起始时间，中断从当前透明度继续；隐藏后仍保留实例。reduced-motion 下即时切换。预览继续使用 `consumeAccent: false`，不消费点缀机会。

一级设置栏目沿用 `useContentSwitch` 的稳定面板 ID 注册；外观内部不再执行子页切换，主题更新不重挂载控件或预览。每个主题分段保留独立的 `data-theme-option`，作为扩散起点。用户主动选择不同主题且有效配色发生变化时，从对应主题选项中心执行 400ms Circle Reveal：使用原生 View Transitions API 保存完整旧主题、完整新主题两张快照，新快照以圆形裁剪逐步显示；禁止对背景、文字做颜色插值或默认 cross-fade。扩散期间用 `data-theme-reveal` 暂停既有的边框与控件短颜色过渡，确保快照为最终配色；双岛形变仍沿用原有 600ms。首次加载、reduced-motion、不支持 View Transitions API、系统主题变化和跨标签页更新都直接应用最终主题，不播放 Circle Reveal。快速连续选择时跳过当前扩散，待其结束后按最后一次选择重新开始，不排队多个旧动画。非 View Transition 回退仍使用现有 `--motion-theme: 240ms` 边框过渡。无需通配符颜色动画、壁纸滤镜、布局补间或额外分层。其他动效规则见 [MOTION.md](MOTION.md)。

## 验证与边界

普通主题边框过渡的清理计时复用 `src/lib/motion.ts` 的 `parseMotionDuration`，同时支持 `ms` 和生产压缩后的 `s`，不改变 `--motion-theme` 的原有时长；240ms／`.24s` 均在 290ms 后清理临时样式（含原有 50ms 收尾缓冲）。连续变化会重置清理期限，reduced-motion 的零时长不启动此过渡。`tests/theme.spec.ts` 的 `theme border timing` 用例定向覆盖单位等价、连续系统变化、跨标签同步及 reduced-motion。

`tests/theme.spec.ts` 覆盖默认深色原有配色、三模式及实时系统变化、刷新／新标签页／跨标签同步、原始收藏和未知字段保留、保存失败恢复、预览身份与几何保持、无额外请求、浅色输入／搜索／Portal 浮层、快速切换和 reduced-motion。

阻断 React 主模块的用例验证保存的浅色、跟随系统、v1、旧数据、损坏 JSON 和 SecurityError 的启动结果，确认初始化脚本不改写存储。生产 PWA 离线以及实际安装 Firefox 扩展的主题读取同时复用 `tests/referrer-policy.spec.ts` 的隔离运行环境验证，不触碰真实用户数据。

```sh
pnpm exec playwright test tests/theme.spec.ts --browser=chromium --workers=1
pnpm exec playwright test tests/theme.spec.ts --browser=firefox --workers=1
pnpm test:motion
pnpm check
pnpm build
```

自动化覆盖浏览器提供的系统配色信号，不等同于 Firefox Nightly／Zen／Chrome／Chromium 扩展中的系统配色与图形输出验收。此前搁置的 Zen 分类文字收尾清晰度问题继续搁置。

名称、页面 favicon 和导航字标的独立覆盖、上传规则及资源引用统一见 [名称与图标](IDENTITY.md)。内部 appearance 标识保留，显示名称为「主题与布局」。
