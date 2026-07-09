. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Helpers.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Waiting for Backend..." "INFO"

Wait-UntilPortAvailable $config.backend.port

Write-Log "Backend Ready." "SUCCESS"