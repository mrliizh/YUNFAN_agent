# 云帆 Work @VERSION@ · 命令行启动

适用于 Apple 芯片 Mac。需要 macOS 13 或更高版本，且已安装 DeepSeek Harness 0.3.0-rc.1、0.3.0-rc.2 或 0.3.0-rc.4。各版本共用同一份宿主，包内不含宿主，不会下载或升级它。无需其他云帆版本、系统 Python 或 Node.js。

## 启动

在终端进入下载目录。先校验再解压，请把程序放到本人可写的独立目录，不要覆盖旧目录。

```sh
shasum -a 256 -c Yunfan-Work-@VERSION@-macOS-arm64.tar.xz.sha256
tar -xf Yunfan-Work-@VERSION@-macOS-arm64.tar.xz
cd Yunfan-Work-@VERSION@-macOS-arm64
./yunfan check
./yunfan configure
./yunfan
```

配置时输入本人课堂 OA、知识库、AIHubMix 的三项密钥。输入时不回显。已有配置就只需运行 `./yunfan`。启动后使用自动打开的浏览器，默认端口 @PORT@，遇到占用自动选择空闲端口。首次如见宿主预览说明，阅读后点「继续」。在终端按 Control+C 停止。

`./yunfan --help` 查看命令，`./yunfan --version` 查看产品版本。检查命令只验证文件、宿主和插件，不验证线上账号。启动器依次检查个人和系统 Applications 目录里的 DeepSeek Harness.app。若宿主在其他位置，可先设置 `export YUNFAN_HARNESS_APP="/完整路径/DeepSeek Harness.app"`。脚本未经 Apple 签名或公证，请核对来源并遵循系统安全提示。

## 数据和边界

本版配置保存在 app/yunfan.env，仅限本人读取。会话位于 app/home，生成物在办公区。请勿转发已用过的目录。退出并备份数据后即可删除整个解压目录，无需删除共享宿主。请保留其他版本的目录。

仅用于课堂虚构数据。OA 和知识库使用明文 HTTP，请勿输入真实企业资料。联网业务依赖有效账号与课堂服务，发送消息会消耗模型额度。同一账号的在线单据跨版本可见，提交或撤回前请核对本人授权。

源标签为 v@VERSION@，提交为 `@COMMIT@`。包含原业务插件、技能、角色、独立命令行入口和 WeKnora 连接插件 0.1.0。组件清单及许可见 manifest.json 和 WeKnora-LICENSE.txt。
