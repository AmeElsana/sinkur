@echo off
cd /d "%~dp0"
title Sinkur Setup
echo Starting Sinkur. On the first run, setup may take a few minutes.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1"
if errorlevel 1 (
  echo.
  echo Sinkur could not start. Check the message above and your internet connection, then retry.
  pause
  exit /b 1
)
