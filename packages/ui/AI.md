# DeepSeek AI 助手：查询、计划与确认执行

正式入口在导航岛的「AI 助手」。AI 管理与搜索、设置共用一个持续挂载的 `PrimaryIsland` 外壳；不使用独立模态弹窗、AI 抽屉、全页遮罩或新路由。保留现有配置、预览、确认和结果 UI，不引入聊天历史或聊天式布局。主题与 reduced-motion 沿用共享样式。

## AI 管理岛容器第一轮

- 单一 `home / settings / ai` 模式控制显示，设置与 AI 直接形变切换，关闭 AI 总是返回搜索；设置栏目保留。导航岛位置不变，AI 状态仍显示资源导航，窄屏只复用原有资源抽屉作为入口。
- 在剩余主区域居中，宽度 `min(42rem, 可用宽度 − 32px)`，高度 `min(48rem, 85dvh, 视口高度 − 32px)`。页头和输入区固定在岛内，正文沿用 ScrollArea；约束其内容表格宽度，长网址换行，不撑宽确认区。
- 复用 600ms 几何形变与 300ms 退出／进入节奏，采用现有 `motionTiming`，兼容生产 CSS 的秒单位。中断从当前几何继续，窗口变化重新对齐；reduced-motion 立即完成切换。
- 三层保持挂载，非当前层立即 inert，目标层在转场完成后才可交互。搜索 DOM、文字、引擎与选区保留，返回后恢复输入焦点及快捷键。组合输入结束后只处理最后切换目标。
- AI 进入后有 Key 聚焦管理请求，无 Key 聚焦配置输入；Web 无服务时聚焦标题。它是普通具名区域，不圈定 Tab 焦点；返回按钮及未被输入法／菜单处理的 Esc 经过统一离开检查。
- `AiAssistantHandle.prepareLeave()` 复用关闭清理，清除本次输入、计划、临时结果和未保存的 Key 草稿，取消可取消任务；原生书签执行期间拒绝离开，设置入口也不能绕过。持续挂载使已发出的操作不会因容器切换重新提交。Prompt、Schema、请求、业务执行与存储逻辑均未修改。

## 本轮能力

- 扩展内保存、替换、删除用户自己的 Key，测试连接，发送当前管理请求；提供取消、加载、失败和结果状态。
- DeepSeek 仅解析当前指令，返回一个 `interpret_navigation` Tool Call。网站、分类、原生书签均留在本地，解析结果交由本地匹配，不进行第二次模型总结调用。
- 查询：网站名称／URL／分类匹配，分类计数及空分类，已授权加载的原生书签名称／URL 关键词查找。关键词空格分隔时按任一词匹配。没有向量索引或自动语义分类，含糊目标可能需要用户重新描述。
- 计划：分类新建／重命名／删除空分类，网站新增／编辑／删除／移动。按当前数据解析稳定 ID，展示来源、目标、字段、影响数量与待确认状态。用户点击「确认执行」后才修改本地网站／分类；书签支持单条链接新增／改名及网址／移动／删除，不支持文件夹写入或多步操作。编辑只修改名称／网址并保留未指定字段，分类参数仅筛选来源；跨分类需生成单独的移动计划。
- 未匹配或重名时明确报错；使用完整网址可区分同名网站，仍重复则要求先在管理界面区分。URL 复用已有 `validateWebsiteUrl`；名称长度、保留名称、分类引用和非空分类删除限制在本地校验。
- 查询、待确认计划、执行结果分开呈现。支持「确认执行」和「取消」；关闭面板或修改指令会放弃待确认计划。删除非空分类继续拒绝，不自动移动或删除内部网站。书签删除显示名称、网址、文件夹及可能同步到其他设备的提示。
- 不支持代码执行、文件访问、网页浏览、搜索历史、对话持久化、批量操作或自主 Agent。

## 第二轮执行边界

`AiPlan` 的稳定目标 ID、新建 ID 及完整导航基线都由本地生成，模型 Schema 不接受这些字段。预览先通过现有 `addCategory / renameCategory / deleteCategory / addWebsite / editWebsite / deleteWebsite` 进行纯投影校验，展示目标、原网址、名称前后值、来源／目标分类及影响范围；这一步不保存数据。移动网站复用 `editWebsite`，按已有规则维护来源及目标排序，保留其他网站的名称、URL、图标和分类。

只有用户确认事件才调用 `executeAiPlan`：同一计划仅尝试一次，Web Locks 将同源 AI 确认串行化；复用已有数据活动检查阻止当前页／其他已响应标签页的未保存修改。锁内通过现有偏好更新回调重读数据，拒绝导航基线不一致、目标失效、存储不可读或当前未保存的计划，再按稳定 ID 调用现有业务函数。排队时可取消，写入前再检查取消信号；没有自动确认或自动写入重试。缺少安全锁能力时明确拒绝执行，管理页面仍可使用。

Web Locks 只协调 AI 确认，不将现有同步偏好存储宣称为跨所有页面写入者的数据库事务；普通管理沿用既有同步更新路径。基线覆盖导航数据和排序，其他页面修改后应重新生成预览。未涉及导航的主题或 Key 更新不改变导航基线；Key 变化仍会取消请求并清空计划。

执行复用 v2 偏好保存、未知字段保留、跨标签同步与保存状态，不另建数据库或存储键。保存成功才显示成功。保存失败保留本页未保存修改，明确显示「已应用但尚未保存」，原计划不可再次确认；可通过既有未保存提示手动重试保存（不重发模型请求或重新创建），成功后反馈才更新。验证失败或取消不会提交本次业务修改。

## 第三轮原生书签执行边界

沿用同一工具和确认组件，`create_bookmark / edit_bookmark / move_bookmark / delete_bookmark` 的 scope 固定为 bookmarks。`target` 为原名或完整网址，可选 `sourceFolder` 按来源文件夹名／完整路径消歧；`category` 仅用于新增／移动的目标文件夹。完整路径采用书签树显示的「书签工具栏 / 工作」形式。所有匹配在本地完成；HTTP(S) 目标网址按浏览器 URL 规范化后精确匹配，不折叠路径大小写。重名、缺参、目标不存在或不可写均拒绝生成可执行计划。新增必须提供名称、HTTP(S) 完整网址及已有目标文件夹，不推测网站地址或自动建文件夹。编辑仅修改指定名称／网址，保留未指定字段和原生空标题；特殊协议书签仅支持改名，禁止新增或改成危险协议。

`AiPlan.bookmark` 包含本地解析的原生 ID、受限单链接命令和原始状态基线。基线包括书签名称／原生标题／URL／parentId／节点类型、来源及目标文件夹祖先链和保护属性；新增还比较目标文件夹子 ID，阻止并发确认重复创建。无关链接改名不会使现有编辑计划失效。可见书签事件会立即标记相关旧计划；执行时仍必须重新读取原生树，不能仅依赖 UI 的过期提示。

仅确认事件进入书签 store 的 `executePlan`。同一计划只尝试一次，同源 Web Locks 串行化 AI 书签确认，复用现有 `writeBookmark` 能力判断和原生 writer。执行前重查权限／类型／稳定 ID／原始字段／文件夹；禁止文件夹、受保护节点、排序和递归删除。仅调用 bookmarks.create/update/move/remove，不调用 removeTree。原生写入无法撤回，执行期间等待核对结果，不提供会误报「未修改」的中途取消；待确认时仍可取消且零写入。没有自动重试，浏览器 API 不提供跨所有原生写入者的原子事务，外部并发变化仍可能使结果核对失败，需检查实际书签后重新生成。

创建检查浏览器返回的新 ID，所有操作在原生 API 返回后重新读取树，核对实际名称、URL、父文件夹或删除结果，才显示成功。失败／结果无法确认时保留错误，不自动补写或回滚。现有原生事件及 store 刷新更新导航书签树，不写网站偏好或建立第二份持久化数据。沿用可选 bookmarks 权限，不增加浏览器权限；缺少授权、API 不可用及 Web 预览均明确拒绝原生写入。

## API 与最小传输

使用固定官方 `https://api.deepseek.com/chat/completions`、`deepseek-flash`，关闭 thinking，单次非流式响应，max_tokens 1200、temperature 0。普通 Tool Calls + 本地 Schema 校验，不依赖 Beta strict；拒绝未知字段、非法枚举、多工具调用、截断结果、无工具响应和超长内容。模型文字不会作为 HTML、代码或存储指令执行。

请求只含固定系统规则、工具 Schema 与用户当前输入。**没有收藏集合、书签树、历史指令、浏览历史、壁纸或偏好上下文**。用户在指令中主动写入的名称、网址等会随该条指令发送，请勿输入无关敏感信息。连接测试只发送固定的分类查询示例，不发送真实数据；会产生少量 API 用量。关闭助手清除输入及结果，取消在途请求，迟到结果不回填。

请求固定 POST、omit credentials、no-referrer、no-store、禁止重定向、30 秒超时；不自动重试计费请求，不新增代理或后端。区分认证／访问拒绝、余额、限流、网络／超时、参数、服务和不合法响应；不展示服务端原始错误、Header 或密钥。

依据 2026-10-23 核对的 DeepSeek 官方 [模型说明](https://api-docs.deepseek.com/quick_start/pricing/)、[Tool Calls](https://api-docs.deepseek.com/guides/tool_calls/)、[Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/) 与 [错误码](https://api-docs.deepseek.com/quick_start/error_codes/)。模型及接口可能调整，后续应先核对官方文档，不引入模型选择系统。

## Key 与扩展边界

- 扩展 `src/ai.ts` 将 Key 存在独立的 `browser.storage.local['fff-start:deepseek-key:v1']`；不使用 storage.sync、localStorage 或业务偏好。现有备份只读偏好及业务资源，不读取这个存储项。密钥属于浏览器本地存储，未宣称系统钥匙串级加密保护。
- 配置框为 password，不提供显示按钮；保存后清空，不将已保存 Key 回填到界面。AIService 仅向 UI 暴露是否配置，实际 Key 只在请求适配层读取并放入官方 API 的 Authorization Header。不打印日志或遥测。
- 存储失败有明确反馈；Key 变化通知所有打开的助手取消旧请求、清理旧结果。删除后无法继续发送。
- 只增加 `https://api.deepseek.com/*` host_permission；沿用 MV3 自身脚本 CSP，不加入远程脚本、eval 或全站权限。
- Firefox 增加可选 `authenticationInfo` 数据传输声明，首次测试／发送时在用户动作中调用数据同意请求；不允许则不发请求，不影响导航。公共 WXT 类型尚缺此 Firefox 字段，局部交叉类型描述官方字段。机制参考 [Mozilla 文档](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)。指令不自动附加书签数据；现有可选 bookmarks 授权及写通道不变。
- Web 仅显示开发预览，未注入正式 AiService，不能保存 Key 或发 AI 请求。自动化可注入测试专用服务和隔离测试存储，生产 Web 没有该测试代码。

## 实现与验证

- `packages/core/src/ai.ts`：官方请求、服务端错误映射、Schema、本地匹配、声明性计划及业务纯投影。
- `packages/core/src/bookmarks.ts`：单条书签基线、确认执行、原生结果核对；沿用现有 writer 与监听。
- `apps/extension/src/ai.ts`：扩展独立 Key 存储与 Firefox 同意适配。
- `src/lib/use-preferences.ts`：确认事件的受控执行入口，复用偏好存储和保存反馈。
- `src/components/ai-assistant.tsx`：配置、确认、执行反馈与离开／聚焦句柄；`src/start-page.tsx`：唯一模式和统一切换入口；`src/components/primary-island.tsx`：持续挂载外壳和三态形变。
- `tests/ai.spec.ts`：存储与网络异常、Schema、目标唯一性、预览零写入、七种操作、持久化、过期计划、跨标签竞争、重复确认、保存失败及显式重试、书签写入计数为零、最小请求、配置生命周期及窄屏双主题。

```sh
pnpm exec playwright test --config playwright.ai.config.ts --project chromium
pnpm exec playwright test --config playwright.ai.config.ts --project firefox
```

`tests/ai-island.spec.ts` 覆盖实例／输入／选区保留、直接切换、快速反向、IME 延后、非模态焦点、双主题窄屏／窗口变化／reduced-motion 和秒单位形变。`tests/ai-bookmarks.spec.ts` 补充书签 Schema、四种写入、精确消歧、过期计划、取消、重复确认、权限及未确认结果失败；Web 注入的书签适配器明确属于模拟测试。独立 loopback 5192、单 worker、两浏览器分批；证据放 `.output/ai/`。

双端扩展构建后可执行 `node tooling/check-ai-bookmarks.mjs`：使用全新临时浏览器配置、测试副本 manifest 授予 bookmarks 权限，在真实原生 API 中建立专用测试文件夹，验证新增、名称与网址编辑、移动、删除、取消、重复确认、事件同步、外部修改过期及刷新持久化。仅删除此临时配置中的专用测试文件夹，不接触现有浏览器配置。模型响应模拟；Firefox 的网络及 authenticationInfo 同意模拟，正式可选 bookmarks 授权提示仍需手工验收。证据在 `.output/ai-bookmarks/`。模拟响应不等于真实 DeepSeek API 已验证。真实 Key、Firefox 原生数据同意提示、Zen／Nightly／Chromium 桌面视觉和系统 IME 需实机验收，不能由 Web 预览替代。
