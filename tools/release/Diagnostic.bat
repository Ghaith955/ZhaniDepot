@echo off
chcp 65001 >nul
title ZHANI DEPOT - Diagnostic
cd /d "%~dp0"
"runtime\python.exe" "launcher\start.py" --diagnostic
pause
