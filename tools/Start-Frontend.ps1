. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Frontend..." "INFO"

Start-Process powershell `
-WorkingDirectory (Join-Path $PSScriptRoot $config.frontend.path) `
-ArgumentList "npm run dev"

Write-Log "Frontend Started." "SUCCESS"