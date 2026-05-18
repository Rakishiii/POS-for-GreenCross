@echo off
REM ============================================
REM Create Desktop Shortcuts for Pharmacy POS
REM ============================================

setlocal enabledelayedexpansion

set DESKTOP=%USERPROFILE%\Desktop
set PHARMACY_PATH=C:\Users\User\pharmacy-pos

REM Create Start Shortcut
powershell -Command "
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut('%DESKTOP%\START Pharmacy POS.lnk')
$Shortcut.TargetPath = '%PHARMACY_PATH%\start-pharmacy.bat'
$Shortcut.WorkingDirectory = '%PHARMACY_PATH%'
$Shortcut.Description = 'Click to start the Pharmacy POS system'
$Shortcut.IconLocation = 'C:\Windows\System32\cmd.exe,0'
$Shortcut.Save()
Write-Host 'Created: START Pharmacy POS.lnk'
"

REM Create Stop Shortcut
powershell -Command "
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut('%DESKTOP%\STOP Pharmacy POS.lnk')
$Shortcut.TargetPath = '%PHARMACY_PATH%\stop-pharmacy.bat'
$Shortcut.WorkingDirectory = '%PHARMACY_PATH%'
$Shortcut.Description = 'Click to stop the Pharmacy POS system'
$Shortcut.IconLocation = 'C:\Windows\System32\cmd.exe,0'
$Shortcut.Save()
Write-Host 'Created: STOP Pharmacy POS.lnk'
"

echo.
echo =========================================
echo Desktop shortcuts created successfully!
echo =========================================
echo.
echo You should now see on your Desktop:
echo   - START Pharmacy POS
echo   - STOP Pharmacy POS
echo.
echo Simply double-click START to launch the app!
echo.
pause
