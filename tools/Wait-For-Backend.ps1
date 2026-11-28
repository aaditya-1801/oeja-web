. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Helpers.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Waiting for Backend (port $($config.backend.port))..." "INFO"

# Step 1 — Wait for the TCP port to open (with timeout and crash detection)
$PortTimeoutSeconds = 30
$PortElapsed = 0
while (!(Test-Port $config.backend.port)) {
    if ($Runtime.BackendProcess -and $Runtime.BackendProcess.HasExited) {
        Write-Log "Backend process exited unexpectedly (ExitCode: $($Runtime.BackendProcess.ExitCode)) before opening port $($config.backend.port)." "ERROR"
        exit 1
    }
    if ($PortElapsed -ge ($PortTimeoutSeconds * 2)) {
        Write-Log "Backend did not open port $($config.backend.port) within $PortTimeoutSeconds seconds." "ERROR"
        exit 1
    }
    Start-Sleep -Milliseconds 500
    $PortElapsed++
}

# Step 2 — Wait for the HTTP server to actually respond (confirms MongoDB connected)
# The backend exits with process.exit(1) if MongoDB fails, so we wait
# until it responds to an HTTP request before declaring it ready.
$BackendUrl = "http://localhost:$($config.backend.port)"
$MaxAttempts = 20
$Attempt = 0
$BackendReady = $false

while ($Attempt -lt $MaxAttempts) {

    try {
        $Response = Invoke-WebRequest -Uri $BackendUrl -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        if ($Response.StatusCode -lt 500) {
            $BackendReady = $true
            break
        }
    } catch {
        # Server not responding yet — keep waiting
    }

    Start-Sleep -Seconds 1
    $Attempt++
}

if (-not $BackendReady) {
    Write-Log "Backend did not respond after $MaxAttempts seconds. Check the backend window for errors (e.g. MongoDB not running)." "ERROR"
    exit 1
}

Write-Log "Backend Ready." "SUCCESS"