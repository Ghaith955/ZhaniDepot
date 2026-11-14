@echo off
chcp 65001 >nul
title ZHANI DEPOT - Mot de passe
cd /d "%~dp0"
"runtime\python.exe" "launcher\start.py" --password
pause
