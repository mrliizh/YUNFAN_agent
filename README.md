# 云帆 Work

课堂模拟办公助手。支持制度查询、差旅申请、报销、审批进度和办公文件生成。**日常只在 [云帆Work/](云帆Work/) 开发。** 在这里查 [当前版本](云帆Work/VERSION) 和 [更新记录](云帆Work/CHANGELOG.md)。

## 从哪里开始

| 目录 | 用途 | 本机端口 |
| --- | --- | --- |
| [云帆Work/](云帆Work/) | 唯一开发目录，升级不改名 | 3092 |
| [云帆Work-2.0/](云帆Work-2.0/) | 冻结的课堂对照版。开发版仍从这里读取课堂 OA 和知识库配置 | 3091 |
| [云帆Work-1.0/](云帆Work-1.0/) | 冻结的早期版本，用于演示和历史评测对照 | 3090 |
| [版本记录/](版本记录/说明.md) | 根据 Git 历史在本机生成可展开的版本对比页 | — |

已经配好环境的 Mac 可双击 [启动云帆Work.command](云帆Work/启动云帆Work.command)。使用说明和课堂服务检查见[工作台说明](云帆Work/Yunfan-Work-Standard/README.md)。本机端口只用于区分工作台，三版可以连接同一个课堂 OA 账号。

Git 保存源代码和测试。仅克隆仓库可运行以下离线验证，三个本机工作台均调用 `/Applications/DeepSeek Harness.app`，已用 0.3.0-rc.4 验证。每版保留独立的配置、会话和办公区。请保留两个课堂目录，开发版仍需 2.0 的课堂配置，历史评测依赖 1.0。密钥、会话、办公文件、运行程序和个人备份不提交。

## 先验证，再提交

在已配置 Git、Python 3 和 Node.js 的 macOS 终端，从仓库根目录运行。项目使用 Node.js 26 验证。

```sh
./云帆Work/验证开发版.command
```

这条命令检查两个入口、脚本语法、模拟版本切换、离线业务逻辑、Git 重命名和未提交的课堂版修改，无需课堂账号。它不会提交单据或消耗模型额度。另一个“检查云帆Work”入口会只读访问课堂服务。

```sh
git status -sb
git log --oneline --decorate -10
git diff -M --stat v2.1 HEAD
```

`status` 显示待提交内容，`log` 显示已有提交，`diff` 比较指定节点。旧课堂快照的路径布局不同，查看历史时优先使用[对比页](版本记录/说明.md)。

## 迭代和发布

1. 开始前确认当前仓库、目标目录、依赖和兼容风险。先说明是否会改启动路径、用户数据、权限或评测口径。涉及路径时，在临时目录演练一次升级。
2. 小改动按独立功能或修复提交，说明原因、内容和实际测试。较大的工作使用短期分支，合并前检查差异和测试结果。需在 GitHub 协作时再推送分支、发起拉取请求。提交、打标签和推送是三个独立动作。
3. 产品版本只改 [VERSION](云帆Work/VERSION)。日常变更归入更新记录的“未发布”区。项目用 `X.Y.Z+dev` 标识本地开发构建，`+dev` 不改变版本优先级。候选版使用 `X.Y.Z-rc.N`。插件和第三方组件有自己的版本。
4. 正式发布时以启动命令、用户配置和数据格式、对外接口为兼容范围。兼容修复升补丁号，兼容新增功能升次版本，破坏兼容时升主版本。仅内部重构不自动升主版本。
5. 确定正式版本后，写入三段式版本号，把更新记录整理为 `## [X.Y.Z]`，测试并提交。从干净的 `main` 运行 `./云帆Work/验证开发版.command --release vX.Y.Z`，将占位符换成拟发布版本。检查通过后在同一提交打附注标签。旧标签原位保留，发布和推送按用户授权执行。

## 哪些版本放到 GitHub Releases

- 日常改动留在 Git。课堂对照版和历史快照保留原标签，未复原或未验证的旧代码不补发为可运行版本。
- 需要分发时，为经过验收的标签写清功能、兼容性、更改和已知限制。候选版使用预发布。正式版附上与该标签对应的干净安装包或工作台插件包、安装说明和 SHA-256 校验值。
- 本项目由宿主加载脚本与插件。现有开发目录依赖 2.0 的本机课堂配置。先按受控文件清单打包，列出所需的宿主和配置，在没有旧目录的环境验证安装与启动，再发布。禁止把使用过的工作目录整体压缩上传。
- [GitHub 自动附带的 ZIP 和 tar 包](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)包含该标签对应的仓库源码。可运行文件须作为单独附件准备。此处的校验只覆盖源码和版本一致性，不会替代安装验收或自动发布。

参考 [OpenAI Python SDK 的项目元数据](https://github.com/openai/openai-python/blob/main/pyproject.toml) 和[变更记录](https://github.com/openai/openai-python/blob/main/CHANGELOG.md)、[GitHub Flow](https://docs.github.com/en/get-started/using-github/github-flow)、[GitHub 发布说明](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)及[语义化版本规范](https://semver.org/lang/zh-CN/)。本项目保留课堂对照目录和本机验证入口。
