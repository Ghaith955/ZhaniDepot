@echo off
rem Zhani Eaux : rapport diagnostic.txt a envoyer en cas de probleme.
cd /d "%~dp0"
chcp 65001 >nul
title Zhani Eaux - diagnostic
"app\python\python.exe" "app\start.py" --diagnostic
