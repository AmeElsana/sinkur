@echo off
cd /d "%~dp0"
docker compose -f docker-compose.local.yml up --build -d --wait
if errorlevel 1 (
  echo Sinkur could not start. Make sure Docker Desktop is installed and running.
  pause
  exit /b 1
)
echo Sinkur is starting at http://localhost:3000
echo If the page is not ready yet, refresh it in a moment.
start "" http://localhost:3000/setup
pause
