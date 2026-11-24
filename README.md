# Oripel

Oripel 是一个本地优先的浏览器新标签页扩展，把搜索、常用网站、原生书签和 Pel 对话放在同一个起始页。目标浏览器为 Firefox／Zen 与 Chrome／Chromium。

项目内部代号是 **FFF Start**。导航岛默认显示 **Oripel**，标签页默认名为 **Oripel Tab**。当前可从源码构建和体验扩展，浏览器的扩展管理页仍显示 FFF Start。

## 当前能力

- **搜索**：使用 Google、Bing 或 DuckDuckGo，直接访问网址，或在本地查找网站和书签。可调整引擎顺序、默认引擎、打开方式和在线建议。
- **网站与书签**：按分类整理常用网站，支持自定义图标和顺序。授权后可在扩展里管理浏览器原生书签。
- **个性化**：切换主题，调整岛屿尺寸，自定义壁纸、欢迎语、标签页名称、favicon 和导航岛字标及颜色。
- **Pel**：可查询本地内容、讨论草案并预览变更。当前支持网站、分类和单条原生书签的指定操作，以及受限的网站和分类多步计划，写入须经用户明确确认；由你自备 DeepSeek API Key 直连驱动。
- **数据与备份**：导出本地偏好、网站数据和相关图片，也可以预检备份文件。覆盖恢复尚未开放，原生书签、API Key 和 Pel 会话历史各自保存。

功能细节见 [搜索](packages/ui/SEARCH.md)、[导航与书签](packages/ui/NAVIGATION.md)、[网站与分类](packages/ui/CONTENT-MANAGEMENT.md)、[名称与图标](packages/ui/IDENTITY.md)、[Pel](packages/ui/AI.md)和[数据备份](packages/ui/BACKUPS.md)。

## 从源码体验

需要 Node.js 24 和 pnpm 10.34.7。克隆仓库后，在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm build:extension
pnpm --filter @fff/extension build:chromium
```

| 浏览器           | 本地加载方法                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Firefox／Zen     | 打开 `about:debugging#/runtime/this-firefox`，临时加载 `apps/extension/.output/firefox-mv3/manifest.json`。            |
| Chrome／Chromium | 打开 `chrome://extensions` 并开启开发者模式，选择「加载未打包的扩展程序」，加载 `apps/extension/.output/chrome-mv3/`。 |

加载后打开一个新标签页。Firefox 的临时加载在浏览器重启后结束。有现成 Chrome 体验包时，按[体验交付流程](docs/PREVIEW_DELIVERY.md)校验并更新原安装目录。

## 数据和网络

网站、偏好、图片和 Pel 会话记录优先保存在本机。原生书签由浏览器管理，扩展在用户授权后读取和操作。开启在线建议时，符合条件的查询会发送给对应引擎。使用 Pel 时，扩展直连 DeepSeek，只传当前任务所需的数据。API Key 独立保存在扩展本机存储。传输范围与权限见[搜索说明](packages/ui/SEARCH.md)和 [Pel](packages/ui/AI.md)。

## 目录与职责

```text
apps/extension/  WXT 扩展入口、浏览器权限和原生 API
apps/web/        Vite 开发预览、组件拆解台和共享页面测试
packages/ui/     两端共用的 React 界面、组件及设计规范
packages/core/   搜索、导航、偏好、备份和 AI 的共享规则
tests/           Playwright 与功能验证
tooling/         构建及扩展验收工具
docs/            开发路线和工作流程
```

正式产品是浏览器扩展。Web 入口用于开发、组件调试和测试，保留的 PWA 配置用于历史回归。Web 与扩展按来源隔离各自的数据。

## 安装与开发

在仓库根目录启动本机 Web 预览：

```sh
pnpm --filter @fff/web dev --host 127.0.0.1
```

访问终端显示的地址。查看共享组件时，可执行 `pnpm --filter @fff/web dev:lab`，入口和隔离规则见[组件拆解台](docs/COMPONENT_LAB.md)。

## 检查与构建

```sh
pnpm check                       # 类型、ESLint、Prettier
pnpm build:web                   # Web 开发预览产物
pnpm test:e2e:extension:check     # 真实扩展自动化环境预检
```

专项 Playwright 配置位于根目录。优先运行与改动有关的用例，Chromium 和 Firefox 分批、单 worker。真实扩展自动化与桌面实机验收分别见[扩展 E2E](docs/EXTENSION_E2E.md)和 [Scout 桌面](docs/SCOUT_DESKTOP.md)。

## 工作区入口

| 要找什么                          | 从哪里开始                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 产品进度、AI 分阶段目标和暂缓事项 | [开发路线](docs/ROADMAP.md)                                                                                                               |
| UI 组件与样式                     | [组件与布局](packages/ui/COMPONENTS.md)、[主题](packages/ui/THEMING.md)、[排版](packages/ui/TYPOGRAPHY.md)、[动效](packages/ui/MOTION.md) |
| AI 任务对照                       | [AI 评估方法](docs/AI_EVALUATION.md)                                                                                                      |
| 开发协作与交付                    | [开发规范](AGENTS.md)、[Chrome 体验交付](docs/PREVIEW_DELIVERY.md)                                                                        |

Forge 本机的 `.output/INDEX.md` 汇总常用体验包、报告和截图。每个体验批次以交付目录中的 `delivery.json` 为准，按提交和校验值识别。新增任务的证据集中在以任务命名的 `.output/` 子目录。
