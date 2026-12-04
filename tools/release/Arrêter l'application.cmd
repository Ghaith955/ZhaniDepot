@echo off
rem Zhani Eaux : arret propre du serveur.
cd /d "%~dp0"
start "" "app\python\pythonw.exe" "app\start.py" --stop
