@echo off
chcp 65001 >nul
title ZHANI DEPOT - Installation
cd /d "%~dp0"
"runtime\python.exe" "launcher\start.py" --install
if errorlevel 1 pause
