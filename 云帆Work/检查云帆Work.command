#!/bin/zsh
set -u
umask 077
cd "${0:A:h}/Yunfan-Work-Standard" || exit 1
app_version="$(./Start.command --version)" || exit 1
if [[ "${1:-}" == --version ]]; then
  printf '%s\n' "$app_version"
  exit 0
fi
echo "云帆 Work $app_version · 环境检查"
echo "检查本机配置并只读查询课堂 OA 和知识库。不会办理业务，也不向模型发送资料。"
result=0
./Start.command --check || result=1
./Start.command --check-services || result=1
if [[ $result -eq 0 ]]; then
  echo "本机配置和业务查询通过。模型能否正常回答需要另行试问。"
else
  echo "有项目未通过。请检查上方提示、网络和相应账号的连接状态。"
fi
if [[ -t 0 ]]; then
  read -r "answer?按回车键关闭。"
fi
exit "$result"
