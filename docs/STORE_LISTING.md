# 双商店上架 / Store listing

此文档供 Chrome Web Store 和 Firefox AMO（公开 Listed）填表。正式产物应从同一个干净的封版提交生成。日常体验版本仍带提交标识。

## 公共商店文案 / Public listing copy

**名称 / Name** — Oripel

**简短简介（中文）** — 本地优先的浏览器新标签页，集中管理搜索、常用网站、浏览器书签与外观。

**Short description (English)** — A local-first new tab for search, favorite sites, native bookmarks, and a workspace you can make your own.

**详细简介（中文）**

Oripel 将浏览器新标签页变成你的个人起始页。从搜索岛输入关键词或网址，在导航岛找到常用网站，也可以展开看板浏览全部分类。授权后即可查看和整理浏览器原生书签。12 套主题支持浅色、深色或跟随系统，并可调整底纹、壁纸和导航位置。网站目录与设置可导出本地备份。首次打开可选择跟随 4 步导览。

搜索设置可以关闭在线建议。该功能开启时，输入的搜索文字由浏览器直接送往所选且支持建议的引擎（Google、Bing 或 DuckDuckGo）。可选 Pel 助手直连你选用的云端服务或本机模型，帮助查找和整理起始页内容。所选服务可能按请求计费。修改网站、分类或书签须先在扩展界面确认。Oripel 无账号、云同步、广告或统计追踪。

**Full description (English)**

Oripel replaces your browser’s new tab with a personal workspace. Search or open a URL, organize favorite sites into categories, and expand the sidebar to see the full board. Grant optional bookmark access to view and organize native bookmarks. Choose from 12 palettes with light, dark, and system modes, add a wallpaper or pattern, and place navigation on either side. Export your site catalog and preferences as a local backup. An optional four-step tour helps you get started.

Online suggestions can be turned off. When enabled, eligible typed text goes directly to the selected supported provider (Google, Bing, or DuckDuckGo). The optional Pel assistant connects directly to your chosen cloud or local model to help find and organize start-page items. The selected service may charge for requests. Pel requires confirmation in Oripel before changing sites, categories, or bookmarks. Oripel has no accounts, cloud sync, ads, or analytics.

## Chrome Web Store

**Single purpose（中文）** — 用本地优先的个人起始页替换浏览器新标签页，将搜索、网站和书签导航及其管理集中在同一个工作区。

**Single purpose (English)** — Replace the browser’s new tab with a local-first workspace for searching, opening and managing favorite sites, and accessing native bookmarks.

| 权限 / Permission                     | 审核理由（中文）                                                | Reviewer justification (English)                                                                                  |
| ------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `storage`                             | 在本地保存 Pel 会话、用户提供的 Key 和书签档案命名空间。        | Stores Pel history, the user-provided API key, and a local bookmark-profile namespace in extension-local storage. |
| `bookmarks`（可选 / optional）        | 用户主动授权后显示和整理原生书签。由浏览器授权并可撤销。        | Displays and organizes native bookmarks after the user grants revocable permission in the browser.                |
| `https://suggestqueries.google.com/*` | Google 作为当前搜索引擎且启用在线建议时，直接获取联想词。       | Fetches completions from Google when it is the selected engine and suggestions are enabled.                       |
| `https://api.bing.com/*`              | Bing 作为当前搜索引擎且启用在线建议时，直接获取联想词。         | Fetches completions from Bing when it is the selected engine and suggestions are enabled.                         |
| `https://duckduckgo.com/*`            | DuckDuckGo 作为当前搜索引擎且启用在线建议时，直接获取联想词。   | Fetches completions from DuckDuckGo when it is the selected engine and suggestions are enabled.                   |
| `https://api.deepseek.com/*`          | 用户提供 Key 并主动发送消息或测试连接时，与 DeepSeek 直接通信。 | Calls DeepSeek directly after the user provides their key and sends a message or tests the connection.            |

Pel 的其他服务按需授权单一主机，包括 OpenCode Go、OpenAI、Google Gemini、OpenRouter、本地回环与用户指定的 HTTPS 主机。清单声明 HTTPS 可选通配范围，仅用于支持用户自填端点。

Other Pel providers request access to one host per user action, covering OpenCode Go, OpenAI, Google Gemini, OpenRouter, loopback, or a user-configured HTTPS host. The optional HTTPS wildcard declaration allows user-specified endpoints.

- 隐私 / Privacy practices。报告直接传输的搜索输入、认证资料、Pel 对话及相关上下文。提交时按表单实际类别核对用户活动、通信内容、书签或网站目录等项目。开发者无接收服务器也要披露第三方直连。扩展代码和资源随包分发，API 返回数据而非可执行远程代码。
- 隐私政策 / Privacy policy。填写部署后的公开 HTTPS 地址。政策正文见 [PRIVACY.md](../PRIVACY.md)。发布前用未登录窗口确认地址可打开。支持页面可使用 [项目问题反馈](https://github.com/FAYOO777/oripel/issues)。
- 素材 / Assets。使用扩展构建中的 `icon-128.png`、`.output/store-assets/` 的 5 张 1280×800 截图和 440×280 小宣传图。参考 [商品资料](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)、[图片规格](https://developer.chrome.com/docs/webstore/images) 与 [隐私政策](https://developer.chrome.com/docs/webstore/program-policies/policies)。

可用 `pnpm exec playwright test --config playwright.store-assets.config.ts --workers=1` 在本机隔离预览重新生成图片。The asset generator uses a disposable Chromium context and synthetic bookmarks.

## Firefox AMO Listed

**Reviewer notes (English)**

Upload the Firefox ZIP using Listed distribution. Use the permanent Gecko ID `oripel@fayoo777.github.io`. The extension targets Firefox desktop 140+ and is disabled in private windows. Open a new tab to test onboarding, search, the board, appearance, and backups. To test bookmark access, grant the optional permission and use a disposable browser profile. Pel is optional. You can test its setup and consent flow locally without an API key by leaving it unconfigured. To test a real request, use your own DeepSeek API key and approve Firefox’s data permission prompt from a send or connection test action. Never include a key in reviewer notes or an archive. The catalog-sharing toggle is separate and off by default. No model response changes local data without user confirmation.

The search box navigates only on explicit submission. Live suggestions, when enabled, send eligible text directly to the selected provider and can be disabled independently. Please confirm whether direct autocomplete to the selected search engine is acceptable under section 6.1(1).

**审核说明（中文）**

选择公开 Listed，上传 Firefox ZIP，使用永久 ID `oripel@fayoo777.github.io`。扩展面向 Firefox 桌面 140+，在隐私窗口中停用。打开新标签页可检查引导、搜索、分类看板、外观与本地备份。书签测试请使用隔离配置并授权。Pel 无需 Key 即可检查未配置界面。实联请用审核员自己的 Key，在发送或测试连接时处理 Firefox 的原生权限提示。目录共享单独控制，默认关闭。执行修改须由用户确认。

主动提交搜索才会导航。开启联想词时，符合条件的输入直连选定引擎，联想词可单独关闭。AMO 政策 §6.1(1) 的搜索传输条款与 FAQ 的用途限定同时适用。当前尚无针对 Oripel 直连联想词实现的审核结论。送审前应确认这一路径，若 AMO 不允许，则先为 Firefox 移除该远程联想词路径并同步清单及文案。参考 [AMO 现行政策](https://extensionworkshop.com/documentation/publish/add-on-policies/)、[2026-12-01 政策](https://extensionworkshop.com/documentation/publish/add-on-policies-preview-2026-12/) 与 [政策 FAQ](https://extensionworkshop.com/documentation/publish/add-on-policies-faq/)。

**兼容性与申报 / Compatibility and disclosure**

Firefox 140 是桌面原生数据授权的最低版本，高于项目依赖的 CSS [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40property) 和 [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility) 的 Firefox 支持基线。View Transitions 不可用时使用既有回退。清单声明搜索建议的 `searchTerms`，Pel 从用户操作请求可选的认证、通信、书签和浏览活动类别。该范围涵盖用户明确查询后继续与 Pel 讨论的有限结果，以及可选共享的网站名称和链接。参考 [Firefox 原生授权](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)。

Firefox 140 is the desktop floor for built-in data consent. The manifest declares search terms for suggestions and requests optional authentication, communications, bookmark, and browsing-activity consent from Pel’s user-initiated actions. These categories cover explicitly requested local results carried into follow-up discussion and optional site catalog context. View transitions use the existing fallback where unsupported.

## 构建与复现 / Build and reproduce

审核环境 / Review environment — Node.js **24.22.1**, pnpm **10.34.7**. Use an ordinary user account. The workspace’s lockfile pins dependencies. Registry access is needed for first-time dependency installation. The build requires no application secrets.

在干净的封版提交执行 / From the clean release commit:

```sh
ORIPEL_RELEASE=1 pnpm --filter @oripel/extension zip:chromium
ORIPEL_RELEASE=1 pnpm --filter @oripel/extension zip:firefox
pnpm --filter @oripel/extension zip:sources
```

前两条生成 `apps/extension/.output/` 下的 Chrome 和 Firefox 安装 ZIP。第三条从提交的 Git 树生成 `.output/store-release/sources.zip`，包含整个 pnpm 工作区和锁文件，忽略工作树中未跟踪的依赖、输出和本地临时文件。AMO 单独上传该源码包。未设 `ORIPEL_RELEASE=1` 时，Chrome 体验包继续显示提交后缀。正式 Chrome 清单只使用 `version`。参考 [AMO 源码提交指南](https://extensionworkshop.com/documentation/publish/source-code-submission/)。

审核员从源码重建 / Rebuild the Firefox submission from the source archive:

```sh
mkdir oripel-review
unzip sources.zip -d oripel-review
cd oripel-review
node --version
pnpm --version
pnpm install --frozen-lockfile
ORIPEL_RELEASE=1 pnpm --filter @oripel/extension build:firefox
```

复现目录为 `apps/extension/.output/firefox-mv3/`。通过 Firefox 的 `about:debugging#/runtime/this-firefox` 临时加载目录中的 `manifest.json`。可用 `ORIPEL_RELEASE=1 pnpm --filter @oripel/extension zip:firefox` 重建安装 ZIP。源码包不含 Git 元数据，正式模式无需查找 Git 提交号。
