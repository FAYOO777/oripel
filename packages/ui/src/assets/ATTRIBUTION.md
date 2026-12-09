# UI 字体

- **Geist 1.8.1**：The Geist Project Authors；来自 [Vercel 官方发布包](https://github.com/vercel/geist-font/releases/tag/v1.8.1) 的 `Geist/webfonts/Geist[wght].woff2`，未修改字体二进制，本地重命名为 `fonts/Geist-Variable.woff2`。100–900 变量字重，69,492 字节。
- **Noto Sans SC / Google Fonts v41**：Adobe，Reserved Font Name “Source”；来自 [Google Fonts](https://github.com/google/fonts/tree/main/ofl/notosanssc) 的官方 WOFF2 分片。`fonts/noto-sans-sc.css` 保留完整官方 unicode-range 和 100–900 字重，仅将 URL 改成本地地址；101 个未修改二进制共 4,500,544 字节，未按应用文案二次删字。
- 逐文件来源 URL、SHA-256 和体积见 `fonts/SOURCES.json`。UI WOFF2 合计 4,570,036 字节（约 4.36 MiB）；通常只按当前文字加载部分中文分片，完整资源随两端应用分发。
- 两者均使用 **SIL Open Font License 1.1**，允许随软件打包、嵌入及再分发，须保留版权及许可，不得单独出售字体。完整原文为 `fonts/Geist-OFL.txt` 和 `fonts/NotoSansSC-OFL.txt`，并复制至 Web／扩展的 public 目录以随产物分发。
- 运行时不请求 Google Fonts、Vercel 或其他字体服务；无新增字体运行库。字号、布局和动画规则不由字体资源决定。

# 品牌字标字体

- 字体：Vampiro One Regular，Sorkin Type Co，2012。
- 来源：https://github.com/google/fonts/tree/main/ofl/vampiroone
- 本地文件：`fonts/VampiroOne-Regular.ttf`（原始字体，未修改）。
- 许可：SIL Open Font License 1.1，完整版权及许可见 `fonts/VampiroOne-OFL.txt`。
- 仅用于 Start 品牌字标，随应用打包，运行时不请求字体服务。

# 搜索引擎标识

- 来源：Simple Icons 11.15.0，https://github.com/simple-icons/simple-icons/tree/11.15.0/icons
- Google：`google.svg`；Bing：`microsoftbing.svg`；DuckDuckGo：`duckduckgo.svg`。
- 使用源文件原始 path 与 24×24 viewBox；在 `components/search-engine-icon.tsx` 内联为 SVG，以 `currentColor` 继承主题颜色，顶部和列表共用。
- 许可：CC0 1.0 Universal，原文保留于 `engines/Simple-Icons-LICENSE.txt`，并复制到两端构建产物。
- 来源文件：
  - https://github.com/simple-icons/simple-icons/blob/11.15.0/icons/google.svg
  - https://github.com/simple-icons/simple-icons/blob/11.15.0/icons/microsoftbing.svg
  - https://github.com/simple-icons/simple-icons/blob/11.15.0/icons/duckduckgo.svg
- 原图标作者：Simple Icons contributors。品牌及商标仍归各自权利人所有；CC0 不授予商标权。
- 已替换前轮的彩色 favicon。图标随应用打包，无远程图标加载或运行时图标库依赖。

# 网站品牌图标

- 资源：完整 Simple Icons **16.35.0**，https://github.com/simple-icons/simple-icons/tree/16.35.0 。仅作为开发期资源依赖，运行时不调用 CDN、Iconify 或 favicon API。
- 构建工具 `tooling/brand-icons.ts` 生成本地搜索索引与按 slug 首字符划分的 SVG path 模块，保留原始路径、24×24 viewBox；呈现为 `currentColor` 单色。
- 原作者：Simple Icons contributors。项目许可 CC0-1.0；逐品牌源链接、可用的许可及品牌指南保留在两端产物 `licenses/Simple-Icons-16.35.0-brands.json`，完整 LICENSE 和 DISCLAIMER 一同附带。品牌及商标仍属于各自权利人，CC0 不授予商标权。
- 通用符号沿用已有 `lucide-react`，不增加图标渲染库。用户上传的图片来自其本地选择，不作为项目分发的图标资源。

# 主题配色体系

- **纸墨 · Flexoki**（Steph Ango）：https://github.com/kepano/flexoki ，MIT License。
- **松玫 · Rosé Pine**（Dawn / Moon）：https://github.com/rose-pine/rose-pine-theme ，MIT License。
- **苍林 · Everforest**（Sainnhe Park）：https://github.com/sainnhe/everforest ，MIT License。
- **极北 · Nord**（Arctic Ice Studio）：https://github.com/nordtheme/nord ，MIT License。
- **拿铁 · Catppuccin**（Latte / Mocha）：https://github.com/catppuccin/catppuccin ，MIT License。
- **神奈川 · Kanagawa**（Lotus / Wave）：https://github.com/rebelot/kanagawa.nvim ，MIT License。
- **东京夜 · Tokyo Night**（Day / Storm）：https://github.com/folke/tokyonight.nvim ，MIT License。
- **复古陶 · Gruvbox**（Light / Dark）：https://github.com/morhetz/gruvbox ，MIT License。
- **日光 · Solarized**（Light / Dark）：https://github.com/altercation/solarized ，MIT License。
- **晨雾 · Ayu**（Light / Mirage）：https://github.com/ayu-theme/ayu-colors ，MIT License。
- **深空 · One**（One Light / One Dark）：https://github.com/atom/one-dark-ui ，MIT License。
- 以上仅参考公开语义色值并按 Oripel 深浅双态对比度（≥ 4.5:1）映射至 CSS 自定义属性，不引入外部运行时样式包或网络请求。

# 纯色画布底纹

- **点阵 / 网格 / 斜纹**：内联 SVG，原有样式参考 Pattern.css（Bansal），MIT License，https://github.com/bansal/pattern.css 。
- **波浪 / 十字刻度 / 虚线格**：Oripel 内联 SVG。
- **等高线 / 叠圆 / 电路 / 云纹**：通过 `hero-patterns` npm 包按需导入无缝矢量底纹（Steve Schoger，https://heropatterns.com/ ，CC BY 4.0）。底纹 SVG 的颜色按本地画布亮度计算。

# 字标离线字体

- **Sedgwick Ave Display**：`@fontsource/sedgwick-ave-display`（仅 Latin 子集，400 字重），SIL Open Font License 1.1（SIL OFL 1.1）。
- **Shrikhand**：`@fontsource/shrikhand`（仅 Latin 子集，400 字重），SIL OFL 1.1。
- **Bruno Ace**：`@fontsource/bruno-ace`（仅 Latin 子集，400 字重），SIL OFL 1.1。
- **Syncopate**：`@fontsource/syncopate`（仅 Latin 子集，700 字重），SIL OFL 1.1。
- **Orbitron**：`@fontsource/orbitron`（仅 Latin 子集，700 字重），SIL OFL 1.1。
- **Audiowide**：`@fontsource/audiowide`（仅 Latin 子集，400 字重），SIL OFL 1.1。
- 以上 6 款均随应用离线打包（`Vampiro One` 仍保留本地 `VampiroOne-Regular.ttf`），运行时不请求任何外部字体 CDN。

### Lobe Icons 单色补充

- 来源：[@lobehub/icons-static-svg 1.107.0](https://github.com/lobehub/lobe-icons/tree/979a584b5e04a0354532c3ec296092ce57d9a9c9)，仅作为构建依赖。
- 许可：MIT，版权归 LobeHub。原始许可随两端产物输出到 `licenses/Lobe-Icons-LICENSE.md`。品牌及商标归各自权利人。
