# 搜索岛精细化与真实建议

工作分支：main。保留 `8f15607` 的单层搜索岛、540px 宽度、180ms 高度过渡、固定输入位置和细滚动条。第一阶段提交 `c458027`；第二阶段在其上继续开发。

## 两阶段与实现位置

第一阶段将引擎 DropdownMenu 替换为现有 CommandList 中的互斥内容，选择后恢复原关键词建议，空输入则关闭。欢迎语仅切换透明度，不参与重新布局。InputGroup 的输入焦点只轻微改变原边框颜色，按钮仍有键盘焦点提示。字标为本地 Vampiro One Regular 的 Start、#A93F3F；保留原品牌行高，不挤动分类。字体的来源和原始 OFL 许可见 assets/ATTRIBUTION.md 和 assets/fonts。

第二阶段移除运行时模拟在线建议，接入真实来源；改进外部点击／失焦收起、重新聚焦／点击输入恢复，补充请求控制、地址保护、本地精确排序和 URL 去重。

| 文件                                   | 职责                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/components/search-box.tsx`        | InputGroup、Command 的组合；输入、面板、焦点与显式选择；引擎互斥面板；稳定 ARIA ID |
| `src/hooks/use-online-suggestions.ts`  | 250ms 防抖、4 秒请求超时、取消及晚到结果隔离；不显示加载提示                       |
| `../core/src/online-suggestions.ts`    | 三引擎独立接口、响应校验、最多 8 条建议、请求前地址门禁                            |
| `../core/src/search.ts`                | 搜索／网址跳转；本地名称与 URL 的精确排序、展示层去重；地址识别                    |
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

Web 采用当前 LAN 开发服务器与生产预览服务器提供的同源 `/__fff/suggestions/:engine?q=...`，服务仅绑定原 LAN 地址；只允许三个固定服务和 GET，不转发任意 URL，不携带 Cookie/Referer、不记录请求、不持久化、不缓存建议。客户端和服务端都过滤地址。没有新增后台框架或公网服务。

纯静态托管 dist 不会附带 Node 转接能力，必须由后续部署提供同一受限路由，否则只显示本地结果。PWA 不缓存建议；离线继续使用本地数据。当前 LAN HTTP 不是安全上下文，因此本轮不声称验证了 PWA 安装与 Service Worker 的实际注册。

Firefox 新标签页使用扩展页直接 fetch。仅申请 `suggestqueries.google.com`、`api.bing.com`、`duckduckgo.com` 三个 HTTPS 来源，不申请全站、历史、标签页或浏览器书签权限。普通搜索词会发给所选引擎，因此传输声明由 none 改为 searchTerms。依据：

- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions
- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings

开发 VM 没有 Firefox 可执行文件：Firefox MV3 已进行类型和构建验证，扩展中的实际跨域 fetch／授权行为仍需在目标 Firefox 临时加载验收，未将 Web 转接成功当作扩展运行成功。

## 数据与交互边界

- `onlineSuggestions` 默认 true，false 时停止在线请求，本地搜索保持；`enabledEngineIds` 数组控制启用与顺序，非法／空数组回退默认列表。沿用原 localStorage 版本键，暂不添加设置界面。
- 本地只匹配名称／标题与 URL，不匹配文件夹标签，不加入模糊、拼音或纠错。每组内按名称完全匹配、开头、包含、URL 匹配排序；同级保留数据顺序。
- 匹配结果先保留常用网站，再去掉相同 URL 的书签；跨文件夹重复也去重。只用标准 URL 解析规范化，保留协议、路径末尾斜杠、查询参数和片段差异，不修改底层数据。
- 地址识别与请求控制分开。IP、IPv6、localhost、域名、主机端口、路径型输入及 http／https 等明显前缀不发往建议服务。裸内部名称如 nas／项目代号无法可靠与普通搜索词区分；短到没有地址特征的输入前缀同样无法全部识别。此规则偏保守，类似 node.js 的点号关键词也可能跳过建议。
- 本地先出现，在线返回后插入顶部；项目 ID 保持稳定，已经主动选中的本地项不变，并滚入视野。没有主动选中项时回车始终处理原输入。
- Esc、岛外点击及焦点离开收起但保留输入；再次点击／聚焦输入恢复。引擎模式与建议模式互斥。隐藏列表立即 inert 和 aria-hidden，保留上组内容完成原有收起过渡。
- 请求编辑、引擎切换、收起、清空和输入法组合时可以取消；即使底层忽略取消，旧响应仍不能提交状态。测试专用模拟响应仅出现在 tests 中，运行时不生成伪建议。
- 普通点击与 Enter 仍在当前标签页导航，修饰键／中键沿用原生链接规则。不增加设置中心、壁纸图库或其他功能，也不针对 Dark Reader 修改正常样式。

## 验证

第一阶段：类型、ESLint、格式检查；25 项原有回归（适配引擎列表语义）及 3 项新增交互均通过；Web/PWA 与 Firefox MV3 构建通过。

第二阶段：新增延迟、失败、格式异常、超时、查询与引擎乱序、显式选择稳定、地址请求门禁、防抖、开关、本地排序与去重、失焦恢复测试。真实服务结果独立于测试专用响应。最终类型、ESLint、格式检查及全部 39 项自动化测试通过；Web/PWA 与 Firefox MV3 构建通过。字体原始版权与 OFL 同时复制到两个应用的 public 目录，随构建产物分发。第二阶段提交号见 Git 与本轮交付。

## 展开细节修正

引擎展开时，选中项的自动滚动曾在列表高度为零时提前发生：列表先卷走标题与分隔线，随后随着高度增加返回顶部；短列表也在过渡中暂时溢出并显示滚动条。现在在绘制前同步内容尺寸，按内容高度与最大可用高度判断是否需要滚动；短列表与外壳使用 overflow: clip，避免程序滚动，长列表仍保留原有自动滚动与细滚动条。高度过渡的 180ms 时长与曲线未改变。

列表组统一使用 8px 内边距，取消项目额外横向 margin，短列表最后一项的左、右、下留白一致。引擎图标替换为官方 favicon 的本地副本，来源见 assets/ATTRIBUTION.md。新增逐帧回归覆盖标题位置、短列表滚动与滚动槽、固定输入位置、末项留白和图标加载。

## 搜索操作修复（基准 4c9ddc0）

结果项仍为 CommandItem，但 asChild 组合为真实链接。href 与键盘激活使用同一个目标计算，不再在结果的 onSelect 中导航；因此浏览器的普通点击、修饰键、中键和右键链接菜单不会触发双重导航。输入框 Enter 执行选择，聚焦在链接上时 Enter 允许原生默认行为。引擎行的 onSelect 保持原逻辑。

表单与右侧箭头使用 submitInput，仅处理原始输入；输入框 Enter 使用 submitSelection，保留选择优先规则。清空入口始终占用固定按钮宽度，空输入时不可见／不可聚焦；清空后收起、保留输入焦点、恢复既有欢迎语动画。

直接键入只在 StartPage 的 data-type-to-search 画布启用，活动焦点必须是画布／body／documentElement，且没有弹层、菜单或引擎面板。普通单字符在恢复焦点后追加一次；Process／229／compositionstart／Dead 只恢复焦点，组合内容交给原生输入法处理。修饰键、其他编辑器与控件不接管。将来切换页面时应卸载首页，或移除／禁用此画布标记；遮挡的首页应使用 inert／hidden。原有显式 Ctrl/Cmd+K 入口保留。

顶部仅显示单色 Logo 与箭头，accessible label 与 Tooltip 提供引擎名称；列表沿用名称及当前勾选。Simple Icons 11.15.0 的三个原始路径内联为 currentColor SVG，源码及两端产物保留 CC0 许可，无远程资源请求。侧栏只移除无效 Ctrl/Cmd+B 监听，布局及移动抽屉不变。

新增 search-actions.spec.ts 使用完整 Chromium 通道验证原生新标签页；headless shell 在单独的空白 HTTP 页面原生链接上也会停滞后台标签，因此不用于这部分验收。Ctrl/中键会实际创建页面并检查原页面、标签数量及目标 origin/path/query，Google 可能附加浏览器自己的参数。Meta-click 检查应用不取消默认行为；当前 Linux VM 未做 macOS Cmd 实机验收。中文组合输入通过 Chromium 原生 CDP composition/commit 流程验证，不能替代所有系统输入法实机测试。原有动画逐帧、异步建议和本地算法回归继续执行。
