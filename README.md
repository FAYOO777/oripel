# FFF Start

FFF Start 是一个**本地优先的浏览器新标签页扩展（Extension-only）**，主要支持 Firefox／Zen 与 Chrome／Chromium，正式发布目标为 Firefox 扩展包和 Chromium 扩展包。

独立 Web/PWA 不再作为正式产品维护或发布。`apps/web` 继续提供 Vite 开发预览，用于 UI 调试、组件开发和自动化测试，与扩展共用页面和核心逻辑；保留现有应用、依赖和工具链。

默认由 Codex 独立完成规划、实现、验证、审查、本地提交和体验包交付；用户负责产品方向与实际体验验收。OpenCode 仅在用户明确要求时参与。具体开发方式、单一写入者及验证约定见 [开发规范](AGENTS.md#开发方式)。

开发重点是搜索岛、内容管理、扩展实机体验和 DeepSeek AI 助手。[开发路线](docs/ROADMAP.md) 记录各阶段的交付目标。[AI 助手](packages/ui/AI.md) 记录当前能力、数据范围和确认规则。扩展可分别构建 Firefox 与 Chromium 包，Chromium 本机体验包有独立的交付和更新流程。

## 工作区入口

| 要找什么                           | 从哪里开始                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 产品进度、暂缓事项和 AI 分阶段目标 | [开发路线](docs/ROADMAP.md)                                                                                                                                                    |
| UI 组件、样式和动效                | [组件与布局](packages/ui/COMPONENTS.md)、[主题](packages/ui/THEMING.md)、[排版](packages/ui/TYPOGRAPHY.md)、[动效](packages/ui/MOTION.md)、[组件拆解台](docs/COMPONENT_LAB.md) |
| Chrome 体验包、校验和安装          | [Chrome 体验交付](docs/PREVIEW_DELIVERY.md)                                                                                                                                    |
| 测试与桌面验收                     | [扩展 E2E](docs/EXTENSION_E2E.md)、[Scout 桌面](docs/SCOUT_DESKTOP.md)                                                                                                         |

Forge 本机的 `.output/INDEX.md` 汇总当前工作相关的包、报告和截图。每个体验批次以 `.output/deliveries/<UTC时间>-<提交短ID>/delivery.json` 为准，按提交和校验值识别。新的任务证据集中放在一个以任务命名的 `.output/` 子目录，便于回查时找到同一批日志、截图和报告。根目录的 `playwright*.config.ts` 是现有专项测试入口。

## 当前能力

继续基于实际引入的 shadcn/ui 组件增量开发；组件来源和适配记录见 `packages/ui/COMPONENTS.md`。

主要动效已按操作层级统一，当前动画清单、适用范围、设置内容接替规则和验证边界见 [动效与交互约定](packages/ui/MOTION.md)。`pnpm test:motion` 可串行执行 Chromium／Firefox 的可复用动效回归。

默认深色主题和墨黑纯色背景，左侧放置固定悬浮导航岛；「欢迎回来。」与单层搜索岛在剩余画布中水平居中。
「设置中心 → 主题与布局 → 主题」支持深色、浅色、跟随系统，即时生效并保存到现有 v2 偏好；旧数据默认深色。首页、预览和浮层共用语义配色，启动与系统跟随机制见 [主题系统](packages/ui/THEMING.md)。

「名称与图标」支持分别覆盖标签页名称、页面 favicon 与导航岛顶部文字，沿用本地偏好及备份通道；上传规则、默认品牌兼容及预览边界见 [名称与图标](packages/ui/IDENTITY.md)。
搜索岛桌面宽 540px，窄屏自适应。导航岛包含圆角分类标签、独立滚动的网站与书签区域、可调整高度的分隔条及底部设置入口；默认分区比例为 60%／40%。
分类只显示非空具体分类，可直接拖动排序，没有「全部」汇总；每次进入选择排序后的首个非空分类。分类顺序、网站自定义顺序、手动分区比例和书签文件夹展开状态共用既有偏好持久化。导航隐藏原生滚动条，以真实溢出驱动边缘渐隐；实现及管理功能边界见 `packages/ui/NAVIGATION.md`。
桌面侧栏固定展开；小于 768px 时保留导航抽屉。
Google、Bing、DuckDuckGo 搜索可真实提交，也能识别完整 HTTP(S) 网址及不带协议的域名。
本地搜索结果第二行展示简化网址，保留路径、端口及查询参数；仅去掉协议、开头的 www. 等展示冗余，实际链接保持原值。自动在线建议在请求前过滤地址型输入，包括 htt 前缀、疑似 IPv4 首段、域名和 IPv6；具体规则与局限见 `packages/ui/SEARCH.md`。
搜索默认聚焦，也可按 `Ctrl/Cmd + K` 返回搜索。输入非空文字后欢迎语淡出，匹配建议向下展开；在线建议跟随当前引擎真实请求，网站和书签立即匹配现有数据。顶部为单色引擎 Logo 与下拉箭头，点击后在同一搜索岛内切换引擎；列表保留名称与选中标记。
右侧提交箭头始终处理原输入；输入框直接回车按原输入搜索或访问网址，方向键选中结果后回车执行该结果。结果项为原生链接：普通点击／Enter 当前页打开，Ctrl/Cmd+点击与中键沿用浏览器的新标签页行为，右键保留链接菜单。Esc 或点击岛外收起建议但保留文字，再次点击／聚焦输入框恢复；非空输入时提供清空按钮，清空后自动收起并保持输入焦点。桌面鼠标点击无交互壁纸时只收起建议，保留搜索框原生焦点，可继续英文／组合输入；不再通过全局按键补字符。其他控件、弹层和触屏沿用默认焦点行为。三种引擎的在线建议均在去重后按返回顺序最多显示 5 条，本地网站和书签不受此限制。侧栏底部“设置”的主题与布局页可选择预设或自定义纯色，也可上传和管理个人壁纸；不提供内置壁纸。

## 环境

- Node.js 24（初始化环境为 24.22.0，见 `.node-version`）
- pnpm 10.34.7（由根 `package.json` 的 `packageManager` 固定）
- 开发 VM：FFF-Dev，局域网 IP：10.200.10.41

所有包均为私有 workspace，不发布到 npm。依赖使用精确版本和 `pnpm-lock.yaml`；共同依赖通过 pnpm catalog 统一。
使用 Vite 7 稳定分支，以及满足当前 ESLint 工具链兼容范围的 TypeScript 5.9；不启用 React Compiler 或实验构建选项。

## 目录与职责

```text
apps/
  web/
    public/                    # 开发预览资源、许可及历史 PWA 图标
    src/main.tsx               # Vite 开发预览挂载入口
    index.html
    vite.config.ts             # React、Tailwind、局域网预览及保留的历史 PWA 配置
    suggestion-relay.ts        # 仅本地 dev/preview 的固定建议服务转接
  extension/
    src/entrypoints/newtab/     # 正式扩展的 WXT 新标签页入口
    src/bookmarks.ts           # 浏览器原生书签适配器
    wxt.config.ts              # 扩展 manifest、权限及构建配置
packages/
  ui/
    src/start-page.tsx          # 两端共用的页面组合
    src/components/            # shadcn 组件源码及资源导航、搜索、背景组合
    src/assets/                # 本地背景、品牌字体及许可
    src/styles.css             # Tailwind 4、Neutral 主题与应用布局变量
    src/lib/utils.ts           # cn() 类名合并工具
    components.json            # shadcn 组件生成目标
    COMPONENTS.md              # 官方组件来源与最小适配记录
  core/
    src/defaults.ts            # 两端共用的默认值
    src/navigation.ts          # 内置网站及旧书签测试夹具
    src/bookmarks.ts           # 原生书签数据、操作校验及移动规则
    src/search.ts              # 网址识别、本地匹配排序与去重
    src/online-suggestions.ts  # 引擎接口、地址请求门禁与响应校验
    src/preferences.ts         # 界面偏好类型与校验
    src/preferences-storage.ts # v2 版本隔离、v1 迁移和安全写入
    src/storage.ts             # Dexie 数据库定义
eslint.config.mjs
prettier.config.mjs
tsconfig.base.json
pnpm-workspace.yaml
pnpm-lock.yaml
playwright.config.ts
tests/start-page.spec.ts
```

各 workspace 有独立的 `package.json` 和 `tsconfig.json`。两个应用也有 `components.json`，将 shadcn 通用组件指向 `@fff/ui`。
共享包直接导出 TypeScript 源码，由入口应用构建，不增加共享包的打包步骤。

`apps/extension` 是正式产品入口，负责浏览器权限及原生书签 API；`packages/ui` 和 `packages/core` 继续维护共享展示、功能与本地数据规则。`apps/web` 只承担开发和测试，不建设第二套产品或独立后端。Web 回归可验证共享行为，扩展权限、原生书签及跨域请求仍需在实际扩展中验证；Web 和扩展按来源隔离存储，不自动互通或迁移数据。

## 安装与开发

在 `/root/fff-start` 执行：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

开发浏览器访问 <http://10.200.10.41:5173>，用于共享页面的 UI 调试和组件开发，不是独立 Web 产品入口。
Vite 仅绑定 VM 的局域网 IP，端口固定为 5173；端口被占用时直接报错。
不配置公网部署、端口转发或防火墙规则。VM 地址变化时调整 `apps/web/vite.config.ts`。

## 检查与构建

```sh
pnpm check                  # 所有 workspace 类型检查、ESLint、Prettier
pnpm test:e2e --workers=1   # Chromium 中的共享页面交互回归测试
pnpm build:web              # 开发／测试用 Web 类型检查及静态构建
pnpm build:extension        # WXT 类型生成、类型检查及 Firefox MV3 构建
pnpm build                  # 依次构建 Web 测试产物和 Firefox 扩展
pnpm format                 # 格式化源码
```

真实扩展冒烟使用 `pnpm test:e2e:extension:chromium`、`pnpm test:e2e:extension:firefox` 或串行双端 `pnpm test:e2e:extension`。它们自动构建扩展，在 Xvfb 中使用隔离 Profile 加载实际 MV3 产物，并验证新标签页、基础交互、2–5 步 AI 计划预览／取消零写入与重启存储；完整业务与多步骤执行回归使用 `pnpm test:e2e:extension:full`。环境、证据及验证边界见 [真实扩展 E2E](docs/EXTENSION_E2E.md)。这些测试不启动 Web 服务。

首次运行已有 Web 浏览器测试前执行 `pnpm exec playwright install --with-deps chromium firefox`。原有测试使用 headless shell；新增链接与输入交互测试使用完整 Chromium 通道，验证原生后台标签页与组合输入。导航专项的 Firefox 回归运行 `pnpm exec playwright test --config playwright.navigation.config.ts --workers=1`，两浏览器分批执行。
默认配置复用已运行的局域网开发服务器；没有服务时会自动启动。测试使用全新浏览器上下文和隔离存储；副本补丁必须使用独立 loopback 服务，不用正式预览检验。在线请求使用测试专用的可控响应，验证延迟、失败、取消及乱序，实际服务结果单独记录于 `packages/ui/SEARCH.md`。
搜索和网址跳转测试拦截目标请求，检查导航地址与参数，不依赖外部站点的网络可用性。
Referrer 隐私专项 `tests/referrer-policy.spec.ts` 则启动本机接收端，检查浏览器实际发送的 HTTP 请求头，包含无策略对照、三种引擎、原生链接及新标签页，并保留历史 PWA 离线缓存入口的回归。先执行 `pnpm build` 生成 Web 测试产物和 Firefox 扩展，再运行浏览器测试；Firefox 专项还会在隔离配置中临时安装扩展，通过 Firefox 调试协议操作真正的 `moz-extension://` 页面，不需要系统安装 Firefox，也不接触用户浏览器配置。历史 PWA 用例保留不代表恢复 PWA 发布目标。
测试覆盖悬浮岛边距与全屏壁纸、中央定位、分类键盘导航、分区调整与独立滚动，以及文件夹、三种搜索引擎、网址跳转、本地偏好、移动抽屉和窄屏布局；搜索专项覆盖默认不展开、按需展开、Esc、快速编辑、显式选择与结果滚动。

Web 测试产物为 `apps/web/dist/`。构建后执行 `pnpm preview`，可在 <http://10.200.10.41:4173> 检查构建后的页面；该目录不作为独立 Web/PWA 产品发布。

Firefox 扩展产物为 `apps/extension/.output/firefox-mv3/`。
在 Firefox 打开 `about:debugging#/runtime/this-firefox`，选择“临时载入附加组件”，加载产物中的 `manifest.json`，再打开新标签页。
临时加载会在浏览器重启后移除；这里没有签名、上传或发布步骤。

正式交付目标为 Firefox 和 Chromium 两种扩展包。根目录的 `build:extension` 和 `pnpm build` 构建 Firefox；Chromium 可通过 `pnpm --filter @fff/extension build:chromium` 单独构建到 `apps/extension/.output/chrome-mv3/`。已建立 [Chromium 体验打包和更新流程](docs/PREVIEW_DELIVERY.md)，商店发布流程待补齐。构建和实际扩展验收分别记录。

在安装了 Firefox 的开发环境中，可执行 `pnpm dev:extension` 使用 WXT 自动加载和热更新。
Web 开发预览不需要 VM 安装 Firefox。

## 历史 PWA 配置与开发用途

以下仅记录当前保留的实现与测试边界，PWA 安装、独立站点部署和移动端安装体验均不再是正式发布目标。可移除配置的候选清单见 [开发路线](docs/ROADMAP.md#pwa-专属配置候选清单)，本轮不删除配置、依赖、资源或回归用例。

仅 Web 构建启用 `vite-plugin-pwa`，生成 manifest、占位图标和 Service Worker。
只预缓存应用自身匹配规则的构建静态资源（包括品牌字体），清理过期预缓存；不缓存搜索结果或外部网站。
导航回退仅匹配 `/` 与 `/index.html`。更新沿用等待激活流程，关闭旧页面后新版本生效，不强制刷新。
开发模式关闭 Service Worker，避免干扰热更新。扩展不注册 Web Service Worker。

Web 开发预览与扩展的新标签页 HTML 均在脚本之前静态声明 `<meta name="referrer" content="no-referrer">`。此文档级策略禁止外部导航发送 Referer，覆盖原生链接、新标签页及 `window.location.assign()`，不依赖部署主机地址或服务器配置，也不改变目标 URL。扩展使用相同声明，无需增加权限；`moz-extension://` 本身与 HTTP 页面来源不同，测试分别验证两种运行环境。在线建议已有的请求策略保持不变。
已缓存的旧 PWA 页面需按既有 Service Worker 更新流程切换到新版本后才获得此策略；本次不强制激活或刷新旧页面。

局域网 HTTP 地址用于页面开发预览，不属于安全上下文。保留的 Service Worker 离线回归使用本机 `localhost` 构建预览；不再为 PWA 安装建设 HTTPS 或安排专门实机验收。

## 共享组件与存储

`packages/ui` 实际复用 shadcn/ui 的 Sidebar、Sheet、Tabs、Resizable、Collapsible、InputGroup、Command、Popover、ToggleGroup 等组件。底层使用官方组件依赖的 `radix-ui`，图标使用 Lucide。
菜单、抽屉、标签与分隔条沿用组件交互，搜索岛由 InputGroup 提供唯一实体边框，Command 处理分组、键盘选择和滚动；高度过渡复用 Command 的内容尺寸测量。`src/styles.css` 集中主题和必要的应用布局变量；不加载外部字体或 favicon。
按需添加组件：

```sh
pnpm --filter @fff/ui ui add button
```

组件保存在 `packages/ui/src/components/`，Web 与扩展都通过 `@fff/ui/components/...` 引用。

`@fff/core/storage` 导出 Dexie 实例 `db`，数据库名为 `fff-start`。逻辑版本 2 增加壁纸表，版本 3 保留所有既有表并增加 `websiteIcons` 图片 Blob 表；此版本与 localStorage 偏好 `schemaVersion: 2` 分别管理。具体兼容和限制见 [背景管理](packages/ui/BACKGROUNDS.md)及[网站图标](packages/ui/CONTENT-MANAGEMENT.md#网站图标)。
首次查询才打开数据库；当前页面不创建示例数据库数据，也不在启动时依赖数据库。
后续变更 schema 应新增版本迁移。IndexedDB 按浏览器和来源隔离，Web 与扩展不会自动同步数据。

搜索引擎、启用引擎顺序、在线建议开关和背景选择使用带版本号的 `localStorage` 键保存，读取时校验取值。旧侧边栏模式字段为兼容而保留，当前固定导航布局不读取或修改它。
当前存储键为 `fff-start:preferences:v2`，记录含 `schemaVersion: 2`。仅在 v2 不存在时迁移 `fff-start:preferences:v1`，完整复制原记录并保留 v1 原文作为兼容备份；此后只写入、同步 v2，旧页面继续写 v1 不会覆盖新版收藏。迁移不生成网站快照、不重排内容。缺失的偏好字段按原规则补默认值；根对象、导航、内容目录及分类／网站记录中的未知附加字段会保留。
无效 JSON、不完整的内容目录或不兼容的 `schemaVersion` 会阻止持久写入，保留原始数据，不用 v1 覆盖已有的 v2。可识别的数据仍可读取；读写异常时保留最近可读快照及当前标签页内修改，管理页沿用未保存提示。配额导致迁移失败时，下次启动或明确修改会重试 v2，始终不改写 v1。未来不兼容结构必须提升 `schemaVersion` 并增加迁移，不能只复用已有键。对应隔离存储及双浏览器测试见 `tests/preferences-storage.spec.ts`。
存储不可用时保留当前标签页内的状态；首页和设置中心共用持续可见的未保存提示，不自动消失、不弹出重复 Toast，重试真实写入成功后才清除。网站与分类现在可在设置中心管理，数据保存在同一偏好记录的 `navigation.catalog`；旧记录在首次内容编辑前仍读取内置数据，首次编辑时保留现有 ID、图标和排序，明确保存的空列表不会恢复成默认网站。扩展获可选授权后读取和管理浏览器原生书签，不复制到收藏目录；Web 开发预览显示仅扩展可用，测试夹具不作为运行时兜底。书签展开状态继续按 ID 保存。临时选中分类及网站滚动位置不持久化。
统一存储层维护 `saved`／`unsaved`／`unavailable` 状态，以及独立的读取、写入（含迁移）和数据保护错误，保留错误名称、来源键及必要信息；这些状态仅在内存中，不写入偏好记录。所有 `usePreferences` 更新自动参与反馈，包括引擎、在线建议、背景、导航和内容管理。写入失败时按偏好字段及 navigation 子字段保留待保存值；其他标签页更新会补入未改动的字段，不清空本页待保存值，也不把远端写入视为本页保存成功。同一字段冲突时保留本页待保存选择，之后明确重试或下一次成功保存按既有的最后保存规则处理；没有事务或目录内容的逐项冲突合并。详情和隔离测试见 `tests/preferences-feedback.spec.ts`。
分类顺序继续在首页拖动，网站顺序在设置中心拖动或通过手柄的方向键调整。跨标签页复用原有 storage 事件同步；同一记录的同时编辑以最后保存为准，没有云同步。详细数据约定与管理范围见 `packages/ui/CONTENT-MANAGEMENT.md`。
背景管理支持互斥的壁纸／纯色模式、自定义静态图片的上传保存、选择和删除；图片存 IndexedDB，模式、ID 和颜色存现有 v2 偏好。FFF Start 默认使用纯色背景，不提供内置壁纸。上传成功后自动应用，删除当前壁纸后恢复上次纯色；没有运行时远程图片请求。

数据管理第一阶段提供「常规 → 导出完整备份／检查备份文件」，保留只读导出和预检，覆盖恢复暂缓；原生书签不在备份范围内。格式、资源范围、安全限制及定向测试见 [数据备份](packages/ui/BACKUPS.md)。

## 实时建议的运行边界

Google、Bing、DuckDuckGo 各使用自己的建议服务。默认开启、250ms 防抖、4 秒超时，不显示加载提示；失败时只保留本地结果。地址、IP、localhost 及常见地址前缀跳过在线请求，不声称可以识别所有内部项目名。

现有接口实测未提供网页跨域许可。`pnpm dev` 与 `pnpm preview` 通过同源 `/__fff/suggestions/:engine?q=...` 转接，只允许三个固定 HTTPS 服务；无任意地址代理、请求日志、持久化或建议缓存。此转接仅用于开发和测试，不是产品后端。纯静态 `dist` 不包含此能力，接口缺失时在线建议静默降级；不再规划独立 Web 部署或等价线上转接服务。

扩展新标签页直接请求服务，当前 `host_permissions` 仅包含三个建议域名；常规权限为 `storage`，原生书签另用用户主动授予的可选 `bookmarks` 权限，没有历史、标签页或全站权限。由于会将普通搜索词发给当前引擎，Firefox 数据传输声明为 `searchTerms`。可通过已有偏好字段 `onlineSuggestions: false` 关闭，不提供设置界面。

接口实测、权限依据、实现文件和验证范围见 `packages/ui/SEARCH.md`。

## 现有设置与预览

宽屏下，个性化和内容管理分别按用途分配编辑区与预览区的宽度。编辑区独立纵向滚动，首页预览按可用宽高保持 16:9。窗口小于 1280px 时采用上下布局。布局规则见 [组件与布局](packages/ui/COMPONENTS.md)。

设置中心保留双岛布局及首页往返转场：左岛只负责一级导航，右岛标题下提供二级胶囊标签，内容区域独立滚动。「网站与分类」已支持分类和网站增删改、分类迁移、网站排序；非空分类删除前必须先迁移网站。管理代码首次进入时按需加载，首页、设置及本地搜索共用同一份内容数据。
个性化页面右侧为 16:9 只读桌面首页预览：复用实际壁纸、字标、网站条目、书签树和搜索输入行的展示组件，以及同一套设计变量和内容排序函数。主页面将当前偏好快照和分类传入预览，壁纸、收藏、引擎、分区比例及文件夹状态可即时同步（包含跨标签页更新及本页尚未保存的修改）。预览首次进入个性化时挂载，切换二级标签、设置页面和首页往返不会重新挂载；窄窗口改为预览在上、控制区在下，控制区独立滚动。
预览采用 1600×900 桌面展示画布整体等比缩小，不嵌套完整 StartPage、搜索控制器或第二套偏好存储；没有外部链接目标、搜索表单、自动聚焦或建议请求。`inert` 与指针隔离使预览保持只读。它展示外观及导航状态，搜索保持默认空态，不镜像临时搜索建议、列表滚动位置或手机抽屉；分区沿用首页的最小高度约束。几何对照、跨标签页同步、只读副作用和响应式回归见 `tests/appearance-preview.spec.ts`，已纳入 Chromium 和 Firefox 配置。
主题、布局、背景和书签管理沿用现有设置页面与存储体系。常规页面的数据管理目前仅提供完整备份导出与只读预检，不提供覆盖恢复；专项验证按相关测试配置运行。

## 后续开发

以 [开发路线](docs/ROADMAP.md) 为准，优先完善搜索岛、网站／分类及原生书签管理，并在 Firefox Nightly／Zen／Chromium 中实际加载扩展验收。书签编辑、背景上传和网站图标管理已有实现，后续在现有架构内完善细节。DeepSeek AI 管理助手已实现 API 接入、本地查询，以及用户确认后的网站／分类与单条原生书签执行。书签仅新增、编辑、移动和删除单条链接，不操作文件夹或批量整理。

保留备份导出与预检，暂缓覆盖恢复；上传 Logo 孤儿资源清理保留 P2，Slider 持久化频率优化保留 P3，实际出现卡顿再处理。Zen 分类文字收尾清晰度继续搁置。不新增独立 Web 产品、云同步、账号或后端服务。

### 组件拆解台

开发调试入口与覆盖清单见 [组件拆解台](docs/COMPONENT_LAB.md)。运行 `pnpm --filter @fff/web dev:lab`，访问 `http://127.0.0.1:5187/component-lab.html`；独立演示数据，不进入正式扩展。
