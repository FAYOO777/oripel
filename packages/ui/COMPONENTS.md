# 组件复用实验

本轮使用 shadcn/ui 官方 CLI 生成组件源码，采用 `new-york` 配置、Neutral 主题与默认控件样式。组件源码作为项目代码提交，按 shadcn 的分发方式复用。

生成命令（CLI 版本固定为项目依赖中的 4.21.5）：

```sh
pnpm --filter @fff/ui ui add sidebar input-group collapsible dropdown-menu popover toggle-group avatar aspect-ratio kbd --yes
```

共生成 17 个组件文件和 `use-mobile` hook，包含依赖的 Button、Input、Sheet、Tooltip、Separator、Skeleton、Textarea、Toggle。
官方源码来自 `https://ui.shadcn.com/r/styles/new-york-v4/{name}.json`。
许可原文见 `SHADCN-LICENSE`，来源为 <https://github.com/shadcn-ui/ui/blob/main/LICENSE.md>。

| 页面功能           | 复用组件                                           |
| ------------------ | -------------------------------------------------- |
| 桌面导航及图标栏   | Sidebar、SidebarMenu、SidebarMenuButton            |
| 手机导航抽屉       | Sidebar 内置的 Sheet                               |
| 书签文件夹         | Collapsible、SidebarMenuSub                        |
| 搜索框             | InputGroup、InputGroupInput、InputGroupButton、Kbd |
| 搜索引擎与侧栏模式 | DropdownMenuRadioGroup / RadioItem                 |
| 背景选择           | Popover、ToggleGroup / Item、AspectRatio           |
| 通用按钮与品牌占位 | Button、Avatar                                     |

`resource-sidebar.tsx`、`search-box.tsx`、`background-picker.tsx` 只组合这些组件并连接业务状态，保留原有模拟数据、搜索规则与本地偏好。
原来的组件专用 CSS 已删除。`styles.css` 仅包含官方主题、Tailwind 配置、基础样式以及原有画布背景色。
页面位置、宽度、背景图片和安全区仍需要应用层布局；排版参考官方 Typography 用法。

## 必要适配

保持官方组件默认的尺寸、圆角、描边、阴影和交互状态，只做以下适配：

- `Sidebar` 增加 `temporaryOverlay`：悬停展开时仍仅保留图标栏的布局占位，不挤动搜索画布。
- `Sidebar` 增加 `mobileLabel` 并本地化抽屉说明，提供正确的中文可访问名称。
- `SidebarProvider` 记录移动端的外部触发按钮，Sheet 关闭时归还焦点。应用层区分鼠标与键盘选择侧栏模式，避免鼠标选择后的焦点返回阻止悬停收起。
- `SidebarProvider` 在桌面断点关闭移动抽屉，避免缩回手机宽度后意外重新打开。应用层排除 Portal 菜单的焦点和指针事件，保留真实侧栏区域的悬停行为。
- `SidebarMenuSkeleton` 的随机宽度由 `useMemo` 改为 `useState` 懒初始化，兼容项目的 React purity 检查；显示规则保持不变。
- 图片背景上的 `InputGroup` 使用现有 `bg-background` 语义色作为不透明底色，保证内容可读，不改其默认控件样式。
- 对官方导出的 `buttonVariants`、`toggleVariants` 和 `useSidebar` 配置精确的 Fast Refresh 规则例外；其余 ESLint 检查保持启用。

组件源码经过项目 Prettier 格式化。后续运行 CLI 更新时，应复核上述 Sidebar 适配。

## 比较与回退

实验分支为 `experiment/shadcn-components`。原 V0.1 保留在 `main` 的提交 `b50f037`，本轮不合并到 `main`。
没有未提交变更时，可通过 `git switch main` 切回原界面，通过 `git switch experiment/shadcn-components` 返回本轮界面。

参考：[Sidebar](https://ui.shadcn.com/docs/components/radix/sidebar)、[Input Group](https://ui.shadcn.com/docs/components/radix/input-group)、[Theming](https://ui.shadcn.com/docs/theming)。
