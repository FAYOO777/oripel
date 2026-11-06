# Chrome 体验交付

用户在 KubuntuStation 使用专用 Chrome 体验 FFF Start（拟定产品名 Oripel），Firefox 继续作为主力浏览器。ForgeStation 负责开发、验证与交付，KubuntuStation 本地聊天负责安装和更新。该流程不替代 Firefox／Chromium 的正式发布及相关回归要求。

## Forge 交付

每轮需要体验的功能、界面或修复开发完成后，由 Codex 审核并提交，再从明确的提交构建 Chromium 产物。开始和结束时核对 HEAD 与工作区，确保交付源码可追溯。已有构建目录可能过时，不能直接称为最新交付。

- 构建入口：`pnpm --filter @fff/extension build:chromium`，工作目录为 `/root/fff-start`。
- 构建产物：`/root/fff-start/apps/extension/.output/chrome-mv3/`。
- 交付按批次保存在 `/root/fff-start/.output/deliveries/<UTC时间>-<提交短ID>/`，不覆盖已交付批次。
- ZIP 根目录直接包含 `manifest.json` 与完整扩展文件；只打包扩展产物，不包含浏览器配置、用户数据或密钥。
- 同批保留 `delivery.json`、`files.json`、`SHA256SUMS` 与实际检查日志。`delivery.json` 记录源码提交、包路径、包 SHA-256、命令及退出码、实际验证结果和限制；`files.json` 为文件清单，每项含相对路径、大小及 SHA-256。
- 打包后检查 ZIP 完整性，并按文件核对包、冻结副本及本次构建产物。沿用已验证的交付格式，调整前确认本地校验脚本的兼容性。

最终回复必须提供提交 ID、Forge 上交付包和交付记录的绝对路径、包 SHA-256、变化说明、检查结果及未验证项，供用户转交 KubuntuStation 聊天。浏览器回归未运行、环境阻塞和失败不能计为通过；构建成功不等于安装或运行验收通过。纯文档变更无需重新打包。

## KubuntuStation 安装与更新

以下路径及能力来自用户回传的本机验收记录，Forge 侧未直接操作 KubuntuStation。已有 SSH 别名 `forge` 指向 `root@10.200.10.42`。

- 本地用户：`fayoo`；Chrome 启动程序：`/usr/bin/google-chrome`。
- 本地 skill：`/home/fayoo/.codex/skills/fff-start-chrome-preview`。
- 固定扩展目录：`/home/fayoo/.local/share/fff-start-preview/extension`。
- 固定 Chrome 用户数据目录：`/home/fayoo/.local/share/fff-start-preview/chrome-profile`。
- 交付与验收记录：`/home/fayoo/.local/share/fff-start-preview/releases/` 下的对应批次目录。

可在 KubuntuStation 本地聊天中使用 `$fff-start-chrome-preview` 检查当前体验环境，或安装／更新明确提供的 Forge 交付。skill 只负责本机体验流程，不修改 Forge 源码；具体操作以本机 `SKILL.md` 及其 references 为准，不在本仓库复制维护第二套 skill。

首次安装使用开发者模式加载固定扩展目录；本机 KWin 窗口定位与 Spectacle 截图已用于自动完成目录选择。后续更新先暂存校验、保留旧扩展文件，再部署完整文件集合并重新加载原扩展。固定目录与用户配置保持不变，核对实际文件、扩展 ID、页面及后台响应。保留更新当时的设置，不恢复为任何测试预设。不得用卸载重装、修改交付包或 Chrome 内部注册数据替代更新验证。

本机安装记录为 `local-install.json`，更新记录为 `local-update.json`；同版本重部署必须标记为 `same-version-redeploy`。以提交 ID 和包 SHA-256 识别交付，不能只依赖 manifest version。Forge 的 `scout-desktop` 操作 Forge 桌面，不能用作 KubuntuStation 本机安装工具。

## 已回传的验证范围

截至 2026-11-07，用户回传的首个体验交付对应提交 `039ff125d5be0ec3ccb7924fbf19a9eb3c150024`、manifest version `0.1.0`，本机扩展 ID 为 `jbalinnffdffhjdbgmacmfcfnpjhkbej`。具体证据保存在本机批次 `20261106T151519Z-039ff125d5be` 中。

- 已通过：下载与 148 个文件校验、自动加载、新标签页接管、设置刷新与新标签页持久性、后台读取、自然休眠后的消息唤醒、专用浏览器重启及数据保留。
- 已通过：同版本重新拉取、实际替换文件、重新加载及当时设置保留；源和目标为同一提交，不能计为跨版本兼容通过。
- 已回传：skill 校验通过，只读脚本识别同一交付及 148 个文件匹配，并正确拒绝错误摘要输入。
- 尚未验证：跨版本兼容、真实书签、真实 AI 和回滚执行。旧文件备份存在不等于回滚已验证。
- 待观察：页面 DevTools 有表单字段缺少 `id/name` 的提示，尚未确认是否新增；未将其作为本轮安装失败或已修复事项。

后续实际交付按当轮证据更新验证范围，不将这份首轮记录自动视为新版本通过。
