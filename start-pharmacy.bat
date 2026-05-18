@echo off
REM ============================================
REM Pharmacy POS System Starter
REM ============================================
REM This script starts the pharmacy app automatically

echo.
echo =========================================
echo  PHARMACY POS SYSTEM STARTING...
echo =========================================
echo.

REM Navigate to the folder where this script lives
cd /d "%~dp0"

REM Kill any existing Node processes to avoid port conflicts
taskkill /F /IM node.exe >nul 2>&1

REM Wait a moment for cleanup
timeout /t 2 /nobreak >nul

REM Start the development server
echo Starting server... Please wait.
echo.
npm run dev

REM If npm run dev closes, keep window open so user sees any errors
pause
