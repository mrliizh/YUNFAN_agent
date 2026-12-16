#!/bin/zsh
set -u
umask 077
cd "${0:A:h}" || exit 1
app_version="$(./Yunfan-Work-Standard/Start.command --version)" || exit 1
if [[ "${1:-}" == --version ]]; then
  printf '%s\n' "$app_version"
  exit 0
fi
if /usr/sbin/lsof -nP -iTCP:3092 -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "本机 3092 端口已在使用。如已打开云帆 Work $app_version，请使用原来的浏览器页面。"
  exit 0
fi
echo "云帆 Work $app_version  ·  浏览器版  ·  课堂模拟"
echo "请保留此窗口，等待浏览器打开。退出时按 Control+C。"
echo "本版文件保存到「云帆Work / 办公区 / 云帆Work产出」。"
export YUNFAN_PORT=3092
cd Yunfan-Work-Standard || exit 1
./Start-Web.command 2>&1 | /usr/bin/awk '
  /[Bb]earer |[Aa]uthorization|[Cc]ookie|[Tt]oken|[Ss]ecret|[Kk]ey|yf_|sk-|https?:|[?]auth/ {next}
  /启动失败|首次启动|^error:|^Error:|^请在|^配置/ {print; fflush()}
'
statuscode=${pipestatus[1]}
if [[ $statuscode -ne 0 && $statuscode -ne 130 && $statuscode -ne 143 ]]; then
  read -r "answer?未能启动。请返回 Codex 检查，按回车关闭。"
fi
