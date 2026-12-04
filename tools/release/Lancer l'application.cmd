@echo off
rem Zhani Eaux : demarre le serveur (sans fenetre noire) puis ouvre l'application.
rem Arret : "Arreter l'application" (ou arret du PC).
cd /d "%~dp0"
if not exist "app\python\pythonw.exe" (
  echo Fichier manquant : app\python\pythonw.exe
  echo Recopiez le dossier ZhaniEaux complet.
  pause
  exit /b 1
)
if not exist "donnees\settings.env" if not exist "config\settings.env" (
  title Zhani Eaux - premiere utilisation
  chcp 65001 >nul
  "app\python\python.exe" "app\start.py" --password
  if errorlevel 1 ( pause & exit /b 1 )
)
start "" "app\python\pythonw.exe" "app\start.py"
