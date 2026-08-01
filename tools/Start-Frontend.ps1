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

$Runtime.FrontendProcess = Start-Process powershell `
    -WorkingDirectory $FrontendPath `
    -ArgumentList "-Command", "npm run dev" `
    -WindowStyle Hidden `
    -PassThru

Write-Log "Frontend process started (PID: $($Runtime.FrontendProcess.Id))." "SUCCESS"