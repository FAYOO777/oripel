# AI 导航任务评估

运行 `node tooling/ai-evaluation/run.mjs` 可重放固定模拟集。脚本复用正式服务的请求构造、工具校验、有限上下文及本地预览，只访问虚构目录。报告含每轮结构化响应、预期操作覆盖、澄清、猜测、遗漏、本地计划和通过状态。脚本不执行计划。

## 候选

| 组合                   | 适用任务           | 请求方式                                                |
| ---------------------- | ------------------ | ------------------------------------------------------- |
| Flash 关闭思考（基线） | 全部               | `deepseek-flash`，具名工具                              |
| Pro 关闭思考           | 同一批全部任务     | `deepseek-v4-pro`，具名工具                             |
| Flash Plan 开启思考    | 同批中的 Plan 子集 | `deepseek-flash`，同一个 Plan 工具，`tool_choice: auto` |

DeepSeek 的 Chat Completions 文档说明，在思考模式下使用具名或 `required` 的 `tool_choice` 会返回 HTTP 400。候选只调整评估请求，`auto` 仍需通过现有单工具、Schema 和本地计划校验。正式请求继续使用 Flash、关闭思考。[Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)

## 重放和采集

- `node tooling/ai-evaluation/run.mjs --requests` 会在 JSON 报告中附上虚构请求体，包含实际工具定义和限长摘要，无认证头。
- `node tooling/ai-evaluation/run.mjs --replay captures.json --requests` 用已有的响应采集记录重放，按真实前轮响应重建补充上下文。记录是以 `组合/案例ID/轮次` 为键的 JSON 对象，每项填写 `body`（响应 JSON，或粘贴的非 JSON 本文）、`status`（HTTP 状态）和 `elapsedMs`（从发送到读完的毫秒数）。超时记录填 `timeout: true` 及耗时。缺失的记录明确标记为 `missing-capture`。使用 `--requests` 时会同时输出每个案例首个缺失轮次的请求体。
- 采集只在另行确认测试凭据和费用后进行，顺序调用，每轮保留现行 30 秒超时和输出 token 上限，使用同一组虚构指令与资料，不重试或额外访问目标网址。将响应保存在隔离证据目录。默认离线模式不会联网、读取凭据或输出模型推理内容。
- 显式联机模式：`node tooling/ai-evaluation/run.mjs --live` 默认读取 `~/.config/oripel/dev-deepseek.key`（可用 `ORIPEL_DEV_DEEPSEEK_KEY_FILE` 或 `--key-file <path>` 覆盖），默认仅跑 `flash-off` 基线且排除 `probe-*`（可用 `--profile <name>`、`--all-profiles`、`--case <id>` 控制范围），按顺序直连 `https://api.deepseek.com/chat/completions` 并将脱敏后的 `captures.json` 与 `report.json` 保存至 `.output/ai-eval/<UTC时间>/`（不落盘 Key、认证头或 `reasoning_content`）。执行 `--live` 前请确认测试凭据与额度预算。
- 费用为服务端报告的输入／输出 token 按文档峰时未命中缓存价估算。当期每百万 token 取 Flash 输入 USD 0.30、输出 USD 1.20，Pro 输入 USD 1.32、输出 USD 3.96。缺失用量或耗时单独省略，真实采集前重新核对价格及预算。[Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/)

## 本轮结论

模拟集覆盖单步、完整多步 Plan、补充网址、未绑定指代、同名歧义、缺少网址、只规划与超出范围。探针模拟超时、无工具回复、猜测网址／指代和遗漏步骤。模拟验证揭示了单次操作可能接受模型臆造的网址。新增本地网址来源校验，在缺少网址时澄清，猜测网址不会进入补充上下文。

遗漏探针说明结构合法的部分 Plan 仍可能通过本地编译。评估会按期望操作识别遗漏；本地编译本身无法从任意中文指令可靠反推全部语义要求。该项留作候选对比的必测项。

本轮使用固定模拟响应，未发起真实调用。Flash 与 Pro 的任务质量、响应时间、实际费用及 thinking 的真实兼容性仍待验证。
