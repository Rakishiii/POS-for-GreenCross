$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$taskName = 'PharmacyPOSDailyBackup'
$backupScript = Join-Path $repoRoot 'scripts\run-daily-backup.bat'

if (-not (Test-Path $backupScript)) {
    throw "Backup runner not found: $backupScript"
}

$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$backupScript`""
$trigger = New-ScheduledTaskTrigger -Daily -At 7:30PM
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description 'Daily Pharmacy POS backup at 7:30 PM' -Force | Out-Null

Write-Host "Scheduled task '$taskName' created for 7:30 PM daily."