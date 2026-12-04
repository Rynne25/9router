param(
    [ValidateSet("Auto", "Smart", "HotSync")][string]$Mode = "Auto",
    [switch]$SkipBuild,
    [switch]$SyncDeps,
    [switch]$Force,
    [switch]$ForceKillMitm,
    [switch]$DryRun,
    [string]$TargetRoot = "",
    [string]$TargetAppData = "$env:APPDATA",
    [switch]$SkipServiceRestart,
    [string]$LogFile = "$env:TEMP\9router-fast-deploy.log"
)

$ErrorActionPreference = "Stop"

try {
    $null = chcp 65001
    [Console]::InputEncoding  = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
} catch {}

$repoRoot = (Split-Path -Parent $PSScriptRoot)
if ([string]::IsNullOrWhiteSpace($TargetRoot)) {
    $TargetRoot = Join-Path $TargetAppData "npm\node_modules\9router"
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)

function Write-DeployLog {
    param([string]$Message, [string]$Color = "Cyan")
    $timestamp = (Get-Date -Format "HH:mm:ss")
    $line = "[{0}] {1}" -f $timestamp, $Message
    Write-Host $line -ForegroundColor $Color
    try {
        Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
    } catch {}
}

function Invoke-FastRobocopy {
    param(
        [string]$Source,
        [string]$Destination,
        [string[]]$ExtraArgs = @()
    )
    if (-not (Test-Path $Source)) { return }
    if (-not (Test-Path $Destination)) {
        New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    }

    $baseArgs = @(
        $Source,
        $Destination,
        "/MT:16",
        "/NFL",
        "/NDL",
        "/NJH",
        "/NJS",
        "/NP",
        "/R:2",
        "/W:1"
    )
    $allArgs = $baseArgs + $ExtraArgs

    $proc = Start-Process -FilePath "robocopy.exe" -ArgumentList $allArgs -NoNewWindow -Wait -PassThru
    $code = $proc.ExitCode
    # Robocopy exit codes: 0=no change, 1=copied, 2=extra files present, 3=copied+extra -> All success (< 8)
    if ($code -ge 8) {
        throw "Robocopy failed between '$Source' and '$Destination' with exit code $code"
    }
}

# 1. Analyze changes with fast-deploy-classifier.mjs
$classifierArgs = @(
    "$repoRoot\scripts\fast-deploy-classifier.mjs",
    "--repo", $repoRoot,
    "--target", $TargetRoot,
    "--mode", $Mode,
    "--json"
)
if ($SkipBuild) { $classifierArgs += "--skip-build" }
if ($SyncDeps) { $classifierArgs += "--sync-deps" }

$classifierOutput = & node $classifierArgs
if ($LASTEXITCODE -ne 0 -or -not $classifierOutput) {
    throw "Lỗi khi phân tích mã nguồn với fast-deploy-classifier.mjs"
}

$plan = $classifierOutput | ConvertFrom-Json
$resolvedMode = $plan.resolvedMode

Write-DeployLog ("9Router Fast Deploy | Mode: {0} (Yêu cầu: {1})" -f $resolvedMode, $Mode) "Cyan"
Write-DeployLog ("Lý do: {0}" -f $plan.reason) "Gray"
Write-DeployLog ("Phiên bản: Repo v{0} | Đang cài đặt: v{1}" -f $plan.repoVersion, $plan.installedVersion) "Gray"

# 2. Safety Guard for HotSync
if ($Mode -eq "HotSync" -and $plan.hasNextjsChanges -and -not $Force) {
    Write-Host ""
    Write-Host "⚠️  CẢNH BÁO BẢO VỆ (HotSync Safety Guard):" -ForegroundColor Yellow
    Write-Host "Bạn chọn chế độ HotSync (bỏ qua build Next.js) nhưng phát hiện $($plan.buckets.nextjs.Count) file UI/API đã thay đổi:" -ForegroundColor Yellow
    foreach ($f in ($plan.buckets.nextjs | Select-Object -First 8)) {
        Write-Host "   - $f" -ForegroundColor DarkYellow
    }
    if ($plan.buckets.nextjs.Count -gt 8) {
        Write-Host "   ... và $($plan.buckets.nextjs.Count - 8) file khác" -ForegroundColor DarkYellow
    }
    Write-Host ""
    Write-Host "👉 Giải pháp an toàn:" -ForegroundColor Cyan
    Write-Host "   1. Chạy chế độ Smart để tự động build nhanh: `npm run deploy:fast` hoặc `-Mode Smart`" -ForegroundColor White
    Write-Host "   2. Nếu cố ý chỉ hot-sync file backend/CLI mà không cần build UI: thêm `-Force`" -ForegroundColor White
    Write-Host ""
    exit 2
}

# 3. Dry-Run early exit
if ($DryRun) {
    Write-Host ""
    Write-Host "=== KẾ HOẠCH TRIỂN KHAI (DRY-RUN) ===" -ForegroundColor Green
    Write-Host ("- Chế độ thực thi     : {0}" -f $resolvedMode)
    Write-Host ("- Biên dịch Next.js   : {0}" -f $(if ($plan.needsNextBuild) { "CÓ (Incremental Turbopack)" } else { "BỎ QUA (Đã có bản build sẵn)" }))
    Write-Host ("- Biên dịch lại MITM  : {0}" -f $(if ($plan.rebuildMitm) { "CÓ (esbuild ~0.2s)" } else { "BỎ QUA" }))
    Write-Host ("- Đồng bộ Dependencies: {0}" -f $(if ($plan.syncDeps) { "CÓ (package.json thay đổi)" } else { "BỎ QUA (Giữ nguyên node_modules)" }))
    Write-Host ("- Thay đổi Next.js    : {0} files" -f $plan.buckets.nextjs.Count)
    Write-Host ("- Thay đổi CLI/HotSync: {0} files" -f $plan.buckets.hotsync.Count)
    Write-Host ("- Thay đổi MITM       : {0} files" -f $plan.buckets.mitm.Count)
    Write-Host ("- Thư mục đích        : {0}" -f $TargetRoot)
    Write-Host "=====================================" -ForegroundColor Green
    exit 0
}

# 4. Verify Target Root exists for real deploy
if (-not (Test-Path $TargetRoot)) {
    throw "Thư mục đích không tồn tại: $TargetRoot. Vui lòng chạy install-local-tgz.ps1 một lần đầu tiên để bootstrap."
}

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()
$buildTimeMs = 0

# 5. Build Phase BEFORE stopping service (Zero downtime during build!)
if ($resolvedMode -eq "Smart" -and $plan.needsNextBuild -and -not $SkipBuild) {
    Write-DeployLog "Đang biên dịch Next.js (Incremental Mode)..." "Yellow"
    $swBuild = [System.Diagnostics.Stopwatch]::StartNew()
    $env:NINEROUTER_INCREMENTAL = "1"
    & node "$repoRoot\cli\scripts\build-cli.js"
    if ($LASTEXITCODE -ne 0) {
        throw "Biên dịch Next.js thất bại (exit code $LASTEXITCODE)"
    }
    $swBuild.Stop()
    $buildTimeMs = $swBuild.ElapsedMilliseconds
    Write-DeployLog ("Biên dịch hoàn tất trong {0:N1}s" -f ($buildTimeMs / 1000)) "Green"
} elseif ($resolvedMode -eq "HotSync" -and $plan.rebuildMitm) {
    Write-DeployLog "Đang biên dịch nhanh MITM server (esbuild)..." "Yellow"
    $swMitm = [System.Diagnostics.Stopwatch]::StartNew()
    & node "$repoRoot\cli\scripts\buildMitm.js"
    if ($LASTEXITCODE -ne 0) {
        throw "Biên dịch MITM thất bại (exit code $LASTEXITCODE)"
    }
    $swMitm.Stop()
    Write-DeployLog ("Biên dịch MITM hoàn tất trong {0:N1}s" -f ($swMitm.ElapsedMilliseconds / 1000)) "Green"
}

# 6. Check UAC Elevation if service restart is required
if (-not $SkipServiceRestart -and -not $isAdmin) {
    Write-DeployLog "Yêu cầu quyền Administrator để dừng và cập nhật service 9Router..." "Yellow"
    $childArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Mode `"$resolvedMode`" -TargetRoot `"$TargetRoot`" -TargetAppData `"$TargetAppData`" -SkipBuild"
    if ($Force) { $childArgs += " -Force" }
    if ($ForceKillMitm) { $childArgs += " -ForceKillMitm" }
    if ($SyncDeps -or $plan.syncDeps) { $childArgs += " -SyncDeps" }

    $elevatedProc = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList $childArgs
    exit $elevatedProc.ExitCode
}

$swDowntime = [System.Diagnostics.Stopwatch]::StartNew()

$mitmChanged = ($plan.buckets.mitm.Count -gt 0) -or [bool]$plan.rebuildMitm
$shouldRestartMitm = $mitmChanged -or [bool]$ForceKillMitm

# 7. Fast Service Stop (When not skipped)
if (-not $SkipServiceRestart) {
    Write-DeployLog "Đang dừng 9Router service..." "Yellow"
    $taskExists = $false
    $prevErr = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $null = & schtasks.exe /query /tn "9Router-Admin" 2>&1
        if ($LASTEXITCODE -eq 0) {
            $taskExists = $true
            $null = & schtasks.exe /change /tn "9Router-Admin" /disable 2>&1
            $null = & schtasks.exe /end /tn "9Router-Admin" 2>&1
        }
    } catch {} finally {
        $ErrorActionPreference = $prevErr
    }

    $pidsToStop = New-Object System.Collections.Generic.HashSet[int]
    $portConns = Get-NetTCPConnection -LocalPort 20128 -State Listen -ErrorAction SilentlyContinue
    foreach ($conn in $portConns) {
        if ($conn.OwningProcess -and $conn.OwningProcess -ne $PID) {
            [void]$pidsToStop.Add([int]$conn.OwningProcess)
        }
    }

    $allProcs = Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction SilentlyContinue
    foreach ($proc in $allProcs) {
        if ($proc.ProcessId -eq $PID -or -not $proc.CommandLine) { continue }
        $cmd = $proc.CommandLine
        if (-not $shouldRestartMitm -and $cmd -like "*runtime\mitm*") { continue }
        if (
            ($proc.Name -eq "node.exe" -and ($cmd -like "*9router*" -or $cmd -like "*custom-server*")) -or
            ($cmd -like "*node_modules\9router*" -and $cmd -notlike "*fast-deploy*")
        ) {
            [void]$pidsToStop.Add([int]$proc.ProcessId)
        }
    }

    if ($shouldRestartMitm) {
        foreach ($mitmPidName in @(".mitm.pid", ".guardian.pid")) {
            $mitmPidFile = Join-Path $TargetAppData "9router\mitm\$mitmPidName"
            if (Test-Path $mitmPidFile) {
                $mPid = 0
                if ([int]::TryParse((Get-Content $mitmPidFile -Raw -ErrorAction SilentlyContinue).Trim(), [ref]$mPid) -and $mPid -ne $PID) {
                    [void]$pidsToStop.Add($mPid)
                }
            }
        }
    } else {
        Write-DeployLog "Giữ nguyên MITM :443 & Hosts Guardian đang chạy (không có thay đổi MITM)..." "DarkCyan"
    }

    foreach ($extraName in @("cloudflared", "tray_windows_release")) {
        $extras = Get-Process -Name $extraName -ErrorAction SilentlyContinue
        foreach ($ex in $extras) {
            if ($ex.Id -ne $PID) { [void]$pidsToStop.Add([int]$ex.Id) }
        }
    }

    if ($pidsToStop.Count -gt 0) {
        $prevErr = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            foreach ($targetPid in $pidsToStop) {
                $null = & taskkill.exe /F /T /PID $targetPid 2>&1
                Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
            }
        } catch {} finally {
            $ErrorActionPreference = $prevErr
        }
    }

    # Wait for port to be free (max 8s, 150ms check)
    $waitStart = Get-Date
    while (((Get-Date) - $waitStart).TotalSeconds -lt 8) {
        $busy = Get-NetTCPConnection -LocalPort 20128 -State Listen -ErrorAction SilentlyContinue
        if (-not $busy) { break }
        Start-Sleep -Milliseconds 150
    }
    Start-Sleep -Milliseconds 300
}

# 8. Delta Sync Phase (robocopy /MT:16)
$swSync = [System.Diagnostics.Stopwatch]::StartNew()
Write-DeployLog "Đang đồng bộ thay đổi vào $TargetRoot (Multi-threaded robocopy)..." "Cyan"

$cliDir = Join-Path $repoRoot "cli"
$cliAppDir = Join-Path $cliDir "app"
$targetAppDir = Join-Path $TargetRoot "app"

if ($resolvedMode -eq "Smart") {
    # 1. Top-level CLI files
    Copy-Item (Join-Path $cliDir "cli.js") $TargetRoot -Force
    Copy-Item (Join-Path $cliDir "package.json") $TargetRoot -Force
    Invoke-FastRobocopy (Join-Path $cliDir "hooks") (Join-Path $TargetRoot "hooks") @("/MIR")
    Invoke-FastRobocopy (Join-Path $cliDir "src") (Join-Path $TargetRoot "src") @("/MIR")

    # 2. Standalone App directory (Excluding node_modules by default for speed)
    Invoke-FastRobocopy $cliAppDir $targetAppDir @("/MIR", "/XD", "node_modules")

    # 3. node_modules sync only if dependencies changed or missing in target
    if ($plan.syncDeps -or -not (Test-Path (Join-Path $targetAppDir "node_modules"))) {
        Write-DeployLog "Đồng bộ thư mục node_modules do có thay đổi dependencies..." "Yellow"
        Invoke-FastRobocopy (Join-Path $cliAppDir "node_modules") (Join-Path $targetAppDir "node_modules") @("/MIR")
    }

    # 4. If CLI top-level dependencies changed
    if ($plan.cliDepsChanged) {
        Write-DeployLog "Cập nhật npm dependencies cấp CLI..." "Yellow"
        Push-Location $TargetRoot
        try {
            & npm.cmd install --omit=dev --no-audit --no-fund --prefer-offline 2>&1 | Out-Null
        } finally {
            Pop-Location
        }
    }
} else {
    # HotSync Mode: Copy only lightweight runtime assets
    Copy-Item (Join-Path $cliDir "cli.js") $TargetRoot -Force
    Copy-Item (Join-Path $cliDir "package.json") $TargetRoot -Force
    Invoke-FastRobocopy (Join-Path $cliDir "src") (Join-Path $TargetRoot "src") @("/MIR")
    Invoke-FastRobocopy (Join-Path $cliDir "hooks") (Join-Path $TargetRoot "hooks") @("/MIR")

    Copy-Item (Join-Path $repoRoot "custom-server.js") $targetAppDir -Force
    Copy-Item (Join-Path $repoRoot "package.json") $targetAppDir -Force

    Invoke-FastRobocopy (Join-Path $repoRoot "public") (Join-Path $targetAppDir "public") @("/MIR")
    Invoke-FastRobocopy (Join-Path $repoRoot "src\lib\updater") (Join-Path $targetAppDir "src\lib\updater") @("/MIR")

    $powSrc = Join-Path $repoRoot "open-sse\lib"
    $powDest = Join-Path $targetAppDir "open-sse\lib"
    if (Test-Path $powSrc) {
        if (-not (Test-Path $powDest)) { New-Item -ItemType Directory -Path $powDest -Force | Out-Null }
        foreach ($powFile in @("deepseek-pow-worker.mjs", "deepseek-pow-hash.js")) {
            $pf = Join-Path $powSrc $powFile
            if (Test-Path $pf) { Copy-Item $pf $powDest -Force }
        }
    }

    $bgRefreshSrc = Join-Path $repoRoot "src\sse\services\backgroundTokenRefresh.js"
    if (Test-Path $bgRefreshSrc) {
        $bgDestDir = Join-Path $targetAppDir "src\sse\services"
        if (-not (Test-Path $bgDestDir)) { New-Item -ItemType Directory -Path $bgDestDir -Force | Out-Null }
        Copy-Item $bgRefreshSrc $bgDestDir -Force
    }

    $mitmDest = Join-Path $targetAppDir "src\mitm"
    foreach ($mitmFile in @("server.js", "hostsGuardian.js")) {
        $mitmBundled = Join-Path $cliAppDir "src\mitm\$mitmFile"
        if (Test-Path $mitmBundled) {
            if (-not (Test-Path $mitmDest)) { New-Item -ItemType Directory -Path $mitmDest -Force | Out-Null }
            Copy-Item $mitmBundled $mitmDest -Force
        }
    }
}

# Invalidate stale MITM runtime copies only when MITM bundles changed or forced
if ($shouldRestartMitm) {
    $runtimeMitmDir = Join-Path $TargetAppData "9router\runtime\mitm"
    if (Test-Path $runtimeMitmDir) {
        Get-ChildItem -Path $runtimeMitmDir -Filter "*.js" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    }
}

# Write fast deploy state file
$statePayload = @{
    commitSha = $plan.commitSha
    version = $plan.repoVersion
    deployedAt = (Get-Date).ToString("o")
    mode = $resolvedMode
    depsHash = $plan.depsHash
} | ConvertTo-Json -Depth 3

$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText((Join-Path $TargetRoot ".fast-deploy-state.json"), $statePayload, $utf8NoBom)

$swSync.Stop()
$syncTimeMs = $swSync.ElapsedMilliseconds
Write-DeployLog ("Đồng bộ file hoàn tất trong {0:N1}s" -f ($syncTimeMs / 1000)) "Green"

# 9. Restart & Health Check
if (-not $SkipServiceRestart) {
    Write-DeployLog "Đang khởi động lại 9Router service..." "Yellow"
    $taskExists = $false
    $prevErr = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $null = & schtasks.exe /query /tn "9Router-Admin" 2>&1
        if ($LASTEXITCODE -eq 0) {
            $taskExists = $true
            $null = & schtasks.exe /change /tn "9Router-Admin" /enable 2>&1
            $null = & schtasks.exe /run /tn "9Router-Admin" 2>&1
        }
    } catch {} finally {
        $ErrorActionPreference = $prevErr
    }

    if (-not $taskExists) {
        $runner = Join-Path $TargetRoot "..\..\9router.cmd"
        if (-not (Test-Path $runner)) {
            $runner = (Get-Command 9router.cmd -ErrorAction SilentlyContinue).Source
        }
        if ($runner) {
            Start-Process -FilePath $runner -ArgumentList "--tray", "--skip-update" -WindowStyle Hidden
        }
    }

    # Health check
    $apiOk = $false
    $pollStart = Get-Date
    while (((Get-Date) - $pollStart).TotalSeconds -lt 15) {
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:20128/api/antigravity/plugins" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $apiOk = $true
                break
            }
        } catch {}
        Start-Sleep -Milliseconds 250
    }

    $swDowntime.Stop()
    $downtimeMs = $swDowntime.ElapsedMilliseconds

    if ($apiOk) {
        Write-DeployLog ("✅ Service trực tuyến tại :20128 (Downtime: {0:N1}s)" -f ($downtimeMs / 1000)) "Green"
    } else {
        Write-DeployLog "⚠️  Cảnh báo: Health check chưa phản hồi HTTP 200 sau 15s" "Yellow"
    }
}

$swTotal.Stop()
$totalTimeMs = $swTotal.ElapsedMilliseconds

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ("✨ FAST DEPLOY THÀNH CÔNG -> v{0}" -f $plan.repoVersion) -ForegroundColor Green
Write-Host ("   • Chế độ     : {0} ({1})" -f $resolvedMode, $plan.reason) -ForegroundColor White
Write-Host ("   • Build time : {0:N1}s" -f ($buildTimeMs / 1000)) -ForegroundColor Gray
Write-Host ("   • Sync time  : {0:N1}s" -f ($syncTimeMs / 1000)) -ForegroundColor Gray
Write-Host ("   • Tổng time  : {0:N1}s" -f ($totalTimeMs / 1000)) -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Green
