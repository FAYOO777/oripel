# 真实扩展 E2E

这些入口构建并加载正式 MV3 产物，在 Xvfb 有界面浏览器中串行运行；不启动 Web 开发服务，也不使用模拟浏览器 API 的 Web 页面。

```sh
pnpm test:e2e:extension:chromium
pnpm test:e2e:extension:firefox
pnpm test:e2e:extension             # Chromium 完成并退出后，再执行 Firefox
```

每次运行先进行只读环境预检，通过后才构建对应扩展。预检失败不会构建、创建运行锁、复制浏览器或启动图形环境。仅单独构建 Chromium 时使用 `pnpm --filter @oripel/extension build:chromium`，产物为 `apps/extension/.output/chrome-mv3/`；Firefox 沿用 `pnpm build:extension`。现有 `pnpm build` 的职责保持不变。

## 先选择验证路径

- **隔离自动化套件**：本文件的命令使用独立 Xvfb，面向可重复的扩展功能回归，不复用真实桌面。
- **Scout 桌面验收**：需要观察前台标签、浏览器地址栏焦点、原生界面或实际输入时，按 [Scout 桌面操作](SCOUT_DESKTOP.md) 使用 ForgeStation 上现有的 scout GNOME Wayland 会话和隔离浏览器配置，不依赖 Xvfb。

Xvfb 缺失只表示当前自动化路径不具备条件，不等于 Scout 不可用。不得将旧脚本的 `DISPLAY`、Xauthority 或 `xdotool` 操作直接套用到 Wayland 桌面；两条路径不自动互相回退，也不把一条路径的通过记成另一条路径的验收。业务任务不临时安装工具、创建用户、关闭沙箱或修改系统图形设置；需要补齐自动化依赖时作为明确的环境维护任务处理。

先运行只读预检（默认检查两端，也可指定单端）：

```sh
pnpm test:e2e:extension:check
pnpm test:e2e:extension:check chromium
pnpm test:e2e:extension:check firefox
```

输出包含所选用户、工具路径、缓存浏览器和所有检测到的缺项。退出码 0 表示静态前提检查通过，1 表示条件不足；不启动浏览器或桌面，也不代表浏览器启动、沙箱、图形授权或业务验收已通过。用户与工具名不再靠历史报告猜测。

## 环境与隔离

运行环境为 Linux、项目现有 Node/pnpm、所选端的 Playwright 缓存浏览器，以及 `Xvfb`、`xauth`、`xdotool`、`ldd`；原生弹层截图另用 Python 3 标准库及 libX11。root 降权另需 `setpriv`。预检检查工具可执行、账户、浏览器文件、浏览器共享库及 Python 加载 libX11，不自动下载浏览器或安装系统组件。第一阶段 FFF-Dev 的安装记录仅代表历史环境，不能推断当前 ForgeStation 已有这些依赖；无需 Selenium、geckodriver 或系统 Firefox。

普通用户直接使用当前账户。root 执行时，协调脚本默认通过 `setpriv` 将浏览器降权为现有 `scout` 用户；可通过 `FFF_E2E_BROWSER_USER` 显式指定另一个已有的非 root 用户。普通用户不能借此切换到其他账户。指定账户不存在、为 root 或配置为空时，预检明确失败，不尝试其他用户、不创建 `dev`、不回退为 root 或关闭沙箱。Chromium 显式开启 `chromiumSandbox`。

预检规则的定向检查：`node --test tooling/extension-e2e/preflight.test.mjs`。该测试使用注入的环境检查账户选择、缺项聚合及失败边界，不运行浏览器套件。

每个浏览器创建专用临时目录，复制当前缓存的浏览器二进制和未修改的扩展构建产物；这样非 root 浏览器无需访问 `/root`。Profile、HOME、缓存与 Xauthority 均独立，不使用真实用户目录。每次只保留一套浏览器运行，约需额外 1 GiB 临时空间。Xvfb 使用独立显示号和随机授权 Cookie，仅开放本机 Unix socket，不修改全局图形配置。

同一 checkout 用 `.output/e2e/.run-lock` 阻止重复启动。本轮的构建、浏览器启动、协议请求和流程均有超时，正常结束或测试失败后关闭浏览器、Xvfb 并清理临时目录。强制终止 Node、主机重启或进程崩溃可能留下锁和临时目录：先检查锁中 PID、进程归属及目录内容，再只清理本次创建的资源。不要批量停止浏览器或清理其他 Profile。

## 两端驱动

- Chromium：Playwright `launchPersistentContext`，加载真实 MV3 扩展，断言 Service Worker URL、Manifest 和原生 runtime 身份；通过 `chrome://newtab/` 验证浏览器的新标签页覆盖，界面操作使用 Playwright 定位器。每个阶段记录 Trace。
- Firefox：Playwright 启动现有缓存 Firefox；复用 WXT 已安装的 Mozilla `web-ext`，通过仅 loopback 可连接的 Firefox 调试协议临时安装未修改的扩展。先打开扩展内页面作为引导，再调用原生 `browser.tabs.create({active: true})`，不指定 URL；只在浏览器实际创建的新标签页上执行冒烟，核对其扩展 URL、runtime 与安装信息。直接导航 `about:newtab` 会得到内置页面，不能代表 Firefox 的新标签页覆盖入口。扩展页面不由 Playwright 的普通 Page API 控制，使用 RDP 检查真实 DOM，输入事件在页面内生成，按钮点击由 `xdotool` 在 Xvfb 中产生真实鼠标事件；页面截图由 Firefox screenshot actor 生成；浏览器授权提示属于独立原生弹层，使用 X11 截图保留实际画面。

Firefox 不使用 Chromium 的加载参数。临时扩展在浏览器退出时移除；重启阶段会再次临时安装同一产物，仅测试 Profile 设置 `keepStorageOnUninstall` 和 `keepUuidOnUninstall`，检查同一扩展来源的存储恢复。这不能代表签名安装的完整生命周期。Firefox 文字填入仍使用 DOM 输入事件，不能代替真实 IME、快捷键或用户实机验收。

实现复用现有 Playwright、`web-ext` 和项目已有的 RDP 方式，没有引入第二套浏览器测试依赖。`playwright*.config.ts`、Web 服务和已有回归保持独立。

## 快速冒烟范围

- 实际扩展加载、新标签页接管、MV3 身份；Chromium Service Worker 注册。
- 搜索聚焦、输入与清空；搜索、设置、AI 岛切换，搜索状态与组件实例保持。
- 常规设置、无 Key 时直接进入对话并禁止发送、从对话直达 AI 设置及返回时保留草稿。
- 真实 `storage.local` 写入／读取，UI 修改主题，刷新和关闭／重启浏览器后恢复。
- 模拟 DeepSeek Tool Call，分别展示 2、3、4、5 步计划，断言顺序、操作摘要、依赖和 `@step:sN` 引用。
- 当前多步骤草案有整体确认入口；快速冒烟只检查待确认呈现与取消，不点击执行。未确认时偏好及收藏目录字节保持不变。刷新及重启后的本地历史保持只读，没有历史计划执行入口。
- 单步预览仍有可用确认入口；取消后业务数据不变。快速冒烟不点击任何 AI 确认执行按钮。
- 采集真实页面异常与 Firefox 缓存启动错误；异常、空白页或错误来源都会令测试失败。

模型响应在扩展页面的 `fetch` 层模拟，不调用 DeepSeek。假 Key 通过原生 `storage.local` 写入全新 Profile，AI 设置的 Key 输入只验证基本交互；不读取任何真实 Key，不模拟 `browser/chrome`、权限 API 或后台历史消息。Firefox 首次发送时，通过仅测试 Profile 启用的浏览器 chrome 调试读取原生授权提示，严格核对扩展名称、认证信息类型和无额外权限，再用真实鼠标点击 Allow；保留授权提示截图与摘要。这只验证当前缓存构建的提示，不能覆盖签名安装或其他版本／语言。Chromium 拦截页面外部 HTTP 请求；Firefox 测试关闭在线建议并替换页面 fetch。测试不提交搜索、不打开外部站点。

快速冒烟中扩展可选书签权限保持未授予，断言与构建 Manifest 一致，不导入或改写原生书签。数据不变断言覆盖快速冒烟实际使用的网站／分类目录和偏好；原生书签的授权及读写专项见下方核心回归。

## 证据与结果

每次生成 `.output/e2e/<UTC批次>/<chromium|firefox>/`：

- `build.log`、`environment.log`、`actions.log`、实际 `manifest.json`。
- 首页、设置、无 Key AI、AI 设置、2–5 步计划、刷新历史、单步预览和重启截图；Firefox 另存 `authentication-consent.png/json` 原生授权证据。
- Chromium 的 `smoke-trace.zip`、`restart-trace.zip`，可用 `pnpm exec playwright show-trace <路径>` 查看。
- 失败时的 `failure.txt`、可获取的 `failure.png` 和 `failure-dom.txt`。
- 批次根目录的 `report.json`：HEAD、浏览器版本／UID、各项检查、错误及验证边界；非零退出码表示失败。

Firefox 没有能覆盖 RDP 交互的 Playwright Trace，因此不生成误导性的 Trace；使用原生截图、逐条操作日志和失败现场。所有 Profile 都在临时目录，不进入证据或 Git；`.output/` 已被忽略。

实际扩展行为与模拟模型响应在报告中分别标记。静态类型／lint／格式检查另行执行，不计作浏览器测试通过。

## 第一阶段验证边界

签名、正式扩展包安装、Chrome 品牌浏览器、Firefox ESR／Zen、可选权限提示与撤销、其他版本／语言的 Firefox 数据收集授权、真实 DeepSeek 网络与错误响应、真实 IME、完整功能矩阵尚未验证（多步骤写入现已纳入第七轮定向回归）。下一阶段可先补原生书签授权和存储跨标签场景，再分批扩展功能回归，继续保持单 worker。第一阶段当时不提供多步骤写入能力，当前执行范围见下文第七轮。

官方机制参考：[Playwright Chromium 扩展](https://playwright.dev/docs/chrome-extensions)、[Mozilla web-ext](https://extensionworkshop.com/documentation/develop/getting-started-with-web-ext/)、[原生 tabs.create 默认新标签页](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/create)、[Firefox 原生截图协议](https://github.com/mozilla-firefox/firefox/blob/main/devtools/shared/specs/screenshot.js)。

## 第二阶段：核心回归与快速冒烟

原有三个入口仍为快速冒烟，使用未修改的扩展 Manifest，验证安装身份、岛屿交互、2–5 步预览与取消零写入及基础重启恢复。第二阶段另提供串行核心回归入口；名称中的 full 表示本轮核心场景集合，不代表所有浏览器、所有功能和所有竞态已覆盖。

```sh
pnpm test:e2e:extension:full:chromium
pnpm test:e2e:extension:full:firefox
pnpm test:e2e:extension:full
```

完整回归复用同一构建、隔离 Profile、Xvfb、Playwright/web-ext 驱动，先执行快速冒烟，再测试：

- 网站 UI 新增、非法网址拒绝、名称/网址编辑、移动分类、删除和刷新恢复。
- 分类 UI 新建、改名、非空删除阻止、空分类首页隐藏、删除空分类、键盘排序及顺序持久化。
- 原生书签 API 创建专用树和链接，编辑、移动、删除单条链接；读取真实事件、原生结果和渲染树，刷新后核对。
- 同一 Profile 两个真实新标签页：交替创建分类、分类改名、网站增改删的即时同步；两个表单先同时准备、再按 A→B 顺序保存，核对两份修改都保留；刷新及浏览器重启检查目录字节一致，并复用冒烟中的原生存储和多步骤只读历史恢复检查。
- 模拟模型、真实业务接口的单步网站/分类及原生书签执行；预览不写、取消不写、重复确认仅一份对象、其他标签变更使计划过期。
- 新建、切换及删除历史会话、关闭岛屿再打开、刷新只读恢复、查询结果与新会话模型请求边界；新会话指代请求的类型摘要为空，旧目标不可执行。历史卡片没有可重复执行入口。多步骤预览安全检查复用快速冒烟，真实执行另见第七轮定向回归。

### 原生权限与功能测试的区别

Firefox 使用产品本身的「授权读取书签」入口，检查原生 Deny、Allow、API 撤销及再次授权，并核对 UI 反馈。驱动从浏览器 chrome DOM 读取实际按钮边界后发送 X11 鼠标事件，窗口固定；页面点击等待控件位置稳定且中心可接收鼠标事件，避免下拉菜单退场遮挡。英文提示名称和文本是已知限制，不使用随机坐标。`bookmarks-allow.png/json` 和 `bookmarks-deny.png/json` 保存原生提示证据。

Chromium 当前驱动中的可选书签权限请求未返回，原生授权/拒绝弹窗明确跳过。在快速冒烟完成后，仅修改即将丢弃的扩展副本 Manifest，把 bookmarks 作为必需权限并重新加载，以独立验证已授权状态下的原生 CRUD、事件及 AI 书签操作。原始 `manifest.json`、副本 `fixture-manifest.json` 和跳过原因同时保留；正式源码及权限不变。这些结果不得作为 Chromium 原生弹窗验收。

### 故障注入和仍未覆盖的情况

`integration/preference-save-failure` 在真实扩展页面中，仅让偏好键的 `Storage.setItem` 抛出 QuotaExceededError；其余原生 API 保持真实。验证 AI 显示未保存、持久字节不变、原生历史记录为 unsaved，随后恢复方法并刷新。这是明确标记的集成故障注入，不代表真实磁盘故障、浏览器配额耗尽或后台历史存储失败已经验证。Chromium 另提供 `history/native-quota-failure`：只在即将丢弃的 Profile 填充原生 `storage.local` 到配额边界，经真实后台消息验证拒绝、历史保留、释放空间后单次重试及夹具恢复；不拦截原生 API。共用实现为 `history-quota.mjs`，实际执行状态见当轮报告。磁盘 I/O 故障仍未诱发；Firefox 原生配额与 I/O 仍单独列为未验证。

并发验证只有记录中的受控时序，不能推出不存在其他丢失更新或竞态。真实 DeepSeek、系统 IME、正式签名安装、其他浏览器版本/语言仍需另行验收。

### 报告与失败处理

`report.json` 新增 suite、durationMs、coverageComplete、逐模块 passed/failed/skipped 和 resources 字段。跳过项即使退出码为零也会令 coverageComplete 为 false；失败始终令命令非零退出。每个核心用例保留步骤、耗时、截图；失败另存错误、DOM 及含浏览器原生弹层的全屏截图。操作日志和 Chromium Trace 仍沿用第一阶段格式。

resources 是每秒采样的本次浏览器进程 RSS 合计峰值，共享页会重复计算，不包含构建进程，不能视作精确物理内存峰值。整个双端任务串行，不增加 worker 或其他测试框架。

发现业务缺陷时保留失败，不修改业务代码；先检查断言、选择器与驱动限制，再最小化复现。测试脚本问题可修复，但不得删断言或放宽产品规则换取通过。

## 第七轮多步骤执行回归

`pnpm test:e2e:extension:full` 在原有真实 Chromium／Firefox 核心回归后，串行运行 `multi.mjs`。快速冒烟仍验证 2–5 步预览、整体确认入口与取消零写入，恢复后的历史不可执行。完整回归增加：3 步创建分类并移动两网站、2 个独立编辑、5 步真实创建引用、未确认／取消无变更、重复确认、冲突／过期整份拒绝、第二步存储故障后停止、逐项真实结果与原生历史、检查点中断刷新不重放，以及完成后的同 Profile 浏览器重启。模型响应及偏好保存故障注入均明确标识；业务偏好与扩展历史使用实际本地存储。

多步骤执行在本轮范围内覆盖，不替代前文列出的正式安装、真实服务、系统 IME、其他平台和完整功能矩阵人工验收。测试只修改临时 Profile；不接触用户真实数据，正式 Manifest 不变。

## 2026-10-26 功能审计

完整共享用例清单、过时测试修正、只读预览底栏修复、ForgeStation 驱动环境限制，以及用户授权的真实 DeepSeek 桌面联调，见[本轮测试报告](archive/TEST_REPORT_2026-10-26.md)。共享 Web 回归、真实扩展、模型模拟和真实服务分别报告，不以一类结果替代另一类验收。
