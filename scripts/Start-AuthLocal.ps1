param([switch]$ServicesOnly)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$runtimeRoot = Join-Path $projectRoot '.local/auth'
$backendRoot = Join-Path $projectRoot 'backend'
$frontendRoot = Join-Path $projectRoot 'frontend'
$stateFile = Join-Path $runtimeRoot 'processes.json'
$nodeExe = (Get-Command node).Source
$state = @{}
if (Test-Path -LiteralPath $stateFile) {
    $saved = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
    foreach ($item in $saved.PSObject.Properties) { $state[$item.Name] = $item.Value }
}
foreach ($directory in @('logs', 'mongo-data', 'redis-data')) {
    New-Item -ItemType Directory -Force (Join-Path $runtimeRoot $directory) | Out-Null
}
function Start-OwnedProcess($Name, $Executable, $Arguments, $WorkingDirectory) {
    $Executable = (Resolve-Path -LiteralPath $Executable).Path
    if ($state.ContainsKey($Name)) {
        $existing = Get-Process -Id $state[$Name].id -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $state[$Name].executable -and $existing.StartTime.ToUniversalTime().ToString('o') -eq $state[$Name].started) {
            Write-Host "$Name is already running."
            return
        }
    }
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot "logs/$Name.stdout.log") -RedirectStandardError (Join-Path $runtimeRoot "logs/$Name.stderr.log")
    $state[$Name] = @{ id = $process.Id; executable = $Executable; started = $process.StartTime.ToUniversalTime().ToString('o') }
    $state | ConvertTo-Json | Set-Content -LiteralPath $stateFile
    Start-Sleep -Milliseconds 500
    if ($process.HasExited) { throw "$Name exited. See .local/auth/logs/$Name.stderr.log." }
}

$mongoExe = Join-Path $runtimeRoot 'mongodb/mongod.exe'
$redisExe = Join-Path $runtimeRoot 'memurai/Memurai/memurai.exe'
if (!(Test-Path -LiteralPath $mongoExe) -or !(Test-Path -LiteralPath $redisExe)) {
    throw 'Local binaries are missing. Run scripts/Install-AuthLocal.ps1 first.'
}
$redisData = (Join-Path $runtimeRoot 'redis-data').Replace('\', '/')
$redisConfig = Join-Path $runtimeRoot 'redis.conf'
@"
bind 127.0.0.1
protected-mode yes
port 6380
dir "$redisData"
appendonly yes
appendfsync everysec
maxmemory 128mb
maxmemory-policy noeviction
"@ | Set-Content -LiteralPath $redisConfig
Start-OwnedProcess 'mongodb' $mongoExe @('--bind_ip', '127.0.0.1', '--port', '27018', '--replSet', 'oeja-local', '--dbpath', ('"' + (Join-Path $runtimeRoot 'mongo-data') + '"'), '--wiredTigerCacheSizeGB', '0.25') $runtimeRoot
Start-OwnedProcess 'redis' $redisExe @(('"' + $redisConfig + '"')) $runtimeRoot
& $nodeExe (Join-Path $backendRoot 'src/modules/auth/scripts/initialize-local.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Local replica-set initialization failed.' }

if (!$ServicesOnly) {
    Start-OwnedProcess 'backend' $nodeExe @('--env-file=.env.local', 'server.js') $backendRoot
    Start-OwnedProcess 'frontend' $nodeExe @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort') $frontendRoot
    Write-Host 'Phone OTP login: http://127.0.0.1:5173/login/phone'
    Write-Host 'Console OTPs: .local/auth/logs/backend.stdout.log'
}
Write-Host 'MongoDB: 127.0.0.1:27018 (oeja-local). Redis-compatible Memurai: 127.0.0.1:6380.'
