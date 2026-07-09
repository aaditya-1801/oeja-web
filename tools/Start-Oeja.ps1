. "$PSScriptRoot\Logger.ps1"

Write-Log "===================================" "INFO"
Write-Log "Starting Oeja Toolkit" "INFO"
Write-Log "===================================" "INFO"

& "$PSScriptRoot\Start-Backend.ps1"

& "$PSScriptRoot\Wait-For-Backend.ps1"

& "$PSScriptRoot\Start-Frontend.ps1"

& "$PSScriptRoot\Wait-For-Frontend.ps1"

Write-Log "Backend and Frontend Started Successfully." "SUCCESS"