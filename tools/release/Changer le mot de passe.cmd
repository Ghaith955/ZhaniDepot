@echo off
rem Zhani Eaux : choisir ou changer l'identifiant et le mot de passe.
cd /d "%~dp0"
chcp 65001 >nul
title Zhani Eaux - mot de passe
"app\python\python.exe" "app\start.py" --password
pause
