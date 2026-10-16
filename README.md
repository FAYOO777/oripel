# FFF Start

轻量的个人浏览器起始页。当前版本仅初始化工程，Web/PWA 和 Firefox 新标签页扩展共用一个极简占位页面。

## 环境

- Node.js 24（初始化环境为 24.22.0，见 `.node-version`）
- pnpm 10.34.7（由根 `package.json` 的 `packageManager` 固定）
- 开发 VM：FFF-Dev，局域网 IP：192.168.5.112

所有包均为私有 workspace，不发布到 npm。依赖使用精确版本和 `pnpm-lock.yaml`；共同依赖通过 pnpm catalog 统一。
使用 Vite 7 稳定分支，以及满足当前 ESLint 工具链兼容范围的 TypeScript 5.9；不启用 React Compiler 或实验构建选项。

## 目录与职责

```text
apps/
  web/
    public/                    # PWA 和 Apple Touch 占位图标
    src/main.tsx               # Web 挂载入口
    index.html
    vite.config.ts             # React、Tailwind、PWA、局域网预览
  extension/
    src/entrypoints/newtab/     # WXT 新标签页入口
    wxt.config.ts
packages/
  ui/
    src/start-page.tsx          # 两端共用的占位页面
    src/styles.css             # Tailwind 4、主题变量、shadcn 基础样式
    src/lib/utils.ts           # cn() 类名合并工具
    components.json            # shadcn 组件生成目标
  core/
    src/defaults.ts            # 两端共用的默认值
    src/storage.ts             # Dexie 数据库定义
eslint.config.mjs
prettier.config.mjs
tsconfig.base.json
pnpm-workspace.yaml
pnpm-lock.yaml
```

各 workspace 有独立的 `package.json` 和 `tsconfig.json`。两个应用也有 `components.json`，将 shadcn 通用组件指向 `@fff/ui`。
共享包直接导出 TypeScript 源码，由入口应用构建，不增加共享包的打包步骤。

## 安装与开发

在 `/root/fff-start` 执行：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Mint 浏览器访问 <http://192.168.5.112:5173>。
Vite 仅绑定 VM 的局域网 IP，端口固定为 5173；端口被占用时直接报错。
不配置公网部署、端口转发或防火墙规则。VM 地址变化时调整 `apps/web/vite.config.ts`。

## 检查与构建

```sh
pnpm check                  # 所有 workspace 类型检查、ESLint、Prettier
pnpm build:web              # Web 类型检查及生产构建
pnpm build:extension        # WXT 类型生成、类型检查及 Firefox MV3 构建
pnpm build                  # 依次构建两端
pnpm format                 # 格式化源码
```

Web 产物为 `apps/web/dist/`。构建后执行 `pnpm preview`，可在 <http://192.168.5.112:4173> 预览生产产物。

Firefox 扩展产物为 `apps/extension/.output/firefox-mv3/`。
在 Firefox 打开 `about:debugging#/runtime/this-firefox`，选择“临时载入附加组件”，加载产物中的 `manifest.json`，再打开新标签页。
临时加载会在浏览器重启后移除；这里没有签名、上传或发布步骤。

在安装了 Firefox 的开发环境中，可执行 `pnpm dev:extension` 使用 WXT 自动加载和热更新。
Web 开发预览不需要 VM 安装 Firefox。

## PWA 范围

仅 Web 端启用 `vite-plugin-pwa`，生成 manifest、占位图标和 Service Worker。
只预缓存应用自身的构建静态资源，清理过期预缓存；不缓存搜索结果、外部网站或用户背景。
导航回退仅匹配 `/` 与 `/index.html`。更新沿用等待激活流程，关闭旧页面后新版本生效，不强制刷新。
开发模式关闭 Service Worker，避免干扰热更新。扩展不注册 Web Service Worker。

局域网 HTTP 地址适合页面开发预览，但不属于安全上下文，不能验证 Service Worker 注册和完整 PWA 安装体验。
这部分应使用 VM 本机 `localhost` 的生产预览，或后续配置可信 HTTPS 的局域网环境验证；本轮不配置 HTTPS。

## 共享组件与存储

`packages/ui` 已配置 shadcn/ui 的 `new-york` 样式、主题变量、别名、`cn()`、CVA 和动画样式，暂未生成业务组件。
按需添加组件：

```sh
pnpm --filter @fff/ui ui add button
```

组件保存在 `packages/ui/src/components/`，Web 与扩展都通过 `@fff/ui/components/...` 引用。
仅在具体组件需要时增加 Radix 或 Lucide 依赖。

`@fff/core/storage` 导出 Dexie 实例 `db`，数据库名为 `fff-start`，版本 1 只有 `settings` 表，以 `key` 为主键，目前只预留 `greeting` 设置。
首次查询才打开数据库；占位页面只读取共享默认值，不创建示例数据，也不在启动时依赖数据库。
后续变更 schema 应新增版本迁移。IndexedDB 按浏览器和来源隔离，Web 与扩展不会自动同步数据。

## 下一步

确认信息架构与移动端交互后，逐步实现侧边栏和搜索，再扩展设置、背景及图标存储。
先确定相应数据结构和迁移方式，再添加数据表与针对持久化行为的测试。
PWA 安装与离线体验需要在安全上下文实测；Firefox 扩展需在目标桌面浏览器临时加载验证。
