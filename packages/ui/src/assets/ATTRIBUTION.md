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
