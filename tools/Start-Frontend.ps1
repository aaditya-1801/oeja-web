. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Helpers.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Frontend (Vite)..." "INFO"

$FrontendPath = Join-Path $PSScriptRoot $config.frontend.path

# Pre-flight check: reuse an already-running app if it is healthy.
$ShouldStartFrontend = Assert-PortFree -Port $config.frontend.port -ServiceName "Frontend"

if (-not $ShouldStartFrontend) {
    Write-Log "Skipping frontend start because it is already available on port $($config.frontend.port)." "INFO"
    return
}

# ── Auto-install dependencies if node_modules is missing ────────────────────
if (-not (Test-Path (Join-Path $FrontendPath "node_modules"))) {
    Write-Log "First run detected: Installing Frontend dependencies (this may take a minute)..." "WARN"
    Start-Process -FilePath "npm.cmd" -ArgumentList "install" -WorkingDirectory $FrontendPath -Wait -NoNewWindow
}

$Runtime.FrontendProcess = Start-Process powershell `
    -WorkingDirectory $FrontendPath `
    -ArgumentList "-Command", "npm run dev" `
    -WindowStyle Hidden `
    -PassThru

Write-Log "Frontend process started (PID: $($Runtime.FrontendProcess.Id))." "SUCCESS"