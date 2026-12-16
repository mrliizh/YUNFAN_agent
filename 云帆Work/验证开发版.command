#!/bin/zsh
# 在干净的源码检出中也可运行。仅本机检查，不打标签、不访问业务服务。
set -euo pipefail
cd "${0:A:h}" || exit 1
fail() { print -u2 -- "验证失败。$1"; exit 1; }
[[ "${PWD:t}" == 云帆Work ]] || fail "请保持开发目录名为云帆Work。"
[[ -s CHANGELOG.md && -x 启动云帆Work.command && -x 检查云帆Work.command ]] || fail "缺少更新记录或固定入口。"
version=$(./Yunfan-Work-Standard/Start.command --version)
print -- "云帆 Work $version · 离线验证"
if (( $# )); then
  [[ $# == 2 && $1 == --release ]] || fail "参数格式为 --release vX.Y.Z"
  [[ "$version" != *+* && "$version" != *-* ]] || fail "开发版或候选版不能作为正式版打标签。"
  [[ "$2" == "v$version" ]] || fail "拟用标签与 VERSION 不一致。"
  grep -Fxq "## [$version]" CHANGELOG.md || fail "CHANGELOG.md 缺少对应正式版记录。"
  [[ "$(git rev-parse --show-toplevel)" == "${PWD:h}" ]] || fail "请在云帆仓库中运行。"
  [[ "$(git branch --show-current)" == main ]] || fail "请从 main 检查正式版。"
  [[ -z "$(git status --porcelain)" ]] || fail "仍有未提交文件。"
  # 两段式历史标签 v2.1 与 v2.1.0 属于同一基线，不能重复发布。
  python3 -I -B - "$version" <<'PY'
import re, subprocess, sys
target = tuple(map(int, sys.argv[1].split(".")))
for tag in subprocess.check_output(["git", "tag", "--list", "v*"], text=True).splitlines():
    m = re.fullmatch(r"v(\d+)\.(\d+)(?:\.(\d+))?", tag)
    if m and target <= tuple(map(int, m.groups("0"))):
        sys.exit(f"发布版本须高于已有正式标签 {tag}。")
PY
fi
for entry in *.command; do /bin/zsh -n "$entry"; done
for entry in Yunfan-Work-Standard/Start*.command; do /bin/bash -n "$entry"; done
command -v node >/dev/null || fail "请在已配置 Node.js 的终端运行。"
node --test Yunfan-Work-Standard/tests/*.test.mjs 验收/*.test.mjs
python3 -I -B ../版本记录/test_rename.py
if [[ -e ../.git ]]; then
  git -C .. diff --check
  git -C .. diff --cached --check
  git -C .. diff --quiet HEAD -- 云帆Work-1.0 云帆Work-2.0 || fail "课堂对照版存在未提交的变动。"
fi
print -- "离线验证通过。未创建标签，未推送。"
