@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or is not on PATH.
  echo Install the LTS version from https://nodejs.org/en/download
  pause
  exit /b 1
)
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm enabled.
  pause
  exit /b 1
)
if not exist "node_modules\prettier\package.json" (
  echo Installing JavaScript development tools...
  call npm.cmd ci
  if errorlevel 1 (
    echo Installation failed. Check the message above and your internet connection.
    pause
    exit /b 1
  )
)
echo.
echo Open http://127.0.0.1:3000 after the server starts.
echo Keep this window open. Press Ctrl+C to stop.
echo.
call npm.cmd run dev
pause
