. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Helpers.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Backend..." "INFO"

$BackendPath = Join-Path $PSScriptRoot $config.backend.path

# Pre-flight check: fail fast if port is already occupied by another process.
# This prevents the toolkit from creating a tunnel that points to the wrong app.
Assert-PortFree -Port $config.backend.port -ServiceName "Backend"

$Runtime.BackendProcess = Start-Process powershell `
    -WorkingDirectory $BackendPath `
    -ArgumentList "-Command", "npm run dev" `
    -WindowStyle Hidden `
    -PassThru

Write-Log "Backend process started (PID: $($Runtime.BackendProcess.Id))." "SUCCESS"