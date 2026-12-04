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

    # 1. Read existing lines safely (handles missing or empty .env files)
    $Lines = @()
    if (Test-Path $EnvFile) {
        $RawLines = Get-Content $EnvFile -ErrorAction SilentlyContinue
        if ($null -ne $RawLines) {
            $Lines = @($RawLines)
        }
    }

    # 2. Replace existing VITE_API_URL or append it if absent/empty
    $ApiUrlWithPath = "$ApiUrl/api"
    $Replaced = $false
    $UpdatedLines = @()

    foreach ($Line in $Lines) {
        if ($Line -match '^VITE_API_URL=') {
            $UpdatedLines += "VITE_API_URL=$ApiUrlWithPath"
            $Replaced = $true
        } else {
            $UpdatedLines += $Line
        }
    }

    if (-not $Replaced) {
        $UpdatedLines += "VITE_API_URL=$ApiUrlWithPath"
    }

    # 3. Write to a temp file first (Atomic Write)
    $TempFile = "$EnvFile.tmp"
    Set-Content -Path $TempFile -Value $UpdatedLines -Encoding UTF8

    # 4. Rename temp file to actual file (crash-safe atomic swap)
    Move-Item $TempFile $EnvFile -Force

    Write-Log "Frontend API URL updated to $ApiUrl" "SUCCESS"
}