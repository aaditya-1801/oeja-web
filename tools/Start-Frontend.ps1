. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Helpers.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Frontend (Vite)..." "INFO"

$FrontendPath = Join-Path $PSScriptRoot $config.frontend.path

# Pre-flight check: fail fast if port is already occupied by another process.
Assert-PortFree -Port $config.frontend.port -ServiceName "Frontend"

$Runtime.FrontendProcess = Start-Process powershell `
    -WorkingDirectory $FrontendPath `
    -ArgumentList "-Command", "npm run dev" `
    -WindowStyle Hidden `
    -PassThru

Write-Log "Frontend process started (PID: $($Runtime.FrontendProcess.Id))." "SUCCESS"