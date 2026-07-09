. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Update-Env.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Backend Tunnel..." "INFO"

$BackendLog = Join-Path $PSScriptRoot "backendTunnel.log"

if (Test-Path $BackendLog) {
    Remove-Item $BackendLog -Force
}

Start-Process `
    -FilePath "cloudflared" `
    -ArgumentList "tunnel --url http://localhost:$($config.backend.port)" `
    -RedirectStandardOutput $BackendLog `
    -WindowStyle Hidden

Write-Log "Waiting for Backend Tunnel URL..." "INFO"

$BackendUrl = ""

while ($BackendUrl -eq "") {

    Start-Sleep 1

    if (Test-Path $BackendLog) {

        $BackendUrl = (Get-Content $BackendLog |
            Select-String "https://.*trycloudflare.com").Matches.Value |
            Select-Object -First 1
    }
}

Write-Log "Backend Tunnel Created : $BackendUrl" "SUCCESS"

Backup-Env

Update-FrontendApiUrl $BackendUrl

Write-Log "Starting Frontend Tunnel..." "INFO"

$FrontendLog = Join-Path $PSScriptRoot "frontendTunnel.log"

if (Test-Path $FrontendLog) {
    Remove-Item $FrontendLog -Force
}

Start-Process `
    -FilePath "cloudflared" `
    -ArgumentList "tunnel --url http://localhost:$($config.frontend.port)" `
    -RedirectStandardOutput $FrontendLog `
    -WindowStyle Hidden

Write-Log "Waiting for Frontend Tunnel URL..." "INFO"

$FrontendUrl = ""

while ($FrontendUrl -eq "") {

    Start-Sleep 1

    if (Test-Path $FrontendLog) {

        $FrontendUrl = (Get-Content $FrontendLog |
            Select-String "https://.*trycloudflare.com").Matches.Value |
            Select-Object -First 1
    }
}

Write-Log "Frontend Tunnel Created : $FrontendUrl" "SUCCESS"

$config.tunnel.backendUrl = $BackendUrl
$config.tunnel.frontendUrl = $FrontendUrl

$config | ConvertTo-Json -Depth 10 | Set-Content (Join-Path $PSScriptRoot "config.json")

Write-Host ""
Write-Host "========================================="
Write-Host "Frontend : $FrontendUrl"
Write-Host "Backend  : $BackendUrl"
Write-Host "========================================="

Write-Log "Tunnel Initialization Completed." "SUCCESS"