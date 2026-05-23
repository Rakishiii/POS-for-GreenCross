@echo off
setlocal

cd /d "%~dp0\.."
call npm run backup:today

endlocal