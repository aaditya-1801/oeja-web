. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Update-Env.ps1"

$config = Get-ToolkitConfig

# ── Resolve logs directory from config ─────────────────────────────────────
$LogsFolder = Join-Path $PSScriptRoot $config.logs.path

if (!(Test-Path $LogsFolder)) {
    New-Item -ItemType Directory -Path $LogsFolder | Out-Null
}

$CloudflaredExePath = "cloudflared"
$ChocoRealExe = "C:\ProgramData\chocolatey\lib\cloudflared\tools\cloudflared.exe"
if (Test-Path $ChocoRealExe) {
    $CloudflaredExePath = $ChocoRealExe
}

$CloudflaredCommand = Get-Command $CloudflaredExePath -ErrorAction SilentlyContinue
if (-not $CloudflaredCommand) {
    $Reason = "cloudflared is not installed or not available on PATH. Tunnel startup cannot continue."
    Write-Log $Reason "ERROR"
    if ($Runtime) { $Runtime.StartupFailed = $true; $Runtime.FailureReason = $Reason }
    if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
}

$VersionCheck = & $CloudflaredExePath --version 2>&1
if ($LASTEXITCODE -ne 0 -or ($VersionCheck -match 'Application Control policy|blocked this file')) {
    $Reason = "cloudflared is blocked by Windows Application Control policy. Tunnel startup cannot continue."
    Write-Log $Reason "ERROR"
    if ($Runtime) { $Runtime.StartupFailed = $true; $Runtime.FailureReason = $Reason }
    if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
}

# ── Helper: cleanly stop a failed tunnel attempt (cmd tree + orphaned cloudflared) ─
function Stop-TunnelAttempt {
    param(
        $Process,
        [int[]]$CloudflaredBefore = @()
    )

    if ($Process -and $Process.Id -gt 0) {
        taskkill /F /T /PID $Process.Id 2>&1 | Out-Null
    }

    $CloudflaredNow = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)
    $SpawnedIds = $CloudflaredNow | Where-Object { $_ -notin $CloudflaredBefore }
    foreach ($PidToKill in $SpawnedIds) {
        taskkill /F /PID $PidToKill 2>&1 | Out-Null
    }
}

# ── Helper: wait for trycloudflare URL in a log file ───────────────────────
function Wait-TunnelUrl {

    param(
        [string]$LogFile,
        [string]$Label,
        $Process = $null,
        [int]$TimeoutSeconds = 45
    )

    $Elapsed = 0

    while ($Elapsed -lt $TimeoutSeconds) {

        Start-Sleep -Seconds 1
        $Elapsed++

        if (Test-Path $LogFile) {

            $Content = Get-Content $LogFile -Raw -ErrorAction SilentlyContinue

            if ($Content) {
                $Match = [regex]::Match($Content, "https://[a-z0-9\-]+\.trycloudflare\.com")
                if ($Match.Success) {
                    return $Match.Value
                }
            }
        }

        if ($Process -and $Process.HasExited) {
            Write-Log "$Label tunnel process exited prematurely (ExitCode: $($Process.ExitCode)) after ${Elapsed}s." "WARN"
            return $null
        }
    }

    Write-Log "$Label tunnel URL not found after $TimeoutSeconds seconds. Check cloudflared installation or network connectivity." "ERROR"
    return $null
}

# ── Helper: start cloudflared silently, capturing all output to a log file ─
function Start-CloudflaredTunnel {

    param(
        [string]$Port,
        [string]$LogFile
    )

    if (Test-Path $LogFile) {
        try {
            Remove-Item $LogFile -Force -ErrorAction Stop
        } catch {
            Clear-Content $LogFile -ErrorAction SilentlyContinue
        }
    }

    $Process = Start-Process `
        -FilePath "cmd" `
        -ArgumentList "/c", "`"`"$CloudflaredExePath`" tunnel --url http://localhost:$Port >> `"$LogFile`" 2>&1`"" `
        -WindowStyle Hidden `
        -PassThru

    return $Process
}

# ── Phase A: Backend Tunnel ─────────────────────────────────────────────────
$BackendLog = Join-Path $LogsFolder "backendTunnel.log"
$MaxTunnelAttempts = 2
$BackendUrl = $null

for ($Attempt = 1; $Attempt -le $MaxTunnelAttempts; $Attempt++) {
    if ($Attempt -eq 1) {
        Write-Log "Starting Backend Tunnel..." "INFO"
    } else {
        Write-Log "Retrying Backend Tunnel (attempt $Attempt of $MaxTunnelAttempts)..." "WARN"
    }

    # Snapshot cloudflared PIDs before starting so we can identify ours precisely.
    $CloudflaredBefore = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)

    $TunnelProc = Start-CloudflaredTunnel `
        -Port $config.backend.port `
        -LogFile $BackendLog

    Write-Log "Waiting for Backend Tunnel URL (up to 45s)..." "INFO"

    $BackendUrl = Wait-TunnelUrl -LogFile $BackendLog -Label "Backend" -Process $TunnelProc -TimeoutSeconds 45

    if ($null -ne $BackendUrl) {
        $Runtime.BackendTunnel = $TunnelProc
        $CloudflaredAfter = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)
        $Runtime.BackendCloudflaredPID = ($CloudflaredAfter | Where-Object { $_ -notin $CloudflaredBefore }) |
            Select-Object -First 1
        break
    }

    Stop-TunnelAttempt -Process $TunnelProc -CloudflaredBefore $CloudflaredBefore
    Start-Sleep -Seconds 2
}

if ($null -eq $BackendUrl) {
    $Reason = "Cannot continue without Backend Tunnel URL after $MaxTunnelAttempts attempts."
    Write-Log $Reason "ERROR"
    if ($Runtime) {
        $Runtime.BackendTunnel = $null
        $Runtime.BackendCloudflaredPID = $null
        $Runtime.StartupFailed = $true
        $Runtime.FailureReason = $Reason
    }
    if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
}

Write-Log "Backend Tunnel Ready : $BackendUrl" "SUCCESS"

$Runtime.BackendUrl = $BackendUrl

# ── Update Frontend .env NOW so Vite picks up the correct API URL ───────────
Backup-Env
Update-FrontendApiUrl $BackendUrl

Write-Log "Frontend .env updated. Vite can now start with the correct API URL." "INFO"