@echo off
REM ============================================
REM Pharmacy POS System Stopper
REM ============================================
REM This script safely stops the pharmacy app

echo.
echo =========================================
echo  PHARMACY POS SYSTEM STOPPING...
echo =========================================
echo.

REM Kill Node processes
taskkill /F /IM node.exe >nul 2>&1

if %ERRORLEVEL% EQU 0 (
    echo Successfully stopped the pharmacy system.
) else (
    echo System was not running.
)

echo.
echo You can now safely close this window.
pause
