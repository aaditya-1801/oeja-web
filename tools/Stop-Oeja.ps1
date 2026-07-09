. "$PSScriptRoot\Logger.ps1"

Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force

Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force

Write-Log "Oeja Toolkit Stopped." "SUCCESS"