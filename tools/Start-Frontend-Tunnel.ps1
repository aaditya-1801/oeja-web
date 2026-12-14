. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

$LogsFolder = Join-Path $PSScriptRoot $config.logs.path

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

# ── Helper functions (self-contained so this module can run independently) ──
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

# ── Phase B: Frontend Tunnel ────────────────────────────────────────────────
$FrontendLog = Join-Path $LogsFolder "frontendTunnel.log"
$MaxTunnelAttempts = 2
$FrontendUrl = $null

for ($Attempt = 1; $Attempt -le $MaxTunnelAttempts; $Attempt++) {
    if ($Attempt -eq 1) {
        Write-Log "Starting Frontend Tunnel..." "INFO"
    } else {
        Write-Log "Retrying Frontend Tunnel (attempt $Attempt of $MaxTunnelAttempts)..." "WARN"
    }

    # Snapshot cloudflared PIDs before starting to identify exactly which process is ours.
    $CloudflaredBefore = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)

    $TunnelProc = Start-CloudflaredTunnel `
        -Port $config.frontend.port `
        -LogFile $FrontendLog

    Write-Log "Waiting for Frontend Tunnel URL (up to 45s)..." "INFO"

    $FrontendUrl = Wait-TunnelUrl -LogFile $FrontendLog -Label "Frontend" -Process $TunnelProc -TimeoutSeconds 45

    if ($null -ne $FrontendUrl) {
        $Runtime.FrontendTunnel = $TunnelProc
        $CloudflaredAfter = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)
        $Runtime.FrontendCloudflaredPID = ($CloudflaredAfter | Where-Object { $_ -notin $CloudflaredBefore }) |
            Select-Object -First 1
        break
    }

    Stop-TunnelAttempt -Process $TunnelProc -CloudflaredBefore $CloudflaredBefore
    Start-Sleep -Seconds 2
}

if ($null -eq $FrontendUrl) {
    $Reason = "Cannot continue without Frontend Tunnel URL after $MaxTunnelAttempts attempts."
    Write-Log $Reason "ERROR"
    if ($Runtime) {
        $Runtime.FrontendTunnel = $null
        $Runtime.FrontendCloudflaredPID = $null
        $Runtime.StartupFailed = $true
        $Runtime.FailureReason = $Reason
    }
    if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
}

Write-Log "Frontend Tunnel Ready : $FrontendUrl" "SUCCESS"

$Runtime.FrontendUrl = $FrontendUrl

Write-Log "Tunnel Initialization Completed." "SUCCESS"
