. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Backend..." "INFO"

Start-Process powershell `
-WorkingDirectory (Join-Path $PSScriptRoot $config.backend.path) `
-ArgumentList "npm run dev"

Write-Log "Backend Started." "SUCCESS"