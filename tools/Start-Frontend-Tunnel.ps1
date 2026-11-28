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
    Write-Log "cloudflared is not installed or not available on PATH. Tunnel startup cannot continue." "ERROR"
    exit 1
}

$VersionCheck = & $CloudflaredExePath --version 2>&1
if ($LASTEXITCODE -ne 0 -or ($VersionCheck -match 'Application Control policy|blocked this file')) {
    Write-Log "cloudflared is blocked by Windows Application Control policy. Tunnel startup cannot continue." "ERROR"
    exit 1
}

# ── Helper functions (self-contained so this module can run independently) ──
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

# ── Phase B: Frontend Tunnel ────────────────────────────────────────────────
Write-Log "Starting Frontend Tunnel..." "INFO"

$FrontendLog = Join-Path $LogsFolder "frontendTunnel.log"

# Snapshot cloudflared PIDs before starting to identify exactly which process is ours.
$CloudflaredBefore = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)

$Runtime.FrontendTunnel = Start-CloudflaredTunnel `
    -Port $config.frontend.port `
    -LogFile $FrontendLog

Write-Log "Waiting for Frontend Tunnel URL (up to 60s)..." "INFO"

$FrontendUrl = Wait-TunnelUrl -LogFile $FrontendLog -Label "Frontend"

if ($null -eq $FrontendUrl) {
    Write-Log "Cannot continue without Frontend Tunnel URL. Exiting." "ERROR"
    exit 1
}

# Capture the cloudflared PID that appeared after we started our tunnel.
$CloudflaredAfter = @((Get-Process cloudflared -ErrorAction SilentlyContinue).Id)
$Runtime.FrontendCloudflaredPID = ($CloudflaredAfter | Where-Object { $_ -notin $CloudflaredBefore }) |
    Select-Object -First 1

Write-Log "Frontend Tunnel Ready : $FrontendUrl" "SUCCESS"

$Runtime.FrontendUrl = $FrontendUrl

Write-Log "Tunnel Initialization Completed." "SUCCESS"
