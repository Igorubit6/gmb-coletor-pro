@echo off
title GMB Coletor Pro
cd /d "%~dp0"
echo ============================================
echo   GMB Coletor Pro
echo   Servidor: http://localhost:8765
echo   Para encerrar, feche esta janela.
echo ============================================
start "" http://localhost:8765
python server.py
pause
