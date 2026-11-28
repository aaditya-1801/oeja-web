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
    Write-Log "cloudflared is not installed or not available on PATH. Tunnel startup cannot continue." "ERROR"
    exit 1
}

$VersionCheck = & $CloudflaredExePath --version 2>&1
if ($LASTEXITCODE -ne 0 -or ($VersionCheck -match 'Application Control policy|blocked this file')) {
    Write-Log "cloudflared is blocked by Windows Application Control policy. Tunnel startup cannot continue." "ERROR"
    exit 1
}

# ── Helper: wait for trycloudflare URL in a log file ───────────────────────
function Wait-TunnelUrl {

    param(
        [string]$LogFile,
        [string]$Label,
        [int]$TimeoutSeconds = 60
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
    }

    Write-Log "$Label tunnel URL not found after $TimeoutSeconds seconds. Check cloudflared installation." "ERROR"
    return $null
}

# ── Helper: start cloudflared silently, capturing all output to a log file ─
function Start-CloudflaredTunnel {

    param(
        [string]$Port,
        [string]$LogFile
    )

    if (Test-Path $LogFile) { Remove-Item $LogFile -Force }

    $Process = Start-Process `
        -FilePath "cmd" `
        -ArgumentList "/c", "`"`"$CloudflaredExePath`" tunnel --url http://localhost:$Port >> `"$LogFile`" 2>&1`"" `
        -WindowStyle Hidden `
        -PassThru

    return $Process
}

# ── Phase A: Backend Tunnel ─────────────────────────────────────────────────
Write-Log "Starting Backend Tunnel..." "INFO"

$BackendLog = Join-Path $LogsFolder "backendTunnel.log"

# Snapshot cloudflared PIDs before starting so we can identify ours precisely.
$CloudflaredBefore = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)

$Runtime.BackendTunnel = Start-CloudflaredTunnel `
    -Port $config.backend.port `
    -LogFile $BackendLog

Write-Log "Waiting for Backend Tunnel URL (up to 60s)..." "INFO"

$BackendUrl = Wait-TunnelUrl -LogFile $BackendLog -Label "Backend"

if ($null -eq $BackendUrl) {
    Write-Log "Cannot continue without Backend Tunnel URL. Exiting." "ERROR"
    exit 1
}

# Capture the cloudflared PID that was NOT present before we started.
# This prevents us from tracking a cloudflared instance belonging to another project.
$CloudflaredAfter = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)
$Runtime.BackendCloudflaredPID = ($CloudflaredAfter | Where-Object { $_ -notin $CloudflaredBefore }) |
    Select-Object -First 1

Write-Log "Backend Tunnel Ready : $BackendUrl" "SUCCESS"

$Runtime.BackendUrl = $BackendUrl

# ── Update Frontend .env NOW so Vite picks up the correct API URL ───────────
Backup-Env
Update-FrontendApiUrl $BackendUrl

Write-Log "Frontend .env updated. Vite can now start with the correct API URL." "INFO"