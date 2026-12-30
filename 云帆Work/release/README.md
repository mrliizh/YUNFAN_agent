# 云帆 Work 历史版命令行发行包

适用于 Apple 芯片 Mac。解压后用 `./yunfan check`、`./yunfan configure`、`./yunfan`。不使用图形安装器。预先安装一份 DeepSeek Harness 0.3.0-rc.1、0.3.0-rc.2 或 0.3.0-rc.4，三个版本共用。运行时不由本项目分发或下载。

## 构建

在仓库根目录使用 Git、Python 3.9 及以上版本，保留 v1.0、v2.0、v2.1 原标签。先准备固定版本的 WeKnora 连接插件。构建脚本会核对标签指向与插件 SHA-256，从 Git 对象选择各版本所需的角色、技能、插件和配置。只加入命令行启动器及必要说明。不会读取工作区里的凭据、会话或业务文件。

```sh
out=$(mktemp -d /private/tmp/yf-release.XXXXXXXX)
curl --proto '=https' -fLsS 'https://registry.npmjs.org/@wxg-prc-cpg/dsh-weknora/-/dsh-weknora-0.1.0.tgz' -o "$out/weknora.tgz"
python3 -I -B 云帆Work/release/build.py "$out"
```

## 验收和发布

还需要 Node.js、Chrome、已安装 playwright 的测试工程和仓库 22db6d6 中的固定样例。将 `playwright_root` 设为测试工程根目录。从同一仓库运行以下命令，测试文件只放在临时目录。测试所用的宿主可作为第二个位置参数传给 smoke.py。若测试两份宿主，请将相同压缩包和校验值分别置于两个空目录，逐套运行。

```sh
python3 -B 云帆Work/release/smoke.py "$out"
python3 -B 云帆Work/release/terminal.py "$out"
node 云帆Work/release/browser.mjs "$out" "$playwright_root"
```

1. smoke.py 核验归档和文件清单，检查缺失依赖、文件损坏、配置权限和解压即用。仅在临时环境加入原标签的测试文件。1.0 的 72 项由 67 项业务测试和 5 项原始账号解析测试组成。2.0 和 2.1 分别为 10 项、41 项。
2. terminal.py 在临时伪终端用虚构值运行真实配置命令，验证隐藏输入和取消覆盖。browser.mjs 在隔离浏览器内使用真实宿主与本版启动逻辑，模拟身份、重定向业务接口到本机，验证并行启动和查制度草稿。不得在真实账号上运行这些测试。
3. 只有测试结果 SHA-256、成品和同名校验值一致时，才将 .tar.xz 和 .sha256 附在对应 Git 标签的草稿中。确认远程摘要、发布说明与测试结果一致后发布。不上传临时目录、模拟数据、个人配置或宿主。
4. 这三个历史标签保持原位。后续新版本遵循根目录的更新记录和发布检查流程。
