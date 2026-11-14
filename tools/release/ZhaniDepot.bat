@echo off
chcp 65001 >nul
title ZHANI DEPOT
cd /d "%~dp0"
"runtime\python.exe" "launcher\start.py"
if errorlevel 1 pause
