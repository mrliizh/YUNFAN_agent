#!/bin/zsh
cd "${0:A:h}" || exit 1
umask 077
/usr/bin/python3 -I scripts/account.py
read -r 'reply?按回车关闭。'
