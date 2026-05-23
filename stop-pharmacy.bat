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

echo Creating a backup before shutdown...
call npm run backup:today

if %ERRORLEVEL% NEQ 0 (
    echo Backup failed. Stopping the system anyway.
) else (
    echo Backup completed successfully.
)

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
