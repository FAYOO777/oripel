# 组件复用与布局检查

当前分支为 `experiment/shadcn-components`，沿用 `2a1986b` 的组件实验；原 V0.1 保留在 `main` 的 `b50f037`。本轮不合并到 `main`。
Web 与 WXT 仍共用 `StartPage`、主题和核心逻辑。

## 初轮检查结论（2a1986b）

已检查两个应用入口、共享页面组合、全部组件文件、主题变量、模拟数据、偏好与搜索逻辑，并在浏览器中对照 2560×1440 页面和移动端抽屉。
已有组件与功能的对应关系合适；主要偏差来自应用层组合：

- 默认 Sidebar 贴边、占据页面宽度，壁纸只覆盖右侧；中央区域相对剩余画布居中。
- 顶部有多余的「常用网站」标题，缺少分类标签；网站与书签共用滚动容器。
- InputGroup 本来就只有一层描边，但默认 36px 高，更接近普通表单控件；欢迎语字重较重。
- 外观入口独立放在右下角，侧栏底部显示模式切换，与当前底部设置入口的目标不同。

## 本轮组合与定制

| 页面功能         | 实际复用组件                              | 调整                                                                   |
| ---------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| 固定悬浮导航岛   | Sidebar 的 floating 变体、SidebarMenu     | 使用内置 8px 留边、圆角和边框；保留布局占位，中央区域在剩余画布居中    |
| 手机导航         | Sidebar 内置 Sheet、SidebarTrigger        | 保留焦点约束、关闭后返回焦点及断点处理                                 |
| 常用网站分类     | Tabs / List / Trigger / Content           | 官方默认变体定制为圆角胶囊，沿用已有分类与键盘切换逻辑                 |
| 两个独立滚动区域 | ResizablePanelGroup / Panel / Handle      | 默认网站 60%／书签 40%；拖动或方向键调节高度，每个区域用原生滚动       |
| 书签文件夹       | Collapsible、SidebarMenuSub               | 保留独立展开状态与真实链接                                             |
| 单层搜索岛       | InputGroup / Input / Button               | 宽 540px、高 60px，窄屏自适应；提交按钮使用 ghost 变体，移除快捷键提示 |
| 搜索引擎         | DropdownMenuRadioGroup / RadioItem        | 保留引擎选择、焦点返回、真实搜索与网址跳转                             |
| 底部设置入口     | SidebarFooter、SidebarMenuButton、Popover | 只打开原有背景选项，未开发完整设置中心                                 |
| 背景选项         | ToggleGroup / Item、AspectRatio、Button   | 保留本地图片、纯色和原有偏好保存                                       |
| 分隔线与辅助入口 | Separator、Button                         | 修正底部分隔线因宽度与外边距叠加而越界的问题                           |

布局由应用层组合：壁纸保持全屏；导航岛复用 Sidebar 自带的桌面占位，欢迎语与搜索岛在剩余画布中水平居中；移动端抽屉不占位。
这些规则集中在 `styles.css`，沿用 shadcn 的语义色与圆角变量，补充导航宽度、搜索宽高和阴影变量；没有重写菜单、弹层、抽屉或分隔条的交互。

欢迎语暂定「欢迎回来。」。导航字标 15px、主列表与书签条目 14px、分类与分区标签 13px，保留原有行高与整体密度；书签子项通过较低对比度与文件夹区分。
`Ctrl/Cmd + K` 聚焦功能保留，只移除界面上的提示。

保留旧 `sidebarMode` 偏好字段以兼容现有存储，但本轮界面不读取或修改它，桌面侧栏固定展开。
分类、文件夹与分区高度只在当前页面内维护，不增加持久化系统。

## 官方来源

组件通过项目固定的 shadcn CLI 4.21.5 生成，使用 `new-york`、Neutral 配置：

```sh
# 原实验：17 个组件和 use-mobile hook
pnpm --filter @fff/ui ui add sidebar input-group collapsible dropdown-menu popover toggle-group avatar aspect-ratio kbd --yes
# 上一轮追加：Tabs 与 Resizable，共 19 个组件文件
pnpm --filter @fff/ui ui add tabs resizable --yes
```

来源：<https://ui.shadcn.com/r/styles/new-york-v4/tabs.json>、<https://ui.shadcn.com/r/styles/new-york-v4/resizable.json>，其余同一官方 registry。
Resizable 使用 `react-resizable-panels` 4.14.5；其他组件继续使用既有 `radix-ui`。
许可原文见 `SHADCN-LICENSE`，来源为 <https://github.com/shadcn-ui/ui/blob/main/LICENSE.md>。

既有 Sidebar 的移动端标签、焦点返回、断点关闭抽屉与 Skeleton purity 适配保留。旧悬停布局适配未用于本轮固定侧栏。
CLI 源码仅按项目格式化；Fast Refresh 精确允许官方的 variants 与 `useSidebar` 导出。

## 留待后续

搜索建议、分组结果、列表滚动与向下展开动画尚未实现。本轮没有引入参考页面的完整命令面板或动画依赖。
后续在这个 InputGroup 外层实体结构中扩展结果区域，保持输入区顶部和宽度固定。
图标仍为原有 Lucide 占位，不是网站专属图标资产；Logo 字体、完整设置中心与图库保持待定。
