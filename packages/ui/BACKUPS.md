# 数据备份：导出、预检与恢复

入口为「设置 → 使用偏好 → 通用 → 数据与备份」。可导出完整备份，也可先检查文件，再从摘要弹窗确认覆盖恢复。正式扩展与 Web 开发预览共用 `@oripel/core/backup`，按各自来源读写 localStorage 和 IndexedDB，使用相同文件格式。

## 格式 1

文件扩展名 `.oripelbackup`，标准 ZIP 容器。使用 STORE 保存已经压缩的图片，避免再次压缩占用 CPU；预检同时接受普通 DEFLATE。拒绝分卷、加密、ZIP64、自解压前缀、额外路径、重复条目及重叠文件。不包含应用字体、图标库、v1 原文、原生书签内容、书签展开标识、权限和扩展的配置文件 scope。

```text
manifest.json
preferences.json
settings.json
assets/<sha256>.bin
```

Manifest 的主要字段：

```json
{
  "format": "oripel-backup",
  "formatVersion": 1,
  "preferencesSchemaVersion": 2,
  "createdAt": "2026-10-21T00:00:00.000Z",
  "appVersion": "0.1.0",
  "documents": {
    "preferences": {
      "path": "preferences.json",
      "mime": "application/json",
      "size": 1234,
      "sha256": "<64 lowercase hex characters>"
    },
    "settings": "<same descriptor shape, path settings.json>"
  },
  "wallpapers": [
    {
      "id": "<original logical ID>",
      "name": "<original name>",
      "createdAt": 1,
      "size": 100,
      "width": 100,
      "height": 60,
      "original": "<asset descriptor: path, mime, size, sha256>",
      "thumbnail": "<asset descriptor: path, mime, size, sha256>"
    }
  ],
  "logos": [{ "id": "<original logical ID>", "image": "<asset descriptor>" }]
}
```

以上是结构说明，实际 descriptor 是对象。相同字节使用相同 SHA 路径去重，逻辑 ID 分别保留；壁纸原图和缩略图保持关联。壁纸容量摘要包含原图和缩略图；Logo 容量包含所有历史资源；总资源体积按文件去重，因此可能小于分项之和。SHA-256 与 CRC 检测损坏，不提供来源认证或加密。

`preferences.json` 包含有效 v2 偏好及未知附加字段，`navigation.catalog` 总是明确快照：没有显式目录的旧用户导出当前实际使用的内置网站，而不依赖未来种子数据。保留 URL 原文、重复网址、空分类、排序、布局、主题、背景和引擎偏好；仅剔除已知的原生书签展开 ID／配置 scope。`settings.json` 为兼容 settings 表记录数组，不重新解释历史欢迎语。所有存储 Logo 均导出，包括无引用的历史图片；本功能不清理资源。

## 只读与一致性

- 读取 localStorage v2 原文与共享状态的非变更快照；导出本身不调用可能触发迁移的普通读取入口。存在未保存修改、读取保护或存储异常时拒绝导出，提示先完成保存。
- 原生 IndexedDB 只读事务同时读取四个已知表；不通过 Dexie 建库／升级。数据库不存在时中止创建事务，旧版本保持原样，遇到未知表或未来版本拒绝导出，避免遗漏。
- 现有异步图片保存／删除及偏好更新仅增加内存活动标记，通过同源 BroadcastChannel 探测其他新版本页面是否仍在写入或未保存。不增加持久锁或存储键。
- 打包前后比较完整偏好原文、所有表记录及 Blob 哈希，并核对活动版本；快照变化最多再尝试一次。缺失引用或资源损坏直接报错，不悄悄跳过。旧版本标签页无法参与活动握手，快照比较能发现期间提交，但无法保证其尚未提交的未来写入；导出时应暂停编辑并关闭其他页面。
- 检查备份仅接触用户选定文件，完全不访问应用存储。导出与预检都支持组件退出取消；逐张解码后释放临时 URL，下载 URL 有界保留后释放。

## 确认恢复

- 确认后用与只读预检相同的校验再次读取文件，通过后才开始恢复。当前页或同源标签页正写入或有未保存修改时，提示稍后重试。支持 Web Locks 的环境会串行协调恢复。
- 使用单个 IndexedDB 读写事务替换四张表：`wallpapers`（元数据与缩略图）、`wallpaperImages`（原图）、`websiteIcons`（上传 Logo 和 favicon）与 `settings`。事务提交后完整写入 v2 偏好及其未知字段。偏好写入出错时尝试用事务前快照恢复四张表。IndexedDB 与 localStorage 分别提交，浏览器在两次提交之间被强制退出时无法跨存储回滚。
- 偏好订阅与 Dexie 的图片订阅刷新当前页和同源标签页，包括尚在展示的壁纸、Logo 和 favicon；原对象 URL 由现有订阅释放。恢复保留当前本机的原生书签展开状态，浏览器原生书签、扩展配置 scope、Pel 密钥、会话历史与用量统计均在恢复边界之外。

## 严格预检与边界

文件及解包总量各限 **256MiB**；单 JSON **10MiB**；最多 **10,000** 个 ZIP 条目；中央目录最多 **4MiB**。先检查 ZIP 目录／本地头、路径、声明大小，再逐文件解包并核对实际大小、CRC 和 SHA。DEFLATE 每次只输入 1KiB，限制单次膨胀内存；输出超过声明或全局预算立即失败，不一次解压整个归档。

JSON 限制深度 64、节点 200,000，拒绝危险属性；独立严格校验器验证格式版本、必要字段、类型、唯一 ID、分类引用与排序，不使用会补默认、丢项或自动修复非法导入数据的偏好解析器。历史 URL 排序及暂未匹配的排序配置保留并提示，指向其他现存分类网站的排序拒绝。未知普通字段保留；不支持的格式／偏好版本拒绝，后续恢复必须另行提供明确迁移。

图片同时验证 MIME、签名、像素上限、实际解码及元数据尺寸。沿用当前资源边界：20 张壁纸、单原图 10MiB／2400 万像素、原图总量 100MiB；缩略图最大 360×240；上传 Logo 为现有处理后的 PNG、最大 128×128。拒绝动态壁纸、缺失图片及错误引用，不打开或执行备份中的 URL，不将导入内容插入 HTML。

浏览器内处理仍需要资源体积对应的有限内存；256MiB 是文件／解包限制，不代表峰值内存仅 256MiB。低内存设备宜导出较小图片集合。当前无加密、签名或孤儿清理。

## 依赖与定向检查

- `fflate` **0.8.3**：轻量本地 ZIP/DEFLATE 流式实现，MIT。
- `@noble/hashes` **2.4.0**：仅使用增量 SHA-256，MIT；局域网 HTTP 无需 Web Crypto 安全上下文，也不联网请求哈希服务。
- 两份许可复制至两端 public 目录，随应用分发。

`pnpm exec playwright test --config tests/configs/playwright.backup.config.ts` 使用独立 loopback 服务、单 worker 与全新浏览器上下文，覆盖完整导出、去重／哈希、未知字段、历史资源、损坏归档、引用／ID／大小限制、可解码性、无写入、旧库不升级、并发探测及 UI 摘要。截图、样本和运行证据放在 `.output/backup/`。扩展来源格式对照使用同一 core 的隔离扩展测试入口，测试不接触真实书签或偏好。

## 名称与图标资源

`identity` 的两处文字与未知字段进入偏好文档；页面 favicon 的三个 PNG 逻辑引用使用既有 `logos` 清单与 `websiteIcons` 资源表，不增加数据库版本或备份格式版本。完整备份保留历史图片，检查和恢复均严格验证引用及各帧实际尺寸。上传规则统一见 [名称与图标](IDENTITY.md)。

## 搜索设置兼容

`customSearchEngines` 随 v2 偏好导出与恢复，含名称和网址模板。预检验证引擎的数量、ID、名称、HTTP(S) 模板及与 `engine`、`enabledEngineIds`、`engineOrder` 的引用一致性。完整顺序包含停用的内置及自定义项；缺少可选字段的旧备份仍可检查和恢复，格式版本与 schemaVersion 沿用原值。详见 [搜索文档](SEARCH.md#自定义搜索引擎)。

网站的通用图标 ID、首字徽章及上传图标的单色标记随网站目录保存。原站图标与粘贴图片存入现有 `websiteIcons` PNG 资源表，兼容旧版上传图标的 `id` 引用。
