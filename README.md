<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/oripel-lockup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/oripel-lockup-light.png">
    <img src="docs/assets/oripel-lockup-light.png" alt="Oripel" height="64">
  </picture>
</h1>

一个本地优先的浏览器新标签页扩展，把搜索、常用网站和浏览器书签放在同一个起始页。

简体中文 · [English](README.en.md)

[v1.3.2](CHANGELOG.md#132---2026-12-06) · [MIT License](LICENSE) · Chrome / Firefox / Edge

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/home-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/home-light.png">
  <img src="docs/assets/home-light.png" alt="Oripel 起始页，左侧是导航岛，中央是搜索岛" width="1280">
</picture>

| 半屏分类看板                                                | 12 套主题与实时预览                                            |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| ![导航岛展开为半屏分类看板](docs/assets/expanded-board.png) | ![设置中的主题选择与实时预览](docs/assets/settings-themes.png) |

## 安装

| 商店                                                                                                                | 状态   |
| ------------------------------------------------------------------------------------------------------------------- | ------ |
| [Chrome Web Store](https://chromewebstore.google.com/detail/oripel/jmlmephdcdipbijllillalnfkgcnkkio)                | 已上架 |
| [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/oripel/)                                                 | 已上架 |
| [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/oripel/padjndbediedffnhoekkcmknngibgkfk) | 已上架 |

### 从源码构建与本地加载

使用 Node.js 24 和 pnpm 10.34.7。在仓库根目录安装依赖并构建目标浏览器的扩展。

```sh
pnpm install --frozen-lockfile
pnpm build:extension                              # Firefox
pnpm --filter @oripel/extension build:chromium     # Chrome / Edge
```

| 浏览器  | 本地加载方式                                                                                                                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Firefox | 打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件」，选择 `apps/extension/.output/firefox-mv3/manifest.json`。 |
| Chrome  | 打开 `chrome://extensions`，开启开发者模式，点击「加载未打包的扩展程序」，选择 `apps/extension/.output/chrome-mv3/`。             |
| Edge    | 打开 `edge://extensions`，开启开发人员模式，点击「加载解压缩的扩展」，选择 `apps/extension/.output/chrome-mv3/`。                 |

加载后打开一个新标签页，即可进入 Oripel。

## 核心特性

- **搜索岛**支持切换搜索引擎、直达网址，也能检索本地网站和书签。
- **导航岛**按分类展示常用网站，可展开半屏看板浏览全部分类。
- **原生书签**经授权后可直接查看和整理当前浏览器的书签。
- **个性化**包括 12 套支持深浅模式的主题、底纹、壁纸和 7 套离线字标，可在设置中实时预览外观。
- **首次使用**时可从欢迎卡直接开始，也可选择 4 步导览。
- **中英文界面**支持「跟随系统 / 简体中文 / English」，可在「使用偏好 → 通用」即时切换语言或重新查看导览。
- **Pel** 是可选的起始页助手，使用你自己的 DeepSeek API Key 查询和整理本地内容；支持网站、分类与原生书签的多步确认整理、深度思考和本地用量统计。修改需经你确认。
- **本地数据与备份**无需 Oripel 账号。设置和网站目录可导出至 `.oripelbackup`，并在恢复前预检。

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

- **功能** · [搜索](packages/ui/SEARCH.md) · [导航与书签](packages/ui/NAVIGATION.md) · [网站与分类](packages/ui/CONTENT-MANAGEMENT.md) · [名称与图标](packages/ui/IDENTITY.md) · [Pel](packages/ui/AI.md) · [数据备份](packages/ui/BACKUPS.md)
- **界面** · [组件与布局](packages/ui/COMPONENTS.md) · [主题](packages/ui/THEMING.md) · [排版](packages/ui/TYPOGRAPHY.md) · [动效](packages/ui/MOTION.md)
- **开发** · [开发路线](docs/ROADMAP.md) · [开发规范](AGENTS.md) · [扩展 E2E](docs/EXTENSION_E2E.md) · [组件拆解台](docs/COMPONENT_LAB.md) · [AI 评估](docs/AI_EVALUATION.md)

## 商店审核构建

商店填表、固定工具链与从源码 ZIP 复现 Firefox 构建的命令见 [商店填表与审核说明](docs/STORE_LISTING.md)。

## 隐私与许可

Oripel 没有自建后端。在线搜索建议与 Pel 涉及的数据传输见 [隐私政策](PRIVACY.md)。

项目采用 [MIT 许可](LICENSE)。
