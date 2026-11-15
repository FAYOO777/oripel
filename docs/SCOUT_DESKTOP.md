# Scout 桌面操作与中文输入

本文是 FFF Start 在 Scout 桌面实机检查时的持久操作约定。项目规则入口为 [AGENTS.md](../AGENTS.md)，本地 MCP 适配层的可复现源码为 [tooling/scout-desktop](../tooling/scout-desktop/)。不依赖旧聊天中对窗口 ID、进程 ID、已授权状态或当前页面的描述。

## 主机与会话

实际链路：**MintStation 的 Codex 桌面端 → SSH → ForgeStation 的 Codex 执行环境 → scout-desktop MCP → scout 的 GNOME Wayland 桌面**。

`scout-desktop` 运行在 ForgeStation，并以 scout 用户访问其桌面会话。不要把 MintStation 的本地 MCP 设置、浏览器或桌面当成测试目标。也不要仅根据重启本地客户端推断远端 MCP 已重启。

当前 ForgeStation 启动入口为 `/usr/local/bin/scout-desktop-mcp`，保留原 scout 用户和会话环境后运行 `/usr/bin/python3 /usr/local/lib/scout-desktop/utf8_proxy.py`。适配层再启动原始 `/home/scout/.local/bin/computer-use-linux mcp`。适配层不修改上游源码、二进制或 Codex 私有配置。

## 与 Xvfb 自动化的边界

本路径使用现有 GNOME Wayland 桌面，适合浏览器前台、地址栏及原生窗口的实机观察；不依赖 Xvfb，也不寻找旧环境中的 `dev` 用户。业务任务需要实机证据时先沿用本文件的窗口查询与隔离配置约定，不因自动化套件缺少 Xvfb 而临时安装或修复桌面。

[隔离扩展自动化](EXTENSION_E2E.md) 是另一条路径，使用独立 Xvfb、Xauthority 和测试 Profile。`pnpm test:e2e:extension:check` 只读检查该路径的条件，不检测或修复 Scout 会话；不得自动把 X11 驱动切换到用户桌面。

窗口列表为空时，先区分「当前没有应用窗口」和「接口确实不可用」。专用 GNOME Shell 扩展接口返回空数组后，工具可能回退至 Introspect 并得到 AccessDenied；单凭该回退错误不足以判断专用接口或整个 Scout 不可用。结合当前工具诊断核实；确需启动测试浏览器时使用隔离配置，再重新查询窗口。不为此自动修改 GNOME 权限、重新登录或重启用户应用。

## 默认操作方式

1. 每个需要桌面操作的回合先按应用或窗口限定 `get_app_state`，默认 `include_screenshot: false`。页面未知时再获取必要截图；桌面全树和重复截图不是默认检查步骤。
2. 使用新鲜的窗口查询核对目标，再聚焦具体输入框。可见控件与语义定位可用时不盲猜坐标，不沿用历史窗口 ID。中文输入需要目标应用已暴露可读、可编辑的聚焦控件。
3. 中英文混合内容直接调用 `type_text({window_id: 当前窗口ID, text: 原始UTF8文本})`。不要先尝试已知会失败的中文键盘模拟，也不要自行编码、分段转义或建立临时 Chrome 页面。
4. 适配层按 `set_value → wl-copy + Ctrl+V` 自动选择可用路径，默认只返回 `ok`、`method`、`verified`、窗口和长度／耗时信息，不回显输入正文、截图或树。`verified: true` 表示已精确读回核验，不再为同一次输入读取全树或截图。截图和树只在明确请求时附带。
5. 填入、发送请求和确认执行是不同动作。只在用户授权范围内继续；不得为输入测试发送 AI 请求或点击业务确认。需要验证业务写入时仍使用隔离浏览器配置和专用测试数据。

英文 ASCII 输入和其他工具原样转发。含非 ASCII 的请求通过 AT-SPI `Collection.GetMatches` 查找目标进程的聚焦可编辑控件，不遍历完整页面树。直接写入使用 AT-SPI `EditableText.SetTextContents`，根据原选区和光标保留插入语义；没有接口或干净拒绝时才进入剪贴板回退。原生写入结果不确定或字段已变化时，不再粘贴或自动重试。

剪贴板回退将 UTF-8 文本通过 stdin 交给 `wl-copy --paste-once --type text/plain;charset=utf-8`，再通过上游工具发送 `Ctrl+V`。它会替换当前剪贴板，不读取或归档原剪贴板内容。密码框、终端、不透明控件、多个选区及歧义目标不使用此回退。焦点或内容改变时停止；不安装全局按键钩子或后台输入循环，原生事件与人工操作之间不宣称有原子隔离。

## Chrome 与连接排错

- 首先检查工具说明。新版 `type_text` 应明确包含 `Non-ASCII automatically tries AT-SPI set_value, then wl-copy + Ctrl+V`。适配层在 MCP `initialize.instructions` 中还会自动提供主机拓扑、UTF-8 输入方式和精简观察规则，并保留上游初始化信息。
- 仅看到窗口／菜单外壳时，可在用户授权下通过 `chrome://accessibility` 开启 Native accessibility API support 和 Web accessibility，再核对目标字段。若暂时无法开启，再评估启动参数 `--force-renderer-accessibility`；不为此擅自重启或关闭用户浏览器。系统无障碍已开启并不表示 Chrome 网页控件已暴露。
- 2026-10-25 的 Chrome 实测暴露 Text，但没有 EditableText，因此实际使用剪贴板路径。不要把历史结果推广为所有版本都不支持直接写入；适配层每次检查当前接口。
- 新版未加载时，重新连接 **ForgeStation 对应的** MCP／远程执行连接，再检查工具说明和远端进程命令是否包含 `utf8_proxy.py`。已有 MCP 进程不会因启动脚本变化而自动替换；不需要为此重启 Chrome、GNOME 或整台主机。
- 新建远端 MCP 输入会话可能出现 GNOME Remote Desktop 的正常授权提示，不能绕过授权。不要把等待授权误判为中文文本故障，不反复发送输入请求。

本方案验证 UTF-8 文字填入与粘贴；拼音候选、选词及组合输入事件仍属于独立的真实 IME 验收。

## 源码、部署与回退

Git 中的 [utf8_proxy.py](../tooling/scout-desktop/utf8_proxy.py)、[test_utf8_proxy.py](../tooling/scout-desktop/test_utf8_proxy.py)、[live_check.py](../tooling/scout-desktop/live_check.py) 和[启动脚本](../tooling/scout-desktop/scout-desktop-mcp)是版本化源码。ForgeStation 的 `/usr/local/lib/scout-desktop/` 是运行副本，修改时须同步并检查 diff。主机本地 `/usr/local/lib/scout-desktop/README.md` 只作为本文的安装与回退入口，不重复维护产品约定。

在 ForgeStation 的 `/root/fff-start` 中执行定向单元检查：

```sh
/usr/bin/python3 -m unittest discover -s tooling/scout-desktop -p 'test_*.py' -v
```

部署仅更新上述三个同名运行文件，不覆盖上游程序、启动环境或私有配置。先备份现有运行文件至 `.output/` 中新的任务目录，再复制、核对字节和执行同一单元检查。首次部署时另行核对启动脚本已指向适配层；不要用重建整份 MCP 配置替代局部更新。

`live_check.py` 是显式运行的诊断脚本，不会自动执行。只有当前 Chrome 的 FFF Start「管理请求」输入框已聚焦且得到用户授权时才可运行：它进行中英混合输入、英文转发及窗口聚焦检查，不发送请求；只有焦点和内容仍符合预期时才恢复原草稿与选区。无需为本次纯文档／初始化说明变更重复操作用户草稿。

回退主机启动方式时，使用 `/usr/local/lib/scout-desktop/scout-desktop-mcp.original` 恢复 `/usr/local/bin/scout-desktop-mcp` 并保留可执行权限，再重连对应远端 MCP。源码更新的回退使用部署前的运行文件备份。仅停止确认属于本任务的进程，不停止用户的 Chrome、桌面或其他 MCP 会话。

## 已记录的验证与测量边界

2026-10-25 的混合输入 `中文输入测试 OpenAI 2026：创建网站，不执行。` 通过真实 Chrome 验证，原草稿恢复，未发送请求。该次操作使用一次 `wl-copy`、一次粘贴和一次成功的最终文字核验，0 张截图、0 次完整树读取；响应 MCP result 为 225 UTF-8 字节，耗时 343 ms。这些是当次观测，不是性能保证或 Token 节省数。

原始报告保存在 `.output/scout-desktop-input-20261025/live-report.json`；该目录为本机证据，不作为 Git 可恢复文件。首次实测的混合输入已通过，但客户端错误处理异步英文响应，随后修正并完成回归。正常授权排错期间有一次截图，不计入上述混合输入操作。

没有采集模型实际 Token 用量，所以不报告节省多少 Token 或百分比。今后只报告实际采集的调用数、截图／树次数、响应大小、耗时和结果；若取得实际 Token 计量，再明确采样范围与比较条件。
