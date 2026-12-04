@echo off
rem Zhani Eaux : copie datee de la base dans le dossier "sauvegardes".
cd /d "%~dp0"
start "" "app\python\pythonw.exe" "app\start.py" --backup
