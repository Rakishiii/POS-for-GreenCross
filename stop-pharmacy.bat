@echo off
setlocal EnableExtensions EnableDelayedExpansion

REM Stopping a server started by an elevated process requires Administrator rights.
fltmc >nul 2>&1
if errorlevel 1 (
    echo Requesting Administrator permission to stop Pharmacy POS...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -WorkingDirectory '%~dp0' -Verb RunAs"
    exit /b
)

REM ============================================
REM Pharmacy POS System Stopper
REM ============================================
REM This script safely stops the pharmacy app

echo.
echo =========================================
echo  PHARMACY POS SYSTEM STOPPING...
echo =========================================
echo.

REM Always run commands from the project folder.
cd /d "%~dp0"

echo Creating a backup before shutdown...
call npm run backup:today

if errorlevel 1 (
    echo Backup failed. Stopping the system anyway.
) else (
    echo Backup completed successfully.
)

REM Find the process that is actually listening on the Pharmacy POS port.
set "SERVER_PID="
for /f "tokens=5" %%P in ('netstat -ano -p TCP ^| findstr /R /C:":3000 .*LISTENING"') do (
    if not defined SERVER_PID set "SERVER_PID=%%P"
)

if not defined SERVER_PID (
    echo System was not running.
    goto stopped
)

echo Stopping Pharmacy POS process !SERVER_PID!...
powershell -NoProfile -Command "Stop-Process -Id !SERVER_PID! -Force -ErrorAction Stop" >nul 2>&1
if errorlevel 1 (
    echo ERROR: Could not stop process !SERVER_PID!.
    echo Please approve the Administrator prompt and try again.
    goto error
)

timeout /t 1 /nobreak >nul
netstat -ano -p TCP | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
    echo ERROR: Port 3000 is still in use.
    goto error
)

echo Successfully stopped the pharmacy system.

:stopped
echo.
echo You can now safely close this window.
pause
exit /b 0

:error
echo.
echo The Pharmacy POS server was not stopped.
pause
exit /b 1
