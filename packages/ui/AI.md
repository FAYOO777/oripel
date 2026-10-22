# DeepSeek AI 助手：查询、计划与确认执行

正式入口在导航岛的「AI 助手」。复用 Radix Dialog、ScrollArea 和现有表单组件，独立圆角面板不改变搜索岛或设置岛尺寸。窄屏从资源导航进入，关闭回到可见入口或搜索框。主题与 reduced-motion 沿用共享样式，不增加聊天框架或动画参数。

## 本轮能力

- 扩展内保存、替换、删除用户自己的 Key，测试连接，发送当前管理请求；提供取消、加载、失败和结果状态。
- DeepSeek 仅解析当前指令，返回一个 `interpret_navigation` Tool Call。网站、分类、原生书签均留在本地，解析结果交由本地匹配，不进行第二次模型总结调用。
- 查询：网站名称／URL／分类匹配，分类计数及空分类，已授权加载的原生书签名称／URL 关键词查找。关键词空格分隔时按任一词匹配。没有向量索引或自动语义分类，含糊目标可能需要用户重新描述。
- 计划：分类新建／重命名／删除空分类，网站新增／编辑／删除／移动。按当前数据解析稳定 ID，展示来源、目标、字段、影响数量与待确认状态。用户点击「确认执行」后才修改本地网站／分类；不支持书签写计划或多步操作。编辑只修改名称／网址并保留未指定字段，分类参数仅筛选来源；跨分类需生成单独的移动计划。
- 未匹配或重名时明确报错；使用完整网址可区分同名网站，仍重复则要求先在管理界面区分。URL 复用已有 `validateWebsiteUrl`；名称长度、保留名称、分类引用和非空分类删除限制在本地校验。
- 查询、待确认计划、执行结果分开呈现。支持「确认执行」和「取消」；关闭面板或修改指令会放弃待确认计划。删除非空分类继续拒绝，不自动移动或删除内部网站。原生书签只读，不接入写 API。
- 不支持代码执行、文件访问、网页浏览、搜索历史、对话持久化、批量操作或自主 Agent。

## 第二轮执行边界

`AiPlan` 的稳定目标 ID、新建 ID 及完整导航基线都由本地生成，模型 Schema 不接受这些字段。预览先通过现有 `addCategory / renameCategory / deleteCategory / addWebsite / editWebsite / deleteWebsite` 进行纯投影校验，展示目标、原网址、名称前后值、来源／目标分类及影响范围；这一步不保存数据。移动网站复用 `editWebsite`，按已有规则维护来源及目标排序，保留其他网站的名称、URL、图标和分类。

只有用户确认事件才调用 `executeAiPlan`：同一计划仅尝试一次，Web Locks 将同源 AI 确认串行化；复用已有数据活动检查阻止当前页／其他已响应标签页的未保存修改。锁内通过现有偏好更新回调重读数据，拒绝导航基线不一致、目标失效、存储不可读或当前未保存的计划，再按稳定 ID 调用现有业务函数。排队时可取消，写入前再检查取消信号；没有自动确认或自动写入重试。缺少安全锁能力时明确拒绝执行，管理页面仍可使用。

Web Locks 只协调 AI 确认，不将现有同步偏好存储宣称为跨所有页面写入者的数据库事务；普通管理沿用既有同步更新路径。基线覆盖导航数据和排序，其他页面修改后应重新生成预览。未涉及导航的主题或 Key 更新不改变导航基线；Key 变化仍会取消请求并清空计划。

执行复用 v2 偏好保存、未知字段保留、跨标签同步与保存状态，不另建数据库或存储键。保存成功才显示成功。保存失败保留本页未保存修改，明确显示「已应用但尚未保存」，原计划不可再次确认；可通过既有未保存提示手动重试保存（不重发模型请求或重新创建），成功后反馈才更新。验证失败或取消不会提交本次业务修改。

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
- `apps/extension/src/ai.ts`：扩展独立 Key 存储与 Firefox 同意适配。
- `src/lib/use-preferences.ts`：确认事件的受控执行入口，复用偏好存储和保存反馈。
- `src/components/ai-assistant.tsx`：配置、确认和执行反馈；`src/start-page.tsx`：唯一实例及导航入口。
- `tests/ai.spec.ts`：存储与网络异常、Schema、目标唯一性、预览零写入、七种操作、持久化、过期计划、跨标签竞争、重复确认、保存失败及显式重试、书签写入计数为零、最小请求、配置生命周期及窄屏双主题。

```sh
pnpm exec playwright test --config playwright.ai.config.ts --project chromium
pnpm exec playwright test --config playwright.ai.config.ts --project firefox
```

独立 loopback 5192、单 worker、两浏览器分批；证据放 `.output/ai/`。模拟响应不等于真实 DeepSeek API 已验证。真实 Key、Firefox 原生数据同意提示、Zen／Nightly／Chromium 桌面视觉和系统 IME 需实机验收，不能由 Web 预览替代。
