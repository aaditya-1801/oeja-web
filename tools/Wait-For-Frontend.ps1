. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Helpers.ps1"
. "$PSScriptRoot\Logger.ps1"

$config = Get-ToolkitConfig

Write-Log "Waiting for Frontend (port $($config.frontend.port))..." "INFO"

$PortTimeoutSeconds = 30
$PortElapsed = 0
while (!(Test-Port $config.frontend.port)) {
    if ($Runtime.FrontendProcess -and $Runtime.FrontendProcess.HasExited) {
        $Reason = "Frontend process exited unexpectedly (ExitCode: $($Runtime.FrontendProcess.ExitCode)) before opening port $($config.frontend.port)."
        Write-Log $Reason "ERROR"
        $Runtime.StartupFailed = $true
        $Runtime.FailureReason = $Reason
        if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
    }
    if ($PortElapsed -ge ($PortTimeoutSeconds * 2)) {
        $Reason = "Frontend did not open port $($config.frontend.port) within $PortTimeoutSeconds seconds."
        Write-Log $Reason "ERROR"
        $Runtime.StartupFailed = $true
        $Runtime.FailureReason = $Reason
        if ($MyInvocation.InvocationName -eq '.') { return } else { exit 1 }
    }
    Start-Sleep -Milliseconds 500
    $PortElapsed++
}

Write-Log "Frontend Ready." "SUCCESS"