@echo off
setlocal
cd /d %~dp0
echo ============================================
echo ReLoop dependency installation
echo ============================================
where node >nul 2>nul || (
  echo Node.js was not found. Install Node.js 18 or newer first.
  pause
  exit /b 1
)
call npm install
if not exist .env copy .env.example .env
echo.
echo Installation finished.
echo 1. Open .env and enter your MySQL password.
echo 2. Run: npm run db:init
echo 3. Optional demo records: npm run db:demo
echo 4. Start with start-windows.bat
pause
