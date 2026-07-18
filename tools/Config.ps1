function Get-ToolkitConfig {

    $ConfigPath = Join-Path $PSScriptRoot "config.json"

    if (!(Test-Path $ConfigPath)) {
        throw "Configuration file not found."
    }

    return Get-Content $ConfigPath -Raw | ConvertFrom-Json
}