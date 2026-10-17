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

| 页面功能         | 实际复用组件                              | 调整                                                                |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| 固定悬浮导航岛   | Sidebar 的 floating 变体、SidebarMenu     | 使用内置 8px 留边、圆角和边框；保留布局占位，中央区域在剩余画布居中 |
| 手机导航         | Sidebar 内置 Sheet、SidebarTrigger        | 保留焦点约束、关闭后返回焦点及断点处理                              |
| 常用网站分类     | Tabs / List / Trigger / Content           | 官方默认变体定制为圆角标签，沿用已有分类与键盘切换逻辑              |
| 两个独立滚动区域 | ResizablePanelGroup / Panel / Handle      | 默认网站 60%／书签 40%；拖动或方向键调节高度，每个区域用原生滚动    |
| 书签文件夹       | Collapsible、SidebarMenuSub               | 保留独立展开状态与真实链接                                          |
| 单层搜索岛       | InputGroup / Input / Button               | 宽 540px、输入区高 60px；与 Command 组合成一个向下展开的实体容器    |
| 搜索引擎         | DropdownMenuRadioGroup / RadioItem        | 保留引擎选择、焦点返回、真实搜索与网址跳转                          |
| 底部设置入口     | SidebarFooter、SidebarMenuButton、Popover | 只打开原有背景选项，未开发完整设置中心                              |
| 背景选项         | ToggleGroup / Item、AspectRatio、Button   | 保留本地图片、纯色和原有偏好保存                                    |
| 分隔线与辅助入口 | Separator、Button                         | 修正底部分隔线因宽度与外边距叠加而越界的问题                        |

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
# 前轮追加：Tabs 与 Resizable，共 19 个组件文件
pnpm --filter @fff/ui ui add tabs resizable --yes
# 搜索交互：Command 和其依赖 Dialog，共 21 个组件文件
pnpm --filter @fff/ui ui add command --yes
```

来源：<https://ui.shadcn.com/r/styles/new-york-v4/tabs.json>、<https://ui.shadcn.com/r/styles/new-york-v4/resizable.json>，其余同一官方 registry。
Resizable 使用 `react-resizable-panels` 4.14.5；其他组件继续使用既有 `radix-ui`。
许可原文见 `SHADCN-LICENSE`，来源为 <https://github.com/shadcn-ui/ui/blob/main/LICENSE.md>。

既有 Sidebar 的移动端标签、焦点返回、断点关闭抽屉与 Skeleton purity 适配保留。旧悬停布局适配未用于本轮固定侧栏。
CLI 源码仅按项目格式化；Fast Refresh 精确允许官方的 variants 与 `useSidebar` 导出。

## 搜索岛交互原型

- `InputGroup` 保留外观与唯一外边框，顶部输入行固定，只有下方 `CommandList` 改变高度并滚动。
- 结果按在线搜索建议（模拟）、常用网站、书签排序；空分组隐藏。本地匹配和模拟建议集中在 `@fff/core/search`，复用现有网站与书签数据。
- 继续使用现有 InputGroupInput，并补全 combobox 的 ARIA 关系。Command 使用 `shouldFilter={false}` 与 `CommandGroup forceMount`：由核心模块筛选结果，避免组件自动首选；方向键选择和自动滚入视野仍由 cmdk 负责。
- `asChild` 组合为列表和结果设置稳定 ID。列表使用无额外 DOM 的组件子节点，以兼容当前 cmdk 的 list sizer 组合方式。
- 默认聚焦不展开；编辑非空文字才展开。没有选中项时回车执行原搜索或网址跳转；选中后执行对应结果。Esc 保留输入，编辑或方向键可再次展开。
- 使用 cmdk 1.1.1 的 `--cmdk-list-height` 做 180ms 高度过渡，无缩放、弹簧和首次加载动画，不增加 Motion。结果区上限为 24rem，并随小屏剩余高度缩小；减少动态效果偏好下关闭过渡。
- 收起时保留上一组内容完成过渡，立即用 `aria-hidden` 与 `inert` 排除隐藏结果的交互。输入和结果始终属于同一实体。

真实在线建议 API 尚未接入，原型不会向建议服务发送输入内容；执行搜索时才导航到所选搜索引擎。Dialog 为 CLI 生成的 CommandDialog 依赖，首页使用行内 Command，不打开弹窗。

## 留待后续

图标仍为原有 Lucide 占位，不是网站专属图标资产；Logo 字体、完整设置中心与图库保持待定。
