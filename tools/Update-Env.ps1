. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"

function Backup-Env {

    $config = Get-ToolkitConfig

    $EnvFile = Join-Path $PSScriptRoot $config.frontend.env

    if (Test-Path $EnvFile) {
        Copy-Item $EnvFile "$EnvFile.bak" -Force
        Write-Log "Environment backup created." "INFO"
    }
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

    # 1. Read existing content
    $Content = Get-Content $EnvFile

    # 2. Modify content (append /api to match backend route)
    $ApiUrlWithPath = "$ApiUrl/api"
    $Content = $Content -replace '^VITE_API_URL=.*$', "VITE_API_URL=$ApiUrlWithPath"

    # 3. Write to a temp file first (Atomic Write)
    $TempFile = "$EnvFile.tmp"
    Set-Content $TempFile $Content

    # 4. Rename temp file to actual file (crash-safe atomic swap)
    Move-Item $TempFile $EnvFile -Force

    Write-Log "Frontend API URL updated to $ApiUrl" "SUCCESS"
}