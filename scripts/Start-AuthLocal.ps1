param([switch]$ServicesOnly, [switch]$IsolatedTest)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$runtimeRoot = Join-Path $projectRoot '.local/auth'
$backendRoot = Join-Path $projectRoot 'backend'
$frontendRoot = Join-Path $projectRoot 'frontend'
$stateFile = Join-Path $runtimeRoot 'processes.json'
$nodeExe = (Get-Command node).Source
$mongoData = Join-Path $runtimeRoot $(if ($IsolatedTest) { 'mongo-isolated-test' } else { 'mongo-data' })
# Only disposable tests may opt into the uncompressed diagnostic setup. It
# cannot recover existing Snappy-compressed data on unsupported processors.
$avxType = 'System.Runtime.Intrinsics.X86.Avx' -as [type]
if (!$IsolatedTest -and $avxType -and !$avxType::IsSupported) {
    throw 'This CPU lacks AVX required by MongoDB. Existing data is preserved. Recover it on a supported host; -IsolatedTest uses a separate disposable uncompressed database for diagnostic testing only.'
}
New-Item -ItemType Directory -Force $mongoData | Out-Null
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
    $port = @{ mongodb = 27018; redis = 6380; backend = 5000; frontend = 5173 }[$Name]
    function Test-LocalPort {
        $client = New-Object Net.Sockets.TcpClient
        try { $client.Connect('127.0.0.1', $port); return $true }
        catch [Net.Sockets.SocketException] { return $false }
        finally { $client.Dispose() }
    }
    if ($state.ContainsKey($Name)) {
        $existing = Get-Process -Id $state[$Name].id -ErrorAction SilentlyContinue
        if ($existing -and $existing.Path -eq $state[$Name].executable -and $existing.StartTime.ToUniversalTime().Ticks -eq ([datetime]$state[$Name].started).ToUniversalTime().Ticks) {
            if ($Name -eq 'mongodb' -and $state[$Name].dataDirectory -ne $mongoData) {
                throw 'The running MongoDB data directory differs from this request. Stop owned services before changing modes.'
            }
            if (!(Test-LocalPort)) { throw "$Name is recorded as running but port $port is unavailable. Stop the owned services before retrying." }
            Write-Host "$Name is already running."
            return
        }
    }
    if (Test-LocalPort) { throw "Port $port is occupied by an untracked process. Refusing to launch or stop an unrelated service." }
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $runtimeRoot "logs/$Name.stdout.log") -RedirectStandardError (Join-Path $runtimeRoot "logs/$Name.stderr.log")
    $state[$Name] = @{ id = $process.Id; executable = $Executable; started = $process.StartTime.ToUniversalTime().ToString('o') }
    if ($Name -eq 'mongodb') { $state[$Name].dataDirectory = $mongoData }
    $state | ConvertTo-Json | Set-Content -LiteralPath $stateFile
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $process.Refresh()
        if ($process.HasExited) { throw "$Name exited (code $($process.ExitCode)). See .local/auth/logs/$Name.stdout.log and $Name.stderr.log. Data was not deleted." }
        if (Test-LocalPort) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "$Name did not open port $port within 30 seconds. See .local/auth/logs."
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
$mongoArguments = @('--bind_ip', '127.0.0.1', '--port', '27018', '--replSet', 'oeja-local', '--dbpath', ('"' + $mongoData + '"'), '--wiredTigerCacheSizeGB', '0.25')
if ($IsolatedTest) {
    Write-Warning 'Diagnostic test mode: separate disposable database, compression disabled. This is not recovery of existing data or a supported hardware configuration.'
    $mongoArguments += @('--wiredTigerJournalCompressor', 'none', '--wiredTigerCollectionBlockCompressor', 'none')
}
Start-OwnedProcess 'mongodb' $mongoExe $mongoArguments $runtimeRoot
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
