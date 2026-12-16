#!/bin/zsh
set -euo pipefail
umask 077
here="${0:A:h}"
if (( $# == 1 )); then set -- "${1:A}"; fi
cd "$here"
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
# 仅查找已安装的宿主，绝不下载或复制应用。可选参数用于指定另一个已安装位置。
(( $# <= 1 )) || fail "最多指定一个 DeepSeek Harness.app 路径。"
candidates=("$HOME/Applications/DeepSeek Harness.app" "/Applications/DeepSeek Harness.app")
if (( $# == 1 )); then candidates=("$1"); fi
host_app=""
for candidate in "${candidates[@]}"; do
  [[ -d "$candidate" ]] || continue
  release=$(plutil -extract CFBundleShortVersionString raw "$candidate/Contents/Info.plist" 2>/dev/null || true)
  [[ "$release" == 0.3.0-rc.1 || "$release" == 0.3.0-rc.2 ]] || continue
  host_app="${candidate:A}"
  break
done
[[ -n "$host_app" ]] || fail "请先安装 DeepSeek Harness 0.3.0-rc.1 或 rc.2。三版共用一份，详见安装说明。"
codesign --verify --deep --strict -R='anchor apple generic and identifier "com.deepseek.dsh" and certificate leaf[subject.OU] = "NAN929V4UM"' "$host_app" || fail "运行程序的开发者签名不匹配。"
print -- "使用已安装的 DeepSeek Harness $release，不复制运行环境。"
mkdir -p "$HOME/Applications"
mkdir "$target" || fail "无法新建安装目录。"
# 只清理由本次新建且尚未投入使用的目录。已安装的版本不参与清理。
cleanup() { [[ ! -f "$target/.installed" ]] && /bin/rm -rf -- "$target" || true; }
trap cleanup EXIT
tar -xzf product.tar.gz -C "$target"
mkdir -p "$target/app/.runtime"
ln -s "$host_app" "$target/app/.runtime/DeepSeek Harness.app"
"$target/启动云帆Work.command" --check
touch "$target/.installed"
trap - EXIT
print -- "安装成功。请在 $target 中先打开「配置课堂账号.command」，再打开「启动云帆Work.command」。"
if [[ -t 0 ]]; then open "$target" || true; fi
