$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$stateFile = Join-Path $projectRoot '.local/auth/processes.json'
if (!(Test-Path -LiteralPath $stateFile)) { Write-Host 'No owned local processes recorded.'; return }
$state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
foreach ($name in @('frontend', 'backend', 'redis', 'mongodb')) {
    $entry = $state.$name
    if (!$entry) { continue }
    $process = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    if ($process -and $process.Path -eq $entry.executable -and $process.StartTime.ToUniversalTime().ToString('o') -eq $entry.started) {
        Stop-Process -Id $process.Id
        Write-Host "Stopped $name. Data remains in .local/auth."
    }
}
