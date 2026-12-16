# 课堂历史版独立安装包

此目录为已冻结的 `v1.0`、`v2.0` 和 `v2.1` 提供 macOS Apple 芯片浏览器版打包、离线安装与回归测试。保留原标签，发布附件另外附带启动器，不从已用过的办公目录复制内容。当前开发版继续使用云帆Work 下的 VERSION。

## 构建

从仓库根目录在 Apple 芯片 Mac 运行。需要三个原始标签和 22db6d6 提交中的课堂测试样例。准备 Git、Python 3.9 及以上和 Node.js 26。在仓库外新建临时目录，保留约 10 GB 可用空间。

```sh
out=$(mktemp -d /private/tmp/yf-release.XXXXXXXX)
curl --proto '=https' -fLsS 'https://download.deepseek.com/dsh-desk/bin/mac-arm64/stable/deepseek-harness-0.3.0-rc.1-mac-arm64.zip' -o "$out/verified-runtime.zip"
curl --proto '=https' -fLsS 'https://registry.npmjs.org/@wxg-prc-cpg/dsh-weknora/-/dsh-weknora-0.1.0.tgz' -o "$out/weknora.tgz"
python3 -I -B 云帆Work/release/build.py "$out"
```

构建程序核对依赖 SHA-256 和标签提交，只从 Git 对象读指定的配置、角色、技能和插件。每包内附来源清单和第三方许可。安装器在目标目录校验运行环境的签名、版本和内置插件。macOS 上外层 .command 脚本未经 Apple 签名，不能把本地安装结果当作通过了 Apple 公证。

## 独立验收

```sh
python3 -B 云帆Work/release/smoke.py "$out"
node 云帆Work/release/browser.mjs "$out" "$playwright_root"
```

第二条中的 `playwright_root` 指向测试用、已安装 playwright 的 Node 工程根目录，测试机还需要 Google Chrome。本地测试依赖不进入安装包。

- 安装测试从外层 ZIP 开始，在临时 HOME 模拟全新安装、配置、文件权限、重复安装和损坏文件。检查产品清单与符号链接实际位置。用户办公区及真实账号不参与。
- 随后仅在测试环境加入标签中的测试代码和原始样例。1.0 的 67 项 JavaScript 测试涵盖业务与办公文件，另有 5 项 Python 测试验证原版账号解析逻辑。独立包现用的本地三项配置向导由安装冒烟测试另行覆盖。2.0 和 2.1 分别运行各自标签中的 10、41 项测试。
- 浏览器测试使用三份已安装的运行时和启动器，重定向到本机测试地址，拦截外部请求，模拟身份，验证并发启动、首页和快捷入口填充草稿。测试不会发送草稿、代办线上单据或证明外部服务可用。
- 发布前把 local-tests.json、ui-tests.json 和 ZIP 校验文件的摘要进行比对。仅将 ZIP 和对应的 .sha256 上传至同名标签的 Release 草稿。核对 GitHub 的附件摘要、版本和下载说明后转正式，2.1 设为 Latest。不要上传整个临时目录、已安装的应用或任何个人设置。
- 这些历史附件独立于默认分支的开发构建。普通发版检查仍适用于后续新版本。遇到发布错误先核实远程状态，不移动历史标签。
