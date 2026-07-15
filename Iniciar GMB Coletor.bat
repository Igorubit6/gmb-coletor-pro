@echo off
title GMB Coletor Pro
cd /d "%~dp0"

rem Se o servidor ja estiver rodando, nao tenta subir outro:
rem so abre o navegador e fecha esta janela.
netstat -ano | findstr /C:":8765 " | findstr LISTENING >nul 2>&1
if %errorlevel%==0 (
  echo Servidor ja esta rodando — abrindo o navegador...
  start "" http://localhost:8765
  timeout /t 2 >nul
  exit /b
)

echo ============================================
echo   GMB Coletor Pro
echo   Servidor: http://localhost:8765
echo   Para encerrar, feche esta janela.
echo ============================================
start "" http://localhost:8765
python server.py
pause
