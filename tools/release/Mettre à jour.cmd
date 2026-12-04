@echo off
rem Zhani Eaux : installe un paquet "Mise a jour Zhani Eaux....zip" (glisse sur ce fichier, ou trouve
rem dans ce dossier / Telechargements / Bureau). Les donnees et sauvegardes ne sont jamais touchees.
cd /d "%~dp0"
chcp 65001 >nul
title Zhani Eaux - mise a jour
"app\python\python.exe" "app\start.py" --update %1
