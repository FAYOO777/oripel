# 雾隐山湖背景

- 摄影：Raymond (@ayitsray)
- 原图：https://unsplash.com/photos/aM8XcigNdDg
- 来源：https://images.unsplash.com/photo-1544754299-5ecea03eeafb
- 许可：[Unsplash License](https://unsplash.com/license)
- 本地文件：`misty-lake.webp`，缩放至 1920px 宽并转为 WebP。

此图片随 Web 和扩展本地打包，运行时不请求 Unsplash。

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
