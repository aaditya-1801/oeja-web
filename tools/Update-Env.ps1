. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"

function Backup-Env {

    $config = Get-ToolkitConfig

    $EnvFile = Join-Path $PSScriptRoot $config.frontend.env

    Copy-Item $EnvFile "$EnvFile.bak" -Force

    Write-Log "Environment backup created." "INFO"
}

function Restore-Env {

    $config = Get-ToolkitConfig

    $EnvFile = Join-Path $PSScriptRoot $config.frontend.env

    if (Test-Path "$EnvFile.bak") {

        Copy-Item "$EnvFile.bak" $EnvFile -Force

        Remove-Item "$EnvFile.bak"

        Write-Log "Environment restored." "SUCCESS"
    }
}

function Update-FrontendApiUrl {

    param(
        [string]$ApiUrl
    )

    $config = Get-ToolkitConfig

    $EnvFile = Join-Path $PSScriptRoot $config.frontend.env

    $Content = Get-Content $EnvFile

    $Content = $Content -replace '^VITE_API_URL=.*$', "VITE_API_URL=$ApiUrl"

    Set-Content $EnvFile $Content

    Write-Log "Frontend API URL updated to $ApiUrl" "SUCCESS"
}