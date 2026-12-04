# Firefox 自托管签名与更新

自托管版使用 `oripel-self@fayoo777.github.io`，可与 AMO 商店版并存，两者各自保存扩展数据。自托管版支持 Firefox 140.0 及以上版本。

## 首次配置和安装

1. 登录 AMO，申请一次 [API 凭据](https://addons.mozilla.org/developers/addon/api/key/)。推荐保存在仓库目录外（例如 `~/.config/oripel/amo.env` 并执行 `chmod 600 ~/.config/oripel/amo.env`），避免被仓库扫描工具接触；脚本优先读取环境变量，也支持仓库根目录被 Git 忽略的 `.env.amo.local`。

   ```dotenv
   AMO_JWT_ISSUER=<JWT issuer>
   AMO_JWT_SECRET=<JWT secret>
   ```

2. 在仓库根目录运行 `(set -a; source ~/.config/oripel/amo.env; set +a; pnpm ext:firefox:self)`（若使用 `.env.amo.local` 可直接运行 `pnpm ext:firefox:self`）。脚本使用根 `package.json` 的版本号构建，提交 AMO Unlisted 签名，输出 `.output/firefox-self/<version>/oripel-self-<version>-firefox.xpi` 并更新本地的 `updates/firefox-self.json`。本地校验可用 `pnpm ext:firefox:self --dry-run`，只构建和核对扩展清单，无需凭据。
3. 将签名后的 `.xpi` 拖入 Firefox 窗口，确认安装。[Mozilla 安装说明](https://extensionworkshop.com/documentation/publish/install-self-distributed/)

## 发布更新

1. 每次使用更高的版本号构建并签名。同一正式版期间可用四段版本号，例如 `pnpm ext:firefox:self --version 1.2.0.1`，后续依次递增末段。这只覆盖自托管扩展清单中的 `version`。
2. 将脚本输出的 `.xpi` 上传到 `FAYOO777/oripel` 对应的 GitHub Release 并发布。默认 tag 为 `v<version>`，例如 `v1.2.0.1`。使用已有或自定义 tag 时，签名前传入 `--tag <tag>`。
3. Release 附件可下载后，提交并推送 `updates/firefox-self.json` 到 `main`。已安装的 Firefox 会在自动检查时读取清单，下载兼容且版本更高的签名包，并校验 SHA-256。[Mozilla 更新清单说明](https://extensionworkshop.com/documentation/manage/updating-your-extension/)

如 AMO 审核要求提交源码，在开发者后台为对应版本上传源码包。可使用现有的 `pnpm --filter @oripel/extension zip:sources` 从签名包对应的干净提交生成源码包，并向审核者提供复现命令 `ORIPEL_FIREFOX_SELF=1 ORIPEL_FIREFOX_SELF_VERSION=<version> pnpm --filter @oripel/extension build:firefox`。[Mozilla 源码提交说明](https://extensionworkshop.com/documentation/publish/source-code-submission/)
