#Requires -Version 5.1
<#
.SYNOPSIS
  9Router 1-Click Self-Diagnosing & Self-Healing Installer for Windows.
.DESCRIPTION
  Checks Node.js (>= 20.18), refreshes PATH, safely stops running 9Router instances to avoid EBUSY,
  resolves latest release via zero-rate-limit GitHub redirect, validates the downloaded .tgz,
  installs globally via npm, and verifies `9router --version`.
#>
[CmdletBinding()]
param(
  [string]$Version = "latest",
  [string]$Repo = "Rynne25/9router",
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Step([string]$Msg) { Write-Host "`n[9Router] $Msg" -ForegroundColor Cyan }
function Write-Info([string]$Msg) { Write-Host "  [i] $Msg" -ForegroundColor Gray }
function Write-Ok([string]$Msg)   { Write-Host "  [OK] $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg) { Write-Host "  [!] $Msg" -ForegroundColor Yellow }
function Write-Err([string]$Msg)  { Write-Host "  [X] $Msg" -ForegroundColor Red }

function Refresh-SessionPath {
  $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
  $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
  $npmGlobal = Join-Path $env:APPDATA "npm"
  $parts = @($machinePath, $userPath, $npmGlobal) | Where-Object { $_ -and $_.Trim() -ne "" }
  $env:Path = ($parts -join ";")
}

function Ensure-NodeJs {
  Write-Step "1/5 Kiem tra Node.js & PATH..."
  Refresh-SessionPath
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    Write-Warn "Khong tim thay Node.js tren may nay."
    $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
    if ($winget) {
      Write-Host "  Dang tu dong cai dat Node.js LTS (22.x) qua winget..." -ForegroundColor Gray
      & winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
      Refresh-SessionPath
      $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
    }
    if (-not $nodeCmd) {
      Write-Err "Vui long tai va cai Node.js LTS (>= 22) tai: https://nodejs.org/en/download sau do chay lai script nay."
      exit 1
    }
  }

  $verRaw = (& $nodeCmd.Source -v).Trim().TrimStart("v")
  $ver = [Version]$verRaw
  if ($ver -lt [Version]"20.18.0") {
    Write-Err "Phien ban Node.js hien tai ($verRaw) qua cu. Can toi thieu Node.js 20.18+ (khuyen nghi Node 22 LTS)."
    exit 1
  }
  Write-Ok "Node.js v$verRaw ($($nodeCmd.Source))"

  $npmBin = Join-Path $env:APPDATA "npm"
  if (-not (Test-Path $npmBin)) { New-Item -ItemType Directory -Force -Path $npmBin | Out-Null }
  $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
  if ($userPath -notlike "*$npmBin*") {
    [System.Environment]::SetEnvironmentVariable("Path", ($userPath.TrimEnd(";") + ";" + $npmBin), "User")
    Refresh-SessionPath
    Write-Ok "Da bo sung $npmBin vao PATH nguoi dung."
  }
}

function Stop-Existing9Router {
  Write-Step "2/5 Dung tien trinh 9Router cu (tranh loi khoa tep EBUSY)..."
  try {
    $midFile = Join-Path $env:APPDATA "9router\machine-id"
    $secFile = Join-Path $env:APPDATA "9router\auth\cli-secret"
    if ((Test-Path $midFile) -and (Test-Path $secFile)) {
      $mid = (Get-Content $midFile -Raw).Trim()
      $sec = (Get-Content $secFile -Raw).Trim()
      $raw = $mid + "9r-cli-auth" + $sec
      $sha = [System.Security.Cryptography.SHA256]::Create()
      $bytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($raw))
      $token = [System.BitConverter]::ToString($bytes).Replace("-", "").Substring(0, 16).ToLower()
      Invoke-WebRequest -Uri "http://127.0.0.1:20128/api/version/shutdown" -Method POST -Headers @{ "x-9r-cli-token" = $token } -UseBasicParsing -TimeoutSec 2 -ErrorAction SilentlyContinue | Out-Null
    }
  } catch {}

  try { & schtasks.exe /end /tn "9Router-Admin" 2>&1 | Out-Null } catch {}

  Start-Sleep -Milliseconds 700
  try {
    $listeners = Get-NetTCPConnection -LocalPort 20128 -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $listeners) {
      Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    }
  } catch {}
  Write-Ok "Da don sach tien trinh cu (neu co)."
}

function Resolve-ReleaseTarballUrl {
  Write-Step "3/5 Tim goi cai dat 9Router moi nhat (khong bi rate-limit GitHub API)..."
  if ($Version -ne "latest") {
    $cleanTag = if ($Version.StartsWith("v")) { $Version } else { "v$Version" }
    $verNum = $cleanTag.TrimStart("v")
    return @(
      "https://github.com/$Repo/releases/download/$cleanTag/9router-$verNum.tgz",
      "https://github.com/$Repo/releases/download/$cleanTag/9router.tgz"
    )
  }

  $tag = $null
  try {
    $req = [System.Net.HttpWebRequest]::Create("https://github.com/$Repo/releases/latest")
    $req.Method = "GET"
    $req.AllowAutoRedirect = $false
    $req.UserAgent = "9router-installer"
    $req.Timeout = 15000
    $resp = $req.GetResponse()
    $loc = $resp.Headers["Location"]
    $resp.Close()
    if ($loc -match "/releases/tag/([^/?#]+)$") {
      $tag = $Matches[1]
    }
  } catch [System.Net.WebException] {
    if ($_.Exception.Response -and $_.Exception.Response.Headers["Location"]) {
      $loc = $_.Exception.Response.Headers["Location"]
      if ($loc -match "/releases/tag/([^/?#]+)$") {
        $tag = $Matches[1]
      }
    }
  }

  $urls = @()
  if ($tag) {
    $verNum = $tag.TrimStart("v")
    Write-Ok "Phat hien ban moi nhat: $tag"
    $urls += "https://github.com/$Repo/releases/download/$tag/9router-$verNum.tgz"
    $urls += "https://github.com/$Repo/releases/download/$tag/9router.tgz"
  }
  $urls += "https://github.com/$Repo/releases/latest/download/9router.tgz"
  return $urls
}

function Download-And-Install([string[]]$CandidateUrls) {
  Write-Step "4/5 Tai ve va cai dat 9Router..."

  $npmGlobalRoot = (& npm.cmd root -g 2>$null | Out-String).Trim()
  $existingPkgDir = if ($npmGlobalRoot) { Join-Path $npmGlobalRoot "9router" } else { $null }
  $tarCmd = Get-Command tar.exe -ErrorAction SilentlyContinue
  $oldDepsFile = if ($existingPkgDir) { Join-Path $existingPkgDir "app\.fast-build-deps.sha256" } else { $null }

  # Ultra-fast Delta Patch path (~3-5s, skips node_modules when dependencies are unchanged)
  if ($existingPkgDir -and $tarCmd -and $oldDepsFile -and (Test-Path $oldDepsFile) -and (Test-Path (Join-Path $existingPkgDir "app\node_modules")) -and (Test-Path (Join-Path $existingPkgDir "node_modules")) -and (Test-Path (Join-Path $existingPkgDir "cli.js"))) {
    $oldDepsHash = (Get-Content $oldDepsFile -Raw -ErrorAction SilentlyContinue).Trim()
    if ($oldDepsHash) {
      $patchUrl = $null
      foreach ($u in $CandidateUrls) {
        if ($u -match "^(https://.*/)[^/]+\.tgz$") {
          $patchUrl = $Matches[1] + "9router-patch.tgz"
          break
        }
      }
      if ($patchUrl) {
        $patchTmp = Join-Path $env:TEMP ("9router-patch-" + [Guid]::NewGuid().ToString("N").Substring(0, 8) + ".tgz")
        try {
          Write-Host "  Dang kiem tra goi cap nhat sieu nhanh (delta patch): $patchUrl" -ForegroundColor Gray
          Invoke-WebRequest -Uri $patchUrl -OutFile $patchTmp -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 60
          if ((Test-Path $patchTmp) -and ((Get-Item $patchTmp).Length -gt 100000)) {
            $patchBytes = [System.IO.File]::ReadAllBytes($patchTmp)
            if ($patchBytes.Length -ge 2 -and $patchBytes[0] -eq 0x1F -and $patchBytes[1] -eq 0x8B) {
              $newDepsHash = (& tar.exe -xOzf $patchTmp "package/app/.fast-build-deps.sha256" 2>$null | Out-String).Trim()
              if ($newDepsHash -and ($newDepsHash -eq $oldDepsHash)) {
                Write-Ok ("Tai delta patch thanh cong (" + [Math]::Round($patchBytes.Length / 1MB, 2) + " MB) — dependencies khong doi, cap nhat sieu nhanh...")
                Remove-Item (Join-Path $existingPkgDir "app\.next-cli-build\static") -Recurse -Force -ErrorAction SilentlyContinue
                Remove-Item (Join-Path $existingPkgDir "app\.next-cli-build\server") -Recurse -Force -ErrorAction SilentlyContinue
                & tar.exe -xzf $patchTmp -C $existingPkgDir --strip-components=1 2>$null
                if ($LASTEXITCODE -eq 0) {
                  $postInstall = Join-Path $existingPkgDir "hooks\postinstall.js"
                  if (Test-Path $postInstall) {
                    & node $postInstall
                  }
                  Write-Ok "Cap nhat delta patch hoan tat!"
                  return
                }
              } else {
                Write-Info "Dependencies co thay doi — chuyen sang tai goi day du..."
              }
            }
          }
        } catch {
          Write-Info "Khong dung duoc delta patch ($($_.Exception.Message)), chuyen sang tai goi day du..."
        } finally {
          if (Test-Path $patchTmp) { Remove-Item $patchTmp -Force -ErrorAction SilentlyContinue }
        }
      }
    }
  }

  $tmpFile = Join-Path $env:TEMP ("9router-install-" + [Guid]::NewGuid().ToString("N").Substring(0, 8) + ".tgz")
  $downloaded = $false

  foreach ($url in $CandidateUrls) {
    try {
      Write-Host "  Dang tai: $url" -ForegroundColor Gray
      Invoke-WebRequest -Uri $url -OutFile $tmpFile -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 180
      if ((Test-Path $tmpFile) -and ((Get-Item $tmpFile).Length -gt 500000)) {
        $bytes = [System.IO.File]::ReadAllBytes($tmpFile)
        if ($bytes.Length -ge 2 -and $bytes[0] -eq 0x1F -and $bytes[1] -eq 0x8B) {
          $downloaded = $true
          Write-Ok ("Tai thanh cong (" + [Math]::Round($bytes.Length / 1MB, 2) + " MB)")
          break
        }
      }
    } catch {
      Write-Warn "Khong tai duoc tu $url ($($_.Exception.Message))"
    }
  }

  if (-not $downloaded) {
    Write-Err "Khong the tai goi 9Router tu GitHub. Kiem tra ket noi mang/VPN hoac tai file .tgz thu cong."
    exit 1
  }

  try {
    $fastInstalled = $false
    if ($existingPkgDir -and $tarCmd -and (Test-Path (Join-Path $existingPkgDir "node_modules")) -and (Test-Path (Join-Path $existingPkgDir "cli.js"))) {
      Write-Info "Dang cap nhat nhanh tai cho (tar fast-path)..."
      Remove-Item (Join-Path $existingPkgDir "app\.next-cli-build\static") -Recurse -Force -ErrorAction SilentlyContinue
      Remove-Item (Join-Path $existingPkgDir "app\.next-cli-build\server") -Recurse -Force -ErrorAction SilentlyContinue
      & tar.exe -xzf $tmpFile -C $existingPkgDir --strip-components=1 2>$null
      if ($LASTEXITCODE -eq 0) {
        $postInstall = Join-Path $existingPkgDir "hooks\postinstall.js"
        if (Test-Path $postInstall) {
          & node $postInstall
        }
        $fastInstalled = $true
        Write-Ok "Cap nhat nhanh hoan tat!"
      } else {
        Write-Warn "Tar fast-path khong kha dung, chuyen sang npm install..."
      }
    }

    if (-not $fastInstalled) {
      & npm.cmd install -g $tmpFile --no-audit --no-fund --force
      if ($LASTEXITCODE -ne 0) {
        throw "npm install tra ve ma loi $LASTEXITCODE"
      }
    }
  } finally {
    if (Test-Path $tmpFile) { Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue }
  }
}

function Verify-Installation {
  Write-Step "5/5 Kiem chung cai dat..."
  Refresh-SessionPath
  $cliCmd = Get-Command 9router -ErrorAction SilentlyContinue
  if (-not $cliCmd) {
    Write-Warn "Khong tim thay lenh '9router' trong PATH phien hien tai. Hay dong va mo lai terminal."
  } else {
    $v = (& 9router --version 2>&1) | Out-String
    Write-Ok "9Router da san sang: $($v.Trim())"
  }

  if (-not $NoStart) {
    Write-Host "`nKhoi dong 9Router Dashboard tai http://localhost:20128 ..." -ForegroundColor Green
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c 9router" -WindowStyle Normal
  }
}

Ensure-NodeJs
Stop-Existing9Router
$urls = Resolve-ReleaseTarballUrl
Download-And-Install -CandidateUrls $urls
Verify-Installation
