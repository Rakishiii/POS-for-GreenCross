@echo off
setlocal
REM ============================================
REM Pharmacy POS System Starter
REM ============================================
REM Builds and starts the same production server used from Command Prompt.

echo.
echo =========================================
echo  PHARMACY POS SYSTEM STARTING...
echo =========================================
echo.

REM Navigate to the folder where this script lives
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed or is not available in PATH.
    echo Install Node.js first, then run this file again.
    goto error
)

where npm >nul 2>&1
if errorlevel 1 (
    echo ERROR: npm is not installed or is not available in PATH.
    echo Install Node.js first, then run this file again.
    goto error
)

if not exist "node_modules\next" (
    echo Installing app dependencies... Please wait.
    call npm install
    if errorlevel 1 goto error
)

call npm run setup:secret
if errorlevel 1 goto error

REM Rebuild only when the code changed since the last build (saves minutes on startup).
node scripts\needs-build.mjs
if errorlevel 1 (
    echo App is already built. Skipping build.
) else (
    echo Building app... Please wait.
    call npm run build
    if errorlevel 1 goto error
)

echo Starting production server...
echo The server will listen on all network connections at port 3000.
echo On other devices, open: http://YOUR-LAPTOP-IP:3000
echo.
call npm run start
if errorlevel 1 goto error
goto end

:error
echo.
echo =========================================
echo  PHARMACY POS FAILED TO START
echo =========================================
echo Please read the error message above.
echo.
pause
exit /b 1

REM If npm run start closes, keep window open so user sees any errors
:end
pause