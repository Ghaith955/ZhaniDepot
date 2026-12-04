@echo off
rem Zhani Eaux : remet une sauvegarde en place (les donnees actuelles sont copiees avant).
cd /d "%~dp0"
chcp 65001 >nul
title Zhani Eaux - restauration
"app\python\python.exe" "app\start.py" --restore
