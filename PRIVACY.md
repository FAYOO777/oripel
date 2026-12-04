# Oripel 隐私政策 / Privacy Policy

更新 / Updated: 2026-12-04

## 中文

Oripel 是替换浏览器新标签页的本地优先扩展。Oripel 无账号、云同步、自建后端、广告、统计或追踪。网站、分类、主题、壁纸、可选 DeepSeek API Key、Pel 会话记录和本地用量统计保存在浏览器本地。备份可从「设置 → 数据与备份」导出，包含网站目录、设置及相关图片。备份不包含 API Key、Pel 历史或原生书签。你可以在相应的设置中删除 Key 和清除 Pel 历史，也可通过浏览器卸载扩展来清除扩展本地数据。原生书签可通过浏览器自带的工具导出或管理。

仅在使用对应功能时，浏览器直接连接以下服务：

- **在线搜索建议**。开启时，输入符合条件的搜索文字会发给当前支持该功能的搜索引擎，用于返回联想词。服务为 Google（`suggestqueries.google.com`）、Bing（`api.bing.com`）或 DuckDuckGo（`duckduckgo.com`）。可在「设置 → 搜索」关闭。主动提交搜索或打开链接时，浏览器会导航到选定的搜索引擎或目标网站。
- **可选 Pel 助手**。主动配置自带的 DeepSeek API Key 后，发送请求或测试连接时，浏览器通过 HTTPS 直连 `https://api.deepseek.com`。Key 作为认证凭据发送。对话请求可能包含你的文字、必要的会话摘要、指定设置的当前值，以及你明确要求查询并在后续对话中使用的有限本地结果（可能含书签信息）。另行打开「允许 Pel 读取分类与网站」会把有限的网站名称、网址和分类作为上下文发给 DeepSeek；另行打开「共享书签目录给 Pel」且已授予浏览器书签权限时，会在请求中附带受上限保护的书签文件夹路径、书签标题与网址摘要发往 DeepSeek（不经 Oripel 服务器）。两个目录开关均默认关闭，可随时关闭目录共享或删除 Key 停用 Pel。
- **可选书签权限**。浏览器仅在你授权 `bookmarks` 后允许 Oripel 读取和整理原生书签。可在浏览器扩展管理界面撤销授权。Pel 修改网站、分类、书签或书签文件夹前需要你在界面明确确认。

第三方服务按其各自的隐私政策处理所收到的信息。Oripel 不接收这些请求。可通过 [Oripel 项目](https://github.com/FAYOO777/oripel/issues) 联系维护者。请勿在公开工单中粘贴 Key 或私人数据。

## English

Oripel is a local-first browser extension that replaces the new tab page. Oripel has no accounts, cloud sync, developer-operated backend, ads, analytics, or tracking. Sites, categories, themes, wallpapers, an optional DeepSeek API key, Pel history, and local usage statistics are stored locally in your browser. Settings → Data & Backup exports the site catalog, preferences, and associated images. The backup excludes the API key, Pel history, and native bookmarks. You can delete the key or clear Pel history in the corresponding settings, or uninstall the extension to remove its local data. Native bookmarks can be exported and managed with the browser’s own tools.

Your browser connects directly to the following services when you use the relevant feature:

- **Online search suggestions.** When enabled, eligible text typed into search is sent to your selected supported provider to retrieve completions. Those providers are Google (`suggestqueries.google.com`), Bing (`api.bing.com`), and DuckDuckGo (`duckduckgo.com`). Turn this feature off in Search settings. Submitting a search or opening a link navigates your browser to the selected provider or destination site.
- **Optional Pel assistant.** After you configure your own DeepSeek API key, sending a message or testing the connection makes an HTTPS request directly to `https://api.deepseek.com`. The key is sent as an authentication credential. Chat requests can include your text, relevant conversation summaries, selected settings, and a limited set of local results you explicitly asked Pel to find and that are used in a follow-up turn. These results may include bookmark details. A separate site catalog setting shares a limited set of site names, URLs, and categories with DeepSeek, and a separate "Share bookmark catalog with Pel" setting (only when `bookmarks` permission is also granted) shares a size-capped summary of bookmark folder paths, titles, and URLs directly with DeepSeek (never via any Oripel server). Both catalog sharing toggles are off by default and can be turned off at any time, or you can delete the key to stop using Pel.
- **Optional bookmarks permission.** Oripel reads and organizes native bookmarks only after you grant `bookmarks`. You can revoke the permission in your browser. Pel needs explicit confirmation in the extension before making changes to sites, categories, bookmarks, or bookmark folders.

Third-party providers handle the data they receive under their own privacy policies. Oripel does not receive these requests. To contact the maintainer, use the [Oripel project issue tracker](https://github.com/FAYOO777/oripel/issues). Keep keys and private data out of public issues.
