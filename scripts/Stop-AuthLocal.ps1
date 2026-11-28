$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$stateFile = Join-Path $projectRoot '.local/auth/processes.json'
if (!(Test-Path -LiteralPath $stateFile)) { Write-Host 'No owned local processes recorded.'; return }
$state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
foreach ($name in @('frontend', 'backend', 'redis', 'mongodb')) {
    $entry = $state.$name
    if (!$entry) { continue }
    $process = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    if ($process -and $process.Path -eq $entry.executable -and $process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$entry.started).ToUniversalTime().Ticks) {
        if ($name -in @('mongodb', 'redis')) {
            & node (Join-Path $projectRoot 'backend/src/modules/auth/scripts/shutdown-local.mjs') $name $process.Id
            if ($LASTEXITCODE -ne 0) { throw "Graceful $name shutdown failed. Refusing to force-kill the database." }
        } else {
            Stop-Process -Id $process.Id
        }
        if (!$process.WaitForExit(30000)) { throw "$name did not exit after its shutdown request. No forced database shutdown was attempted." }
        Write-Host "Stopped $name. Data remains in .local/auth."
    }
}
