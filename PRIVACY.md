# Oripel 隐私政策 / Privacy Policy

更新 / Updated: 2026-12-04

## 中文

Oripel 是替换浏览器新标签页的本地优先扩展。Oripel 无账号、云同步、自建后端、广告、统计或追踪。网站、分类、主题、壁纸、选用厂商的 API Key、Pel 会话记录和本地用量统计保存在浏览器本地。备份可从「设置 → 数据与备份」导出，包含网站目录、设置及相关图片。备份不包含 API Key、Pel 历史或原生书签。你可以在相应的设置中删除 Key 和清除 Pel 历史，也可通过浏览器卸载扩展来清除扩展本地数据。原生书签可通过浏览器自带的工具导出或管理。

仅在使用对应功能时，浏览器直接连接以下服务：

- **在线搜索建议**。开启时，输入符合条件的搜索文字会发给当前支持该功能的搜索引擎，用于返回联想词。服务为 Google（`suggestqueries.google.com`）、Bing（`api.bing.com`）或 DuckDuckGo（`duckduckgo.com`）。可在「设置 → 搜索」关闭。主动提交搜索或打开链接时，浏览器会导航到选定的搜索引擎或目标网站。
- **可选 Pel 助手**。发送消息、测试连接或刷新模型时，扩展直连你选定的服务（DeepSeek、OpenCode Go、OpenAI、Google Gemini、OpenRouter、Ollama 或自定义兼容服务），有 Key 时将其作为认证凭据。DeepSeek 使用默认域名权限，其余服务只在你操作时请求所选端点的单域名权限。对话可能包含你的文字、随消息发送的图片、必要的会话与设置摘要，以及你主动查询并用于续聊的有限本地结果。网站目录和原生书签目录各有独立开关，默认关闭。只有开启对应开关才发送受上限保护的目录摘要，书签还需额外授权。请求直接发给所选服务。图片发送前在本机压缩，历史仅保留曾附图片的标记。
- **原站图标**。点击「获取原站图标」时，扩展按需向该网站请求访问权限，仅从同一来源读取图标或首页图标声明。读取不发送 Cookie，处理后的图标保存在本地，可随备份导出。
- **可选书签权限**。浏览器仅在你授权 `bookmarks` 后允许 Oripel 读取和整理原生书签。可在浏览器扩展管理界面撤销授权。Pel 修改网站、分类、书签或书签文件夹前需要你在界面明确确认。

第三方服务按其各自的隐私政策处理所收到的信息。Oripel 不接收这些请求。可通过 [Oripel 项目](https://github.com/FAYOO777/oripel/issues) 联系维护者。请勿在公开工单中粘贴 Key 或私人数据。

## English

Oripel is a local-first browser extension that replaces the new tab page. Oripel has no accounts, cloud sync, developer-operated backend, ads, analytics, or tracking. Sites, categories, themes, wallpapers, API keys for selected providers, Pel history, and local usage statistics are stored locally in your browser. Settings → Data & Backup exports the site catalog, preferences, and associated images. The backup excludes API keys, Pel history, and native bookmarks. You can delete the key or clear Pel history in the corresponding settings, or uninstall the extension to remove its local data. Native bookmarks can be exported and managed with the browser’s own tools.

Your browser connects directly to the following services when you use the relevant feature:

- **Online search suggestions.** When enabled, eligible text typed into search is sent to your selected supported provider to retrieve completions. Those providers are Google (`suggestqueries.google.com`), Bing (`api.bing.com`), and DuckDuckGo (`duckduckgo.com`). Turn this feature off in Search settings. Submitting a search or opening a link navigates your browser to the selected provider or destination site.
- **Optional Pel assistant.** When you send a message, test the connection, or refresh models, the extension connects directly to the service you selected (DeepSeek, OpenCode Go, OpenAI, Google Gemini, OpenRouter, Ollama, or a custom compatible service). A saved key is sent as a credential. DeepSeek uses its default host permission. For other services, your action requests permission for the selected endpoint’s host only. Chats can include your text, an image you send with the message, relevant conversation and setting summaries, and limited results you request and reuse in follow-up turns. The separate site and bookmark catalog toggles default to off. Enabling either shares a capped summary, and bookmark sharing also requires bookmark permission. Images are compressed on your device, and history records only that an image was attached.
- **Website icons.** When you click Get website icon, the extension requests access to that website and reads the icon or homepage icon declaration from the same origin. Requests omit cookies. The processed icon is stored locally and included in backups.
- **Optional bookmarks permission.** Oripel reads and organizes native bookmarks only after you grant `bookmarks`. You can revoke the permission in your browser. Pel needs explicit confirmation in the extension before making changes to sites, categories, bookmarks, or bookmark folders.

Third-party providers handle the data they receive under their own privacy policies. Oripel does not receive these requests. To contact the maintainer, use the [Oripel project issue tracker](https://github.com/FAYOO777/oripel/issues). Keep keys and private data out of public issues.
