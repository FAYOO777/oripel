# Oripel

一个本地优先的浏览器新标签页扩展。把搜索、常用网站、原生书签和起始页助手 **Pel** 放在同一个起始页，无账号，无自建后端。

目前仍在开发中，需从源码构建并本地加载。

## 功能

- **搜索**：支持切换搜索引擎、直达网址以及本地检索网站与书签。
- **网站与书签**：按分类整理常用网站，授权后可直接管理浏览器原生书签。
- **Pel**：通过对话查询和整理本地内容，所有修改需手动确认；需自备 API Key（目前支持 DeepSeek）。
- **个性化**：支持深浅主题、布局宽度、背景壁纸与字标等外观自定义。
- **隐私与备份**：数据保存在本机，支持导出和预检 `.oripelbackup` 备份文件。

## 构建与加载

环境要求：Node.js 24、pnpm 10.34.7。

```sh
pnpm install --frozen-lockfile
pnpm build:extension                               # Firefox
pnpm --filter @oripel/extension build:chromium     # Chrome
```

| 浏览器  | 本地加载方式                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| Firefox | 打开 `about:debugging#/runtime/this-firefox`，临时加载 `apps/extension/.output/firefox-mv3/manifest.json`           |
| Chrome  | 打开 `chrome://extensions`，开启开发者模式，点击「加载未打包的扩展程序」并选择 `apps/extension/.output/chrome-mv3/` |

## 本地开发

```sh
pnpm --filter @oripel/web dev --host 127.0.0.1   # 启动 Web 预览
pnpm dev:ai                                      # 仅限本地 Vite dev：启用 DeepSeek 固定转发与独立 dev Key 存储（不进生产包）
pnpm check                                       # 类型、ESLint 与 Prettier 检查
pnpm build:web                                   # 构建 Web 预览产物
```

`apps/web` 仅用于界面开发与测试，正式产品为 `apps/extension`。

## 目录与职责

```text
apps/extension/  浏览器扩展入口与原生 API
apps/web/        Vite 开发预览与测试入口
packages/ui/     共用的 React 界面与设计文档
packages/core/   搜索、导航、偏好、备份与 AI 逻辑
tests/           Playwright 测试
tooling/         构建插件与验收脚本
docs/            开发路线与工作流说明
```

## 文档

- **功能**：[搜索](packages/ui/SEARCH.md) · [导航与书签](packages/ui/NAVIGATION.md) · [网站与分类](packages/ui/CONTENT-MANAGEMENT.md) · [名称与图标](packages/ui/IDENTITY.md) · [Pel](packages/ui/AI.md) · [数据备份](packages/ui/BACKUPS.md)
- **界面**：[组件与布局](packages/ui/COMPONENTS.md) · [主题](packages/ui/THEMING.md) · [排版](packages/ui/TYPOGRAPHY.md) · [动效](packages/ui/MOTION.md)
- **开发**：[开发路线](docs/ROADMAP.md) · [开发规范](AGENTS.md) · [扩展 E2E](docs/EXTENSION_E2E.md) · [组件拆解台](docs/COMPONENT_LAB.md) · [AI 评估](docs/AI_EVALUATION.md)

## 商店审核构建 / Store review build

双商店填表、固定工具链与从源码 ZIP 复现 Firefox 构建的命令见 [商店填表与审核说明](docs/STORE_LISTING.md)。See the same section for English reviewer instructions and reproducible build commands. Privacy terms are in [PRIVACY.md](PRIVACY.md).
