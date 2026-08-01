. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Helpers.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Waiting for Frontend..." "INFO"

Wait-UntilPortAvailable $config.frontend.port

Write-Log "Frontend Ready." "SUCCESS"