# 主题系统：第一阶段

正式产品为 Firefox／Zen 与 Chrome／Chromium 新标签页扩展，Web 仅作 Vite 开发预览及自动化测试。下文保留的 PWA 启动、缓存说明与用例属于历史实现，不再安排 PWA 发布或安装验收；当前范围见 [开发路线](../../docs/ROADMAP.md)。

支持 `dark / light / system`，默认 `dark`。缺失或无效的模式也回退深色；旧用户不会因系统是浅色而自动换肤。现有字标 `--brand: #A93F3F`、字体、几何尺寸、壁纸选择与动画参数不变。

## 数据与应用范围

- `Preferences.themeMode` 是现有 `fff-start:preferences:v2` 中的一个顶层字段，继续使用 `schemaVersion: 2`。不另设主题存储键，不修改 v1 备份或迁移算法。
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

FFF Start 默认使用墨黑纯色背景，不提供内置壁纸；用户可自行上传和管理个人壁纸。背景选择与深浅主题独立，升级保留个人图片与记住的纯色。

`src/styles.css` 保留原有深色数值，浅色使用同一组 shadcn 语义变量：background、foreground、card、popover、input、border、muted、accent、sidebar 等。新增控件优先使用这些变量，不在组件里分支硬编码深浅颜色。Portal 挂到 body 时也继承 html 的主题，无需复制一份类名或偏好状态。

`--brand` 独立于模式，始终为 `#A93F3F`。`--canvas-foreground` 表示画布欢迎语前景：壁纸按文字所在区域的实际背景自动选择黑／白字及对应阴影，纯色由画布依据背景亮度选择黑／白；它不是设置面板的 foreground。背景管理与存储边界见 [BACKGROUNDS.md](BACKGROUNDS.md)。主题切换不改变用户壁纸与画布预设，不能为了浅色模式擅自替换背景。

实时预览继续复用首页呈现，直接继承文档主题，不嵌套另一个应用或主题 store。更改模式仅更新配色，不重挂载预览、重置分类／书签／引擎，不重新发起在线建议或导航请求，不改 1600×900 画布、16:9 缩放与 35%／65% 分栏。

壁纸遮罩强度与模糊是背景偏好：遮罩范围 0–80%、默认 50%，模糊范围 0–20px、默认 0；遮罩颜色使用集中维护的 `--wallpaper-overlay-rgb`：深色为黑色压暗，浅色为白色提亮；欢迎语按局部合成背景亮度选择黑／白文字，阴影使用 `--greeting-dark-text-shadow`／`--greeting-light-text-shadow`；`--wallpaper-foreground`、`--wallpaper-text-shadow` 仅作首次采样失败或无场景时的主题兜底。主题（含跟随系统）只改变遮罩颜色，文字重新判断对比度；沿用已有 Circle Reveal，不增加颜色补间。强度与模糊只作用于壁纸层，纯色背景和前景 UI 不受影响。调整效果只更新背景图层样式，不触发背景交叉过渡，也不改变实时预览的几何。

## UI 字体与字重

共享 `src/styles.css` 的 `--font-sans` 使用 **Geist → Noto Sans SC → sans-serif**，英文、数字优先 Geist，中文回退 Noto Sans SC。Web、PWA、Firefox 扩展、Portal 和真实首页预览共用该样式，不按平台另配字体。Start 字标仍独立使用 Vampiro One 400，原有尺寸与光学偏移不变。

`--ui-font-weight-body` 为 500（正文、按钮、网站名称和分类）；`--ui-font-weight-title` 为 600（页面及分节标题、对话框标题）；`--ui-font-weight-description` 为 400（低对比度辅助段落、辅助文字及对话框说明）。已有 `font-medium / font-semibold / font-normal` 对应 500 / 600 / 400，新增呈现优先复用这些语义，不逐个组件覆盖字重。画布欢迎语使用正文权重，不套用标题权重。根节点 `font-synthesis: none` 禁止浏览器合成粗体或斜体，两套 UI 字体均为真实 100–900 变量字重，不改变字号、行高、间距或动效。

字体 WOFF2 全部随应用打包，无运行时字体 CDN。Noto Sans SC 保留 Google Fonts v41 的完整 101 个 `unicode-range` 分片，而不是仅截取当前界面的汉字，支持用户自定义文字；浏览器按实际文字下载所需分片。Geist 使用官方 v1.8.1 变量字体。两者均保留 SIL OFL 1.1 许可，详见 [资源来源](src/assets/ATTRIBUTION.md) 及 `src/assets/fonts/SOURCES.json` 中的逐文件来源、体积和 SHA-256。PWA 预缓存包括 WOFF2，保证离线时也可显示未访问过的中文分片；完整分片会占用相应离线缓存空间。超出字体自身字符集的罕见字或其他文字仍交由系统回退，不承诺所有 Unicode 字符都内置。

`tests/typography.spec.ts` 是单 worker Chromium 定向检查：实际渲染字体、中英文混排、500／600／400、Logo 不变、预览继承、长名称截断与本地字体请求，截图和测量写入 `.output/typography/`。字体在不同系统、DPR 和 Zen 下的最终栅格化仍需实机视觉验收；不通过字体修改处理已搁置的 Zen 动画收尾问题。

## 控件与动效

外观页左侧为主题、布局、背景的连续单列，仅此列滚动；右侧保留顶部对齐的 16:9 实时首页预览及 35%／65% 分栏，不再提供外观二级 Tabs。主题、两组布局宽度与背景模式复用 shadcn ToggleGroup 单选及 `.appearance-segments`：统一 40px 高、占满同一内容宽度，按选项数量等分，只有文字且不保留图标占位。重复点击不允许清空选择。

单选控件的状态层级、深浅色一致性、品牌色及 SelectionCheck 使用规则统一见 [COMPONENTS.md「单选控件交互状态」](COMPONENTS.md#单选控件交互状态)。主题选择器是参考实现，其局部颜色参数不作为其他控件的固定标准。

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
