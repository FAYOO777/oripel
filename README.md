<div align="center">
  <br />
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/oripel-lockup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/oripel-lockup-light.png">
    <img src="docs/assets/oripel-lockup-light.png" alt="Oripel" height="56">
  </picture>
  <br /><br />
  <p>低噪、低阻力的浏览器起始页，搜索、网站与书签，以及助手 Pel。</p>
  <p>
    <a href="https://chromewebstore.google.com/detail/oripel/jmlmephdcdipbijllillalnfkgcnkkio">Chrome Web Store</a> ·
    <a href="https://addons.mozilla.org/firefox/addon/oripel/">Firefox Add-ons</a> ·
    <a href="https://microsoftedge.microsoft.com/addons/detail/oripel/padjndbediedffnhoekkcmknngibgkfk">Edge Add-ons</a>
  </p>
  <p>
    简体中文 · <a href="README.en.md">English</a> · <a href="CHANGELOG.md#135---2026-12-07">v1.3.5</a> · <a href="LICENSE">MIT</a>
  </p>
  <br />
  <img src="docs/assets/promo-hero-zh.png" alt="Oripel 起始页预览" width="100%">
</div>

---

## 设计与特性

- **回到信息本身，给页面降噪**
  日常只保留搜索、常用网站与浏览器书签，需要总览时一键展开半屏看板；也可以启用独立的 Oripel 书签空间，按自己的方式归类。

- **平滑切换，减少层级与窗口**
  界面围绕「导航岛」与「搜索岛」展开。切到设置岛、唤出 Pel 岛，或展开看板，都在同一片画布上顺滑过渡，不反复跳转或叠满弹窗。

- **随心定制，多种风格**
  12 套配色支持深浅切换，可自由搭配底纹、壁纸、7 套离线字标与左右布局，调整时实时预览。

- **助手 Pel**
  支持接入主流云端模型或本机 Ollama。通过文字或截图，即可添加网站、整理与重命名书签或调整外观；默认关闭，按需开启。

- **简单、纯粹、无打扰**
  中英文界面，无需注册账号，无广告与追踪。

---

## 从源码构建

需要 Node.js 24 与 pnpm 10.34.7。

```sh
pnpm install --frozen-lockfile
pnpm build:extension                              # Firefox
pnpm --filter @oripel/extension build:chromium     # Chrome / Edge
```

<details>
<summary>本地加载到浏览器</summary>

| 浏览器  | 加载路径                                                                                                                      |
| ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Firefox | 打开 `about:debugging#/runtime/this-firefox` → **临时载入附加组件** → 选择 `apps/extension/.output/firefox-mv3/manifest.json` |
| Chrome  | 打开 `chrome://extensions` → 开启开发者模式 → **加载未打包的扩展程序** → 选择 `apps/extension/.output/chrome-mv3/`            |
| Edge    | 打开 `edge://extensions` → 开启开发人员模式 → **加载解压缩的扩展** → 选择 `apps/extension/.output/chrome-mv3/`                |

</details>

---

## 本地开发

```sh
pnpm --filter @oripel/web dev --host 127.0.0.1   # Web UI 预览
pnpm check                                       # 类型、ESLint 与 Prettier 检查
pnpm build:web                                   # 构建 Web 预览产物
```

`apps/web` 仅用于界面开发与自动化测试，正式产品为 `apps/extension`。

### 目录与职责

| 目录              | 职责                                  |
| ----------------- | ------------------------------------- |
| `apps/extension/` | 浏览器扩展入口与原生 API              |
| `apps/web/`       | Vite 开发预览与测试入口               |
| `packages/ui/`    | 共用的 React 界面与设计规范           |
| `packages/core/`  | 搜索、导航、偏好、备份与 Pel 核心逻辑 |
| `tests/`          | Playwright 回归测试                   |
| `tooling/`        | 构建脚本、版本与验收工具              |
| `docs/`           | 路线图、商店上架与工作流文档          |

<details>
<summary>全部设计文档与开发规范</summary>

- **功能**：[搜索](packages/ui/SEARCH.md) · [导航与书签](packages/ui/NAVIGATION.md) · [网站与分类](packages/ui/CONTENT-MANAGEMENT.md) · [名称与图标](packages/ui/IDENTITY.md) · [Pel](packages/ui/AI.md) · [数据备份](packages/ui/BACKUPS.md)
- **界面**：[组件与布局](packages/ui/COMPONENTS.md) · [主题](packages/ui/THEMING.md) · [排版](packages/ui/TYPOGRAPHY.md) · [动效](packages/ui/MOTION.md)
- **工程**：[开发路线](docs/ROADMAP.md) · [开发规范](AGENTS.md) · [商店审核构建](docs/STORE_LISTING.md) · [扩展 E2E](docs/EXTENSION_E2E.md) · [组件拆解台](docs/COMPONENT_LAB.md) · [AI 评估](docs/AI_EVALUATION.md)

</details>

---

<p align="center">
  无自建后端 · <a href="PRIVACY.md">隐私政策</a> · <a href="LICENSE">MIT License</a> · <a href="https://github.com/FAYOO777/oripel/issues">问题反馈</a>
</p>
