# 搜索岛精细化与真实建议

当前统一动效参数以 [MOTION.md](MOTION.md) 为准；下文保留各阶段实现记录。

正式产品为 Firefox／Zen 与 Chrome／Chromium 新标签页扩展，`apps/web` 仅用于 Vite 开发预览和自动化测试。下文 Web/PWA 构建与验证记录属于历史或开发用途，不再规划独立发布；当前优先级见 [开发路线](../../docs/ROADMAP.md)。

工作分支：main。保留 `8f15607` 的单层搜索岛、540px 宽度、180ms 高度过渡、固定输入位置和细滚动条。第一阶段提交 `c458027`；第二阶段在其上继续开发。

## 两阶段与实现位置

第一阶段将引擎 DropdownMenu 替换为现有 CommandList 中的互斥内容，选择后恢复原关键词建议，空输入则关闭。欢迎语仅切换透明度，不参与重新布局。InputGroup 的输入焦点只轻微改变原边框颜色，按钮仍有键盘焦点提示。字标为本地 Vampiro One Regular 的 Start、#A93F3F；保留原品牌行高，不挤动分类。字体的来源和原始 OFL 许可见 assets/ATTRIBUTION.md 和 assets/fonts。

第二阶段移除运行时模拟在线建议，接入真实来源；改进外部点击／失焦收起、重新聚焦／点击输入恢复，补充请求控制、地址保护、本地精确排序和 URL 去重。

| 文件                                   | 职责                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/components/search-box.tsx`        | InputGroup、Command 的组合；输入、面板、焦点与显式选择；引擎互斥面板；稳定 ARIA ID |
| `src/hooks/use-online-suggestions.ts`  | 250ms 防抖、4 秒请求超时、取消及晚到结果隔离；不显示加载提示                       |
| `../core/src/online-suggestions.ts`    | 三引擎独立接口、响应校验、去重后最多 5 条建议、请求前地址门禁                      |
| `../core/src/search.ts`                | 搜索／网址跳转；本地名称与 URL 的精确排序、展示层去重；网址展示；地址前缀识别      |
| `../../apps/web/suggestion-relay.ts`   | 本地 Vite dev/preview 的固定服务转接，服务端再次执行地址门禁                       |
| `../core/src/preferences.ts`           | 兼容已有偏好，补充启用引擎顺序与默认开启的建议开关                                 |
| `src/start-page.tsx`、`src/styles.css` | 欢迎语透明度、品牌字体、焦点边框；既有高度动画不变                                 |
| `../../apps/extension/wxt.config.ts`   | 三个建议域名的 HTTPS host_permissions 与 searchTerms 传输声明                      |

没有新增运行依赖。继续复用 Command / Group / Item / List、InputGroup / Input / Button；导航仍复用 Sidebar、Tabs、Resizable、Collapsible、Sheet，背景入口仍用 Popover。没有强行用浮动菜单实现行内引擎面板。自定义部分是应用状态协调、既有高度与透明度过渡、外部服务请求和字体应用。

## 接口实测（2026-10-17，开发 VM）

使用普通测试词 `react`，未发送收藏或地址。以下服务实测均返回 `[query, string[], ...]` 格式；保留各引擎独立来源，不将不可用引擎替换为另一个服务。

| 引擎       | 实际 GET 接口                                                              | 服务端实测    | Web 浏览器直接访问                         | 同源转接实测                                 |
| ---------- | -------------------------------------------------------------------------- | ------------- | ------------------------------------------ | -------------------------------------------- |
| Google     | `https://suggestqueries.google.com/complete/search?client=firefox&q=react` | 200，真实建议 | 无 Access-Control-Allow-Origin，fetch 失败 | 200，约 1.0–1.4 秒                           |
| Bing       | `https://api.bing.com/osjson.aspx?query=react`                             | 200，真实建议 | 同上                                       | 曾触发 4 秒超时返回 502；重试 200，约 1.6 秒 |
| DuckDuckGo | `https://duckduckgo.com/ac/?q=react&type=list`                             | 200，真实建议 | 同上                                       | 200，约 3.1 秒                               |

这些是浏览器建议端点，不是具有稳定性承诺的公开开发者 API。网络、地区、限流或服务策略都可能影响响应，不能保证持续可用。失败、超时和格式异常时静默丢弃在线分组，本地搜索、Enter 搜索和网址跳转继续可用。

Web 开发与构建预览采用当前 LAN 服务器提供的同源 `/__fff/suggestions/:engine?q=...`，服务仅绑定原 LAN 地址；只允许三个固定服务和 GET，不转发任意 URL，不携带 Cookie/Referer、不记录请求、不持久化、不缓存建议。客户端和服务端都过滤地址。此转接仅用于开发和测试，不是正式产品后端。

纯静态 dist 不附带 Node 转接能力，缺少该路由时只显示本地结果；不再规划独立 Web 部署或线上转接服务。保留的历史 PWA 配置不缓存建议，离线继续使用本地数据，不构成 PWA 发布或安装验收目标。

扩展新标签页直接 fetch，当前 host_permissions 仅包含 `suggestqueries.google.com`、`api.bing.com`、`duckduckgo.com` 三个 HTTPS 来源。在线建议不需要书签权限；当前扩展另有 `storage` 权限及原生书签管理所用的可选 `bookmarks` 权限，由用户主动授予，不申请全站、历史或标签页权限。普通搜索词会发给所选引擎，Firefox 传输声明为 searchTerms。原有权限依据：

- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions
- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings

Firefox MV3 已有类型和构建验证；实际跨域 fetch／授权行为仍需在 Firefox Nightly／Zen／Chrome／Chromium 扩展中分别验收，不将 Web 转接成功当作扩展运行成功。当前显式构建脚本只覆盖 Firefox，Chromium 构建与打包流程仍待补齐。Playwright Firefox 的共享页面回归不替代目标扩展运行和真实系统输入法验收。

## 数据与交互边界

- 搜索设置的「在线搜索建议」开关复用 `onlineSuggestions`，默认 true，保留已有用户显式保存的值。false 时停止在线请求，本地网站和原生书签匹配保持；说明文字提示输入内容可能发送至建议服务。沿用 v2 持久化、跨标签同步及保存失败提示，不新增存储键或确认弹窗。
- 开关变化清空临时在线结果；关闭时清理防抖定时器并取消在途请求，晚到响应仍受 AbortSignal 保护，重新开启不复用关闭前同一关键词的旧结果。原有 250ms 防抖、4 秒超时、静默降级和地址型输入门禁保持。
- `enabledEngineIds` 数组保存已启用项，顺序由完整 `engineOrder` 投影；非法／空启用数组仍回退默认列表。搜索设置提供启用、默认选择与上下移。
- 本地只匹配名称／标题与 URL，不匹配文件夹标签，不加入模糊、拼音或纠错。每组内按名称完全匹配、开头、包含、URL 匹配排序；同级保留数据顺序。
- 匹配结果先保留常用网站，再去掉相同 URL 的书签；跨文件夹重复也去重。只用标准 URL 解析规范化，保留协议、路径末尾斜杠、查询参数和片段差异，不修改底层数据。
- 地址识别与请求控制分开。IP、IPv6、localhost、域名、主机端口、路径型输入及 htt／http／https 等明显前缀不发往建议服务。1–3 位且数值在 0–255 的纯数字视作可能的 IPv4 首段，包含 1、10、192；较长数字、超过 255 的整数、带空格的数字词组不因这条规则拦截。裸内部名称如 nas／项目代号、h／ht 和冒号出现前的 IPv6 首段无法可靠与普通搜索词区分，仍可能请求建议；不能保证识别所有地址输入阶段。此规则偏保守，类似 node.js 的点号关键词也可能跳过建议。保护仅限制自动在线建议，不影响本地匹配、Enter 搜索和明确网址访问。
- 本地先出现，在线返回后插入顶部；项目 ID 保持稳定，已经主动选中的本地项不变，并滚入视野。没有主动选中项时回车始终处理原输入。
- Esc、岛外点击及焦点离开收起但保留输入；再次点击／聚焦输入恢复。引擎模式与建议模式互斥。隐藏列表立即 inert 和 aria-hidden，保留上组内容完成原有收起过渡。
- 请求编辑、引擎切换、收起、清空和输入法组合时可以取消；即使底层忽略取消，旧响应仍不能提交状态。测试专用模拟响应仅出现在 tests 中，运行时不生成伪建议。
- 普通点击与 Enter 默认在当前标签页导航，可在搜索设置改为前台新标签页；修饰键／中键沿用原生链接规则。搜索设置不影响导航岛链接。

## 验证

第一阶段：类型、ESLint、格式检查；25 项原有回归（适配引擎列表语义）及 3 项新增交互均通过；Web/PWA 与 Firefox MV3 构建通过。

第二阶段：新增延迟、失败、格式异常、超时、查询与引擎乱序、显式选择稳定、地址请求门禁、防抖、开关、本地排序与去重、失焦恢复测试。真实服务结果独立于测试专用响应。最终类型、ESLint、格式检查及全部 39 项自动化测试通过；Web/PWA 与 Firefox MV3 构建通过。字体原始版权与 OFL 同时复制到两个应用的 public 目录，随构建产物分发。第二阶段提交号见 Git 与本轮交付。

## 展开细节修正

引擎展开时，选中项的自动滚动曾在列表高度为零时提前发生：列表先卷走标题与分隔线，随后随着高度增加返回顶部；短列表也在过渡中暂时溢出并显示滚动条。现在在绘制前同步内容尺寸，按内容高度与最大可用高度判断是否需要滚动；短列表与外壳使用 overflow: clip，避免程序滚动，长列表仍保留原有自动滚动与细滚动条。高度过渡的 180ms 时长与曲线未改变。

列表组统一使用 8px 内边距，取消项目额外横向 margin，短列表最后一项的左、右、下留白一致。引擎图标替换为官方 favicon 的本地副本，来源见 assets/ATTRIBUTION.md。新增逐帧回归覆盖标题位置、短列表滚动与滚动槽、固定输入位置、末项留白和图标加载。

## 搜索操作修复（基准 4c9ddc0）

结果项仍为 CommandItem，但 asChild 组合为真实链接。href 与键盘激活使用同一个目标计算，不再在结果的 onSelect 中导航；因此浏览器的普通点击、修饰键、中键和右键链接菜单不会触发双重导航。输入框 Enter 执行选择，聚焦在链接上时 Enter 允许原生默认行为。引擎行的 onSelect 保持原逻辑。

表单与右侧箭头使用 submitInput，仅处理原始输入；输入框 Enter 使用 submitSelection，保留选择优先规则。清空入口始终占用固定按钮宽度，空输入时不可见／不可聚焦；清空后收起、保留输入焦点、恢复既有欢迎语动画。

初版在画布失焦后通过全局 keydown 追加英文首字符，并尝试在 Process／229／compositionstart 时恢复输入焦点；用户在 Zen 实测中文输入法无法正常启动，说明此恢复时机不可靠。此方案已由下述原生焦点保留方案替代，原有显式 Ctrl/Cmd+K 入口保留。

顶部仅显示单色 Logo 与箭头，accessible label 与 Tooltip 提供引擎名称；列表沿用名称及当前勾选。Simple Icons 11.15.0 的三个原始路径内联为 currentColor SVG，源码及两端产物保留 CC0 许可，无远程资源请求。侧栏只移除无效 Ctrl/Cmd+B 监听，布局及移动抽屉不变。

新增 search-actions.spec.ts 使用完整 Chromium 通道验证原生新标签页；headless shell 在单独的空白 HTTP 页面原生链接上也会停滞后台标签，因此不用于这部分验收。Ctrl/中键会实际创建页面并检查原页面、标签数量及目标 origin/path/query，Google 可能附加浏览器自己的参数。Meta-click 检查应用不取消默认行为；当前 Linux VM 未做 macOS Cmd 实机验收。中文组合输入通过 Chromium 原生 CDP composition/commit 流程验证，不能替代所有系统输入法实机测试。原有动画逐帧、异步建议和本地算法回归继续执行。

## 壁纸点击与中文输入兼容（基准 5d0173e）

桌面鼠标主键点击首页无交互壁纸、欢迎语或其留白时，在 pointerdown 中阻止默认焦点转移。搜索框已聚焦时不重复 focus、不移动光标；从侧栏控件返回时先恢复输入焦点，再收起建议并清除选择。没有全局字符拼接、延迟抢焦点或全局 compositionstart 恢复。只有显式标记的背景节点参与，表单、链接、按钮、编辑器、弹层、修饰键点击、右键与触屏均不接管。将来切换页面时卸载首页，或移除／禁用 data-type-to-search 标记。

输入框在组合输入期间将按键在到达 cmdk 前 stopPropagation，不 preventDefault；方向键、空格、数字、Enter、Esc 交回原生输入法，避免选候选时切换建议或提交搜索。composition 状态仍用于原有在线建议请求门禁；高度测量、180ms 过渡、欢迎语和引擎切换逻辑未修改。设计依据：[UI Events 的 composition 事件与焦点目标](https://www.w3.org/TR/uievents/#events-compositionevents)。

三引擎共用 parseOnlineSuggestions，在过滤、trim 和去重后按原顺序 slice(0, 5)。Web 同源转接与扩展直接请求使用同一处理；不裁剪本地分组，也不通过样式隐藏结果，因此键盘列表只含实际保留项。

回归验证点击前后无 blur、焦点在第一按键前已就位、英文首字符来自可信 beforeinput、原文字与光标保留、建议收起及重新打开、组合期间按键不被取消、三引擎五条上限与完整本地列表。CDP 仅测试组合输入更新／提交，合成按键仅检查应用事件处理边界，**均不代表真实拼音输入法与候选窗口已验证**。

待用户在 Zen 实测：点击壁纸后切换中文输入法，输入拼音并用空格／数字／方向键／Enter 选词；确认候选正常、首字不丢、不重复、不提前搜索。再检查中英混输、已有文字续写、Esc 收起后继续输入，以及点击侧栏／设置后返回壁纸的行为。

## 视觉细节与地址前缀隐私（基准 b582ea6）

Start 仅在 .brand-wordmark 增加 translateX(-4px)，品牌容器、字体、颜色、字号及导航布局不变。测试比对有／无 transform 时的字标矩形与导航区域矩形，确认位移仅发生在字标上。

formatResultUrl 为独立纯函数，只用于本地结果 detail：去掉协议、开头的一层 www. 和空根路径斜杠，保留实际路径、查询参数、片段及显式端口（包括 :80／:443）。不显示 URL 用户凭据；无法解析或非 HTTP(S) 时保留原字符串。书签第二行不再拼接文件夹名称；继续使用原有单行省略样式。stored value、链接 href、名称／URL 匹配、排名和去重完全沿用原逻辑。URL API 对主机名和路径的常规规范化仅用于展示，不写回原数据。

isAddressLikeInput 仍是纯函数，仅补充 htt 前缀与裸 IPv4 首段规则。既有 canRequestSuggestions 在客户端计时前、实际 fetch 前及 Web 转接请求前检查同一规则；既有 AbortController 和结果 key 隔离负责取消失效请求并立即隐藏不适用结果，未重写请求 hook，也未更换引擎来源。

新增 search-details.spec.ts 覆盖光学位移、URL 格式及原目标、桌面与窄屏长地址省略、三引擎前缀门禁与正常建议、本地检索、请求取消及故意忽略 abort 的晚到响应。原有测试仅适配新的结果 accessible name。路径截图使用 url-result-fixture.ts 在独立浏览器上下文替换两个测试用网址；现有默认收藏均为根地址，源码收藏、偏好和真实页面数据均未修改。

## 搜索结果键盘焦点（第一轮修复）

输入框中的 Home／End（含 Shift 选择文字）始终交给原生文字编辑，不因建议或引擎面板展开而改为选择首末项。输入框的 ↑／↓、Enter 继续沿用既有 Command 导航与提交规则。

结果保留真实链接和 Tab／Shift+Tab 顺序。链接获得焦点时同步高亮；无修饰键的 ↑／↓ 按当前显示顺序跨分组移动真实焦点，首末循环，Home／End 聚焦首末项。Enter 只走当前链接的浏览器默认行为，不叠加 Command 导航。修饰键操作、中键及右键菜单继续保留。滚入视野复用现有结果区，不额外滚动首页。

结果持有焦点期间禁用 Command 的悬停选择，鼠标点击仍正常激活对应链接；焦点回到输入框后恢复既有悬停行为。结果插入保持原焦点 ID；当前聚焦项消失且浏览器焦点落回文档时，恢复输入框并清空临时选择，不能抢走外部控件焦点。搜索结果局部增加使用现有 ring 语义色的 2px 内嵌 Focus-visible，不改变公共 Command、布局尺寸或动效。

当前面板打开时，输入框、工具按钮及结果链接内的 Esc 统一收起并回焦输入框，保留文字与引擎、清空临时选择。先回焦再关闭，避免 onFocus 重新展开；引擎 Tooltip 已处理 Escape 时仍关闭搜索面板。IME 组合输入和修饰键的原生行为优先，设置期间不接管隐藏首页。

搜索专项使用 `tests/configs/playwright.search.config.ts`，独立绑定 `127.0.0.1:5189`，不复用已有服务；单 worker、两内核分批运行：

```sh
pnpm exec playwright test --config tests/configs/playwright.search.config.ts --project chromium
pnpm exec playwright test --config tests/configs/playwright.search.config.ts --project firefox
```

覆盖原生文字编辑、真实 Tab 导航、焦点／高亮／目标 URL 一致、首末循环、溢出滚动、悬停保护、异步插入／移除、跨控件 Esc、深浅主题焦点提示及既有搜索与相关动效回归。证据写入 `.output/search/`。Web 回归不替代实际扩展和系统 IME 验收；主题秒单位清理、在线建议设置和输入框悬停策略不在本轮修复范围。

## 搜索设置首轮（2026-11-14）

系统分组新增「搜索」，位于「常规」之前；复用原设置面板、ScrollArea、标题焦点及 useContentSwitch，不新增预览组或动画状态机。引擎列表管理现有三项，默认项的启用开关禁用并关联说明；至少一项启用。默认选择直接写原 `engine`，首页切换也写同一字段，不区分临时引擎。

偏好继续使用 v2 和原保存／跨标签同步／失败提示通道：

- `engineOrder` 保存完整三引擎顺序，包含停用项；启停不改变其位置，上移／下移可调整停用项。缺失时先沿用历史 `enabledEngineIds` 顺序，再补齐其余引擎；首页只显示完整顺序中的启用项。解析去除无效／重复 ID 并补齐，未重置历史启用项及选择。
- `searchOpenMode` 为 `current`（缺失或非法时的默认值）／`new-tab`。普通提交、输入框选中结果提交、结果主键点击及聚焦链接 Enter 共用打开通道。扩展页面注入 `browser.tabs.create({ url, active: true })`，不增加权限、后台服务或持续 focus；导航岛链接不接收该设置。新标签页不清空原输入、不切换岛体模式；创建失败显示局部错误，保留输入。创建成功不代表目标网站网络加载成功。
- 结果保留真实 href、原生中键／右键菜单和修饰键。输入框和提交箭头的修饰提交通过浏览器链接默认动作处理。Web 开发入口使用可检测阻止的空白页打开回退，再断开 opener 并导航；它不作为扩展前台验收证据。
- `onlineSuggestions` 开关与数据发送说明从常规迁入，仅保留一处；值、请求取消／晚到响应隔离、本地结果、保存失败与同步规则不变。
- 备份导出沿用共享快照和原始字段保留，新增字段进入导出；只读预检接受缺字段旧备份，显式存在的新字段必须合法，完整顺序不得缺项、重复或带未知引擎。不新增恢复写入能力。

实现参考：[MDN tabs.create](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/create)、[Tabs API 权限边界](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Working_with_the_Tabs_API)、[window.open 返回值](https://developer.mozilla.org/en-US/docs/Web/API/Window/open)。`active: true` 指定选中标签，不承诺让其他窗口或操作系统强制聚焦。

专项配置为 `tests/configs/playwright.search-settings.config.ts`，独立绑定 `127.0.0.1:5193`，单 worker、两内核分批。实际命令、退出码、失败修正、截图及有界面扩展证据见 `.output/search-settings/report.md`。本轮有界面 Chromium 使用 Forge GNOME Wayland、全新非 root 配置及沙箱，记录搜索词、网址、在线建议与网站的 8 次前台激活。两张整窗截图包含真实标签栏／地址栏，结合原生 active tab 记录判断前台，而非目标网页 focus 状态。既有 Xvfb 框架缺少运行环境；实机脚本的启动、转场就绪及外站标题前置条件失败均保留在报告中。原生书签前台打开仅完成双端页面回归，真实扩展书签授权及前台仍未验证；Firefox／Zen、Kubuntu Chrome 与 macOS Command 实机边界按该报告分别记录，不将自动化或构建泛化为所有浏览器验收通过。

## 搜索设置版面整理（2026-11-15）

正文保持左对齐、最大宽度约 800px，窄窗口自然铺满；标题与上方分割线继续通栏。引擎管理使用名称伸缩、启用／默认／排序三列固定宽度的表格，默认按钮仅在「设为默认」与「✓ 默认」间切换，控件位置不随选择变化。默认项仍禁用关闭，但局部保留完整开启颜色；其外层提示可悬停或键盘聚焦，说明先选择其他默认引擎再关闭。不修改公共 Switch 的禁用样式。

打开方式继续复用现有分段控件，收为紧凑宽度；说明仅强调搜索岛范围，新标签页选中时补充原页保留内容。引擎顶部只保留首页与设置同步选择的一句说明，在线建议的数据发送说明保留。偏好、启停／排序／默认约束、URL 打开逻辑和保存通道均不变。

本轮仅对深浅主题、宽／窄布局、列位置稳定、提示的鼠标／键盘可达性、原引擎约束及保存重试同步作定向双端页面回归，并运行静态检查与双端构建；不重复首轮全套搜索或实机前台验收。实际命令、退出码、截图与交付记录见 `.output/search-settings-polish/report.md`。

## 设置控件语义整理（2026-11-15）

搜索页归入「使用偏好」，默认搜索引擎成为独立 Select 设置项，按用户排序只列出已启用引擎；下方三引擎表保留名称、启用和排序三列，移除逐行默认操作按钮。默认开关继续保持清楚开启颜色、禁止直接停用及可访问提示。选择仍写原 `engine` 并在更新时检查最新启用列表，首页选择、启停、排序和同步继续使用既有偏好通道。

正文宽度、紧凑打开方式与在线建议必要说明保持上一轮实现；搜索导航、打开 URL、修饰键和中键行为未调整。设置组织约定见 [组件规范](COMPONENTS.md#设置组织与控件语义2026-11-15)，本轮定向验证与交付见 `.output/settings-organization/report.md`。

## 自定义搜索引擎

搜索设置可添加、编辑和删除自定义引擎，每个引擎与内置项共用启停、排序、默认选择和跨标签同步。删除默认引擎时按启用顺序选择下一可用项，仅剩被删除项时启用 Google。

v2 偏好的可选 `customSearchEngines` 最多存 30 项，使用独立的 `custom:` ID。网址模板以 HTTP(S) 指定固定主机，提交时用编码后的搜索词替换全部 `%s`。自定义引擎使用本地图标和本地建议，搜索前无需请求目标网站。备份随偏好保留并校验模板、引擎引用和顺序。
