# Setup Windows Scheduled Task to run 9Router silently in System Tray with Administrator privileges (zero console window, zero conflicts)
$ErrorActionPreference = "Stop"

$taskName = "9Router-Admin"
$nodePath = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $nodePath) {
    $nodePath = "$env:ProgramFiles\nodejs\node.exe"
}

$cliPath = "$env:APPDATA\npm\node_modules\9router\cli.js"
$dataDir = "$env:APPDATA\9router"
$launcherDir = Join-Path $env:ProgramData "9router"
$vbsLauncherPath = Join-Path $launcherDir "launch-tray.vbs"

# Check if elevated
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "Re-launching with Administrator privileges to register Scheduled Task..." -ForegroundColor Cyan
    Start-Process powershell -Verb RunAs -Wait -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

# 1. Remove conflicting startup entries so only ONE autostart mechanism exists
Unregister-ScheduledTask -TaskName "Start9RouterAdmin" -Confirm:$false -ErrorAction SilentlyContinue
$legacyStartupVbs = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup\9router.vbs"
if (Test-Path $legacyStartupVbs) {
    Remove-Item $legacyStartupVbs -Force -ErrorAction SilentlyContinue
}
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "9router" -ErrorAction SilentlyContinue
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "9Router" -ErrorAction SilentlyContinue

# 2. Write hidden VBS launcher into admin-protected ProgramData directory (SW_HIDE = 0, waitOnReturn = True)
New-Item -ItemType Directory -Force -Path $launcherDir | Out-Null
$vbsContent = "Set WshShell = CreateObject(`"WScript.Shell`")`r`nWshShell.Run `"`"`"$nodePath`"`" `"`"$cliPath`"`" --tray --skip-update`", 0, True`r`n"
[System.IO.File]::WriteAllText($vbsLauncherPath, $vbsContent, [System.Text.Encoding]::ASCII)
# Lock ACL on elevated VBS launcher so non-admin user processes cannot tamper with RunLevel Highest task
& icacls $vbsLauncherPath /inheritance:r /grant:r "SYSTEM:(F)" "Administrators:(F)" "Users:(RX)" | Out-Null
# Clean up legacy user-writable launcher if present
$legacyUserVbs = Join-Path $dataDir "launch-tray.vbs"
if (Test-Path $legacyUserVbs) {
    Remove-Item $legacyUserVbs -Force -ErrorAction SilentlyContinue
}

$wscriptPath = "$env:SystemRoot\System32\wscript.exe"
$action = New-ScheduledTaskAction -Execute $wscriptPath -Argument "//B //Nologo `"$vbsLauncherPath`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -Hidden `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Days 0)

# Register or update task
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
Write-Host "[OK] Scheduled Task '$taskName' registered (Tray-Only Hidden, AtLogOn, Highest Admin, IgnoreNew)." -ForegroundColor Green

# Create 9router-admin.cmd in npm global directory so user can type '9router-admin' in terminal
$npmDir = "$env:APPDATA\npm"
if (Test-Path $npmDir) {
    $cmdPath = "$npmDir\9router-admin.cmd"
    $cmdContent = "@echo off`r`nschtasks /run /tn `"$taskName`" >nul 2>&1`r`necho [9Router] Started silently in System Tray (Administrator).`r`n"
    [System.IO.File]::WriteAllText($cmdPath, $cmdContent, [System.Text.Encoding]::ASCII)
    Write-Host "[OK] Command '9router-admin' created at $cmdPath" -ForegroundColor Green
}

# Create Desktop Shortcut
$wsh = New-Object -ComObject WScript.Shell
$desktop = [System.Environment]::GetFolderPath("Desktop")
$iconFile = "$env:APPDATA\npm\node_modules\9router\src\cli\tray\icon.ico"
$shortcut = $wsh.CreateShortcut("$desktop\9Router (Admin).lnk")
$shortcut.TargetPath = "schtasks.exe"
$shortcut.Arguments = "/run /tn `"$taskName`""
$shortcut.WindowStyle = 7
$shortcut.IconLocation = if (Test-Path $iconFile) { "$iconFile,0" } else { "$nodePath,0" }
$shortcut.Description = "Start 9Router silently in System Tray with Administrator privileges"
$shortcut.Save()
Write-Host "[OK] Desktop shortcut '9Router (Admin)' updated!" -ForegroundColor Green
