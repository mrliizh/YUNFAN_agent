#!/bin/zsh
set -euo pipefail
umask 077
cd "${0:A:h}"
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
version="@VERSION@"
target="$HOME/Applications/云帆 Work $version"
fail() { print -u2 -- "安装未完成。$1"; exit 1; }
hash_ok() { [[ -f "$1" && ! -L "$1" && "$(openssl dgst -sha256 -binary "$1" | od -An -v -tx1 | tr -d ' \n')" == "$2" ]]; }
[[ "$(uname -s)" == Darwin && "$(sysctl -in hw.optional.arm64)" == 1 ]] || fail "本包需要 Apple 芯片 Mac。"
[[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ]] || fail "需要 macOS 13 或更高版本。"
[[ ! -e "$target" && ! -L "$target" ]] || fail "本版已存在，未覆盖。请打开 $target 或先将旧目录改名并备份。"
print -- "云帆 Work $version · 正在核验安装包…"
hash_ok product.tar.gz "@PRODUCT_SHA@" || fail "应用文件与校验值不符。"
hash_ok runtime.zip "@RUNTIME_SHA@" || fail "运行环境与校验值不符。"
mkdir -p "$HOME/Applications"
mkdir "$target" || fail "无法新建安装目录。"
# 只清理由本次新建且尚未投入使用的目录。已安装的版本不参与清理。
cleanup() { [[ ! -f "$target/.installed" ]] && /bin/rm -rf -- "$target" || true; }
trap cleanup EXIT
tar -xzf product.tar.gz -C "$target"
mkdir -p "$target/app/.runtime"
print -- "正在安装独立运行环境，首次解压需要一些时间…"
ditto -x -k runtime.zip "$target/app/.runtime"
app="$target/app/.runtime/DeepSeek Harness.app"
codesign --verify --deep --strict -R='anchor apple generic and identifier "com.deepseek.dsh" and certificate leaf[subject.OU] = "NAN929V4UM"' "$app" || fail "运行程序的开发者签名不匹配。"
"$target/启动云帆Work.command" --check
touch "$target/.installed"
trap - EXIT
print -- "安装成功。请在 $target 中先打开「配置课堂账号.command」，再打开「启动云帆Work.command」。"
if [[ -t 0 ]]; then open "$target" || true; fi
