function Write-Log {

    param(
        [string]$Message,
        [string]$Level = "INFO"
    )

    $LogFolder = Join-Path $PSScriptRoot "..\logs"

    if (!(Test-Path $LogFolder)) {
        New-Item -ItemType Directory -Path $LogFolder | Out-Null
    }

    $LogFile = Join-Path $LogFolder "$(Get-Date -Format 'yyyy-MM-dd').log"

    $TimeStamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"

    $LogMessage = "$TimeStamp [$Level] $Message"

    Add-Content -Path $LogFile -Value $LogMessage -Encoding UTF8 -ErrorAction SilentlyContinue

    Write-Host $LogMessage
}