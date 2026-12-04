@echo off
setlocal
REM ============================================
REM Pharmacy POS Updater
REM ============================================
REM Gets the newest version of the POS and updates the database structure.
REM Your data (medicines, batches, sales, accounts) stays in prisma\dev.db and is
REM backed up before anything changes.

cd /d "%~dp0"

echo.
echo =========================================
echo  PHARMACY POS UPDATE
echo =========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed or is not available in PATH.
    goto error
)

REM 1. The POS must be stopped so the database is not in use.
netstat -ano -p TCP | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
    echo The POS is still running.
    echo Close it first with stop-pharmacy.bat, then run this file again.
    goto error
)

REM 2. Keep a copy of the old database backup file before the new code removes it from the folder.
if exist "prisma\dev.db.bak" (
    if not exist "backups" mkdir "backups"
    copy /Y "prisma\dev.db.bak" "backups\dev.db.bak.saved" >nul
    echo Saved prisma\dev.db.bak to backups\dev.db.bak.saved
)

REM 3. Download the newest code from GitHub (only if this folder came from GitHub).
if exist ".git" (
    where git >nul 2>&1
    if errorlevel 1 (
        echo ERROR: Git is not installed, so the new code cannot be downloaded.
        goto error
    )
    echo Downloading the newest version...
    git -c safe.directory=* pull --ff-only origin main
    if errorlevel 1 (
        echo.
        echo ERROR: Could not download the update.
        echo This usually means files in this folder were edited by hand,
        echo or the internet is not connected. Nothing was changed.
        goto error
    )
) else (
    echo This folder is not linked to GitHub. Using the code already in this folder.
)

REM 4. Install packages for the new version.
echo.
echo Installing packages... Please wait.
call npm install --no-audit --no-fund
if errorlevel 1 goto error

REM 5. Make sure .env has the required settings.
call node scripts\ensure-env.mjs
if errorlevel 1 goto error

REM 6. Back up and update the database structure (keeps all data).
echo.
call node scripts\update-database.mjs
if errorlevel 1 goto error

REM 7. Build the new version.
echo.
echo Building the app... Please wait.
call npm run build
if errorlevel 1 goto error

echo.
echo =========================================
echo  UPDATE COMPLETE
echo =========================================
echo Start the POS with start-pharmacy.bat.
echo Everyone needs to log in again once after this update.
echo.
pause
exit /b 0

:error
echo.
echo =========================================
echo  UPDATE STOPPED
echo =========================================
echo Your data was not deleted. A backup of the database is in the backups folder.
echo.
pause
exit /b 1
