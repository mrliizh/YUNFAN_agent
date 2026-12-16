#!/bin/zsh
cd "${0:A:h}" || exit 1
umask 077
/usr/bin/python3 scripts/launch.py
if (( $? != 0 )); then
  read -r 'result?未启动，请回到 Codex 继续排查。回车关闭。'
fi
