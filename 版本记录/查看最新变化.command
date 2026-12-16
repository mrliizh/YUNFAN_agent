#!/bin/zsh
set -eu
umask 077
cd "${0:A:h}"
/usr/bin/python3 -I -B 生成对比.py
/usr/bin/open "$PWD/版本对比.html"
